# hook-command-root — Artifact

## 결과

셸 훅 6개를 `CLAUDE_PROJECT_DIR` 기준으로 배선하고, 훅이 부르는 CLI 명령이 가장 가까운 `gates.json`·`active.json`을 찾게 했다. `init`·`migrate`가 옛 경로를 바꾼다.

## 검증 결과 (2026-12-26)

- 최종 코드로 `npm test` exit 0 — unit·e2e 1508개 중 1507 통과·1 skip, perf 1 통과.
- 빈 프로젝트에 `init`한 뒤 `claude -p`로 `cd docs/deep`과 `git status`를 실행: 훅 오류 0건, doctor 배선 경고 0.
- 다운스트림 main 설정 사본(리뷰 반영 전 코드): `migrate`가 상대 경로 6개를 바꿨고, 이어서 템플릿을 병합해도 중복 0.
- 임시 배선을 쓰는 다운스트림 설정 사본(리뷰 반영 전 코드): 템플릿 병합 때 훅 3개가 중복된다(plan 「참고」).
- 미검증: 실제 세션 도중의 worktree 전환(폴더와 환경 변수로 모사), Codex 리뷰.

## Reviews

### 2026-12-26T01:31:06.888Z — claude (harness-team review)

- engine: claude · model: opus · scope: worktree · base: refs/remotes/origin/main · mergeBase: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · tip: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · exit 0 · 5136 B

```text
전하, **P1은 없고 P2가 3건입니다. P2-1은 머지 전에 고치시기를 권합니다.** 옛 템플릿 그대로인 설치본은 중복 없이 올바르게 변환됩니다.

## P2 (should-fix)

**P2-1. `args`가 있는 훅을 변환하면 실행되지 않습니다** — `src/harness.mjs:45-48` (이번 diff에서 도입)
- **근거:** 공식 문서상 `args`가 있으면 셸 없이 `command`를 직접 실행합니다. 변환은 셸용 큰따옴표를 넣으므로 따옴표가 파일명의 일부가 됩니다.
- **시나리오:** `{"command":"./.claude/hooks/block-dangerous-bash.sh","args":[]}`로 고쳐 쓴 프로젝트에서 `migrate`를 돌리면, 루트에서 동작하던 위험 명령 차단까지 사라집니다. `init`은 정상 템플릿 훅을 함께 추가하므로 차단은 남습니다.
- **증거:** `args:[]`가 남은 채 따옴표 든 경로로 바뀌는 것을 재현했습니다. 같은 문자열을 `spawnSync`로 실행하면 ENOENT입니다.
- **제안:** `args`가 있으면 따옴표 없는 `${CLAUDE_PROJECT_DIR}/…`로 바꾸거나 건너뜁니다.

**P2-2. 하위 폴더에 생긴 `.harness`가 진짜 루트를 가립니다** — `src/hook-target.mjs:18` (새 탐색 로직의 구멍)
- **근거:** `.harness`가 있기만 하면 루트로 봅니다. 그런데 `harness-team task foo`는 현재 폴더에 `.harness/active.json`을 만듭니다(`src/commands/task.mjs:82-86`).
- **시나리오:** `packages/a`에서 task를 만들면 이후 그 아래의 커밋은 루트의 `gates.json`을 보지 않습니다. "커밋 게이트 미설정" 안내만 뜨고 통과합니다(`src/commands/gate.mjs:33-37`).
- **범위:** base에서도 하위 폴더의 훅은 127로 실패했으므로, 있던 보호를 잃는 것은 아닙니다. 코드 추적으로 확인했고 전체 흐름은 실행하지 않았습니다.
- **제안:** `gate`는 `.harness/gates.json`을 표식으로 삼습니다. `boundary`까지 막으려면 `task`도 같은 방식으로 루트를 찾아야 합니다.

**P2-3. SessionStart 훅이 부르는 `session-context`가 빠졌습니다** — `bin/harness-team.mjs:59`, `src/hook-target.mjs:7` (동작은 기존 결함)
- **근거:** `hook-command-root-spec.md:12`는 나머지 CLI 명령을 "훅이 부르지 않아" 제외했습니다. 실제로는 `templates/.claude/settings.json:129`가 `--target` 없이 부릅니다.
- **증거:** 이 worktree의 루트에서는 활성 task가 나오지만, `docs/`에서는 "활성 task가 없습니다"가 나오고 새 task 생성을 권합니다. 이를 따르면 P2-2로 이어집니다.
- **제안:** 이 명령에는 하위 동사가 없어 `HOOK_VERBS`에 추가하는 것만으로는 부족하고, `isHookInvocation`도 고쳐야 합니다.

## P3 (nit)

1. **경로 변경을 거절해도 일부가 바뀝니다** — `src/commands/migrate.mjs:821` (도입). 이어지는 boundary 질문을 수락하면 `protect-files.sh` 경로가 바뀝니다. 병합 결과로 재현했습니다.
2. **다르게 표기한 훅은 `init` 때 중복됩니다** — `src/harness.mjs:21` (기존). `"$CLAUDE_PROJECT_DIR"/…`, 따옴표 없는 형태, `bash ./…`가 해당합니다. CHANGELOG의 "중복 배선되지 않고"는 두 출하 형태로 한정해야 합니다.
3. **git 저장소 밖에서는 파일시스템 루트까지 올라갑니다** — `src/hook-target.mjs:17-19` (도입). `/tmp/.harness/gates.json`이 있으면 `/tmp/x`에서 그 안의 명령이 실행될 수 있습니다.
4. **`settings.local.json`은 변환되지 않습니다** — `src/commands/migrate.mjs:761` (추론). 옛 경로의 같은 훅이 있으면 문자열이 달라져 두 번 실행될 수 있습니다.

## 테스트가 놓치는 회귀

- **`tests/harness-settings.test.mjs:63,69`:** 템플릿의 `auto-format.sh`가 상대 경로로 되돌아가도 통과합니다. 템플릿의 모든 `.sh` 훅이 새 형태인지 확인하는 단언이 필요합니다.
- **`tests/hook-target.test.mjs:82-85`:** 셸 훅 6개 중 4개만 실행합니다. `auto-format`과 `boundary-checkpoint`의 하위 폴더 동작은 검증되지 않습니다.
- **`tests/migrate-session-hook.test.mjs:138`:** `migrateHookPaths`를 직접 호출합니다. 서브에이전트 확인으로는 `runMigrate` 테스트에 경로 단언이 없어, 그 호출이 빠져도 잡히지 않습니다.
- **없는 사례:** `args` 훅, 하위 폴더의 `.harness`, `.git` 없는 폴더, 경로 변경 거절.

## 최종 판정

**조건부 승인입니다.** P2-1은 동작하던 사용자 훅을 망가뜨리는 유일한 P2라 머지 전에 고쳐야 합니다. P2-2와 P2-3은 이번 변경의 목적과 직접 맞닿아 있어 함께 고치는 편이 낫습니다. 후속으로 미룬다면 spec 12행의 근거는 바로잡아야 합니다.

**검증 범위:** 서브에이전트가 전체 diff를 검토했고, 저는 핵심 주장을 코드와 메모리 내 실행으로 다시 확인했습니다. 테스트 스위트는 파일을 쓰기 때문에 돌리지 않았고, 실제 Claude Code 세션에서도 확인하지 않았습니다. 저장소는 수정하지 않았습니다.
```

<!-- harness:review kind=claude scope=worktree tip=c5258f9cd6627adf7cd5666373684c4bbbe6fa47 at=2026-12-26T01:31:06.888Z -->

**판별·조치 (2026-12-26)** — Codex 엔진은 계정이 `gpt-6.2-sol`을 지원하지 않아 실패했고 Claude로 대신했다(D2의 작성자·리뷰어 분리가 약하다).

- P2-1 진짜 결함, 고침: `args`가 있는 훅은 변환하지 않는다.
- P2-2 진짜 결함, 고침: `.harness` 폴더가 아니라 명령이 읽는 파일을 표식으로 찾는다.
- P2-3 진짜 결함, 고침: `session-context`도 대상에 넣었다.
- P3-2 반영: CHANGELOG 문구를 출하한 두 형태로 좁혔다. P3-3 고침: git 저장소 밖에서는 위로 찾지 않는다.
- P3-1·P3-4 그대로 둠: 경로 변환만 거절하고 boundary 추가를 수락하는 경우와 `settings.local.json`에 같은 훅을 따로 둔 경우다.
- 테스트 구멍: 지적한 회귀마다 테스트를 추가했다. 경로 변경 거절 경로는 추가하지 않았다.

## Learnings

