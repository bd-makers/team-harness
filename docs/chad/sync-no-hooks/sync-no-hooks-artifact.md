# sync-no-hooks — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- 2026-12-03 `tests/sync-no-hooks.test.mjs` 먼저 작성 → `sync: unknown flag --no-hooks`로 실패 확인 → `src/commands/sync.mjs`·`src/cli-args.mjs` 구현 뒤 통과.
  변이 확인: 가드를 `if (false && …)`로 바꾸면 "훅 바이트 그대로" 테스트가 실패(pass 1 / fail 1), 원복.
- 2026-12-03 ship 6번 URL 안내를 커밋 SHA raw URL로 바꿨다. 근거 `curl -sI`(공개 저장소):
  `raw.githubusercontent.com/…/<ref>/….svg` → `image/svg+xml`·`nosniff`·`CSP …; sandbox`, gitlab.com `/-/raw/<ref>/….svg` → `image/svg+xml`·`Content-Disposition: attachment`.
  PR 본문 실제 렌더·비공개 저장소는 미확인이라 문서에 단서로 남겼다.
- 옛 문구 "PR head 브랜치의 파일 URL(blob)"를 `tests/docs-retired-phrases.json`에 등록, 그 문구를 고정하던 `tests/agent-files.test.mjs` 단언을 새 문구·forge 형식 두 개로 바꿨다.
  전수 검색(`grep -rn blob` commands·skills·templates·src·README·docs/*.html) 결과 같은 안내는 ship.md 한 곳뿐이었다.
- `npm test`: tests 1487 / pass 1486 / fail 0(+perf 1/1). `npm run docs:check` 통과(`docs:generate`로 overview에 새 테스트 파일 한 행 추가).
  `node bin/harness-team.mjs doctor`: 경고 1건(`.codex/hooks.json` 훅 신뢰 미승인 — 이번 변경과 무관한 로컬 환경).
- 범위 보충: spec In 목록 외에 `tests/agent-files.test.mjs`·`tests/docs-retired-phrases.json`·`docs/harness-overview.html`(생성물)을 바꿨다 — 문구 변경의 계약 테스트·생성물 후속이다.


## 검증 결과
2026-12-05, HEAD `012ab833`에서 다시 실행한 출력(shipcheck S5 반영). 건너뛴 1건은 `tests/hooks-jq-fallback.test.mjs`의 CI 전용 단언(`CI`가 아니면 SKIP)이다.

```text
$ npm test  (tail)
ℹ tests 1487
ℹ suites 19
ℹ pass 1486
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0

$ npm test 2>&1 | grep -E "# SKIP|﹣|skipped"
﹣ CI에서는 jq-present 매트릭스가 반드시 실행된다 (0.536625ms) # SKIP

$ npm run docs:check
harness overview 생성 상태가 최신입니다.

$ node bin/harness-team.mjs doctor | grep -E "⚠|✗|warning"
⚠️ .codex/hooks.json 은 설치됐지만 Codex 가 실행하지 않는다 (프로젝트 신뢰·훅 소스 신뢰 없음) — 이 프로젝트에서 대화형 `codex` 를 한 번 띄워 훅 승인을 받으면 이후 세션부터 주입된다; 승인 없이 확인만 하려면 `codex exec --dangerously-bypass-hook-trust`
1 warning(s).
```

변이 확인(가드를 끈 뒤 원복):

```text
$ (변이: if (false && ctx.flags['no-hooks'])) node scripts/test-isolated.mjs --test tests/sync-no-hooks.test.mjs
✖ sync --no-hooks: 훅 파일은 바이트 그대로, 미러와 manifest는 쓴다 (221.816375ms)
✔ sync (플래그 없음): 기본 동작은 그대로 — 관리자 훅 맨 위에 하네스 블록을 넣는다 (125.573208ms)
ℹ pass 1
ℹ fail 1
✖ sync --no-hooks: 훅 파일은 바이트 그대로, 미러와 manifest는 쓴다 (221.816375ms)
```

## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-03T10:10:24.674Z — claude (harness-team review)

- engine: claude · model: default · scope: diff · base: main · mergeBase: fb9212e5a48e3c44ca144a49e6dcffd66dae9384 · tip: c1c1e9c00ffe373dcd05898df6444ac0da61b066 · exit 0 · 3277 B

```text
전하, 이 변경은 머지해도 됩니다. 블로킹 결함(P1)은 없고, 고칠 만한 문서 누락 두 건(P2)과 사소한 점 두 건(P3)만 있습니다. 저장소는 수정하지 않았습니다(트리 clean).

## 질문하신 네 가지

- **`--no-hooks`가 훅 파일을 바꾸는지**: 바꾸지 않습니다. `src/commands/sync.mjs:11`의 분기가 두 훅 설치 함수를 모두 건너뜁니다. 그 앞에서 도는 미러 생성 함수와 사용자명 확인 함수는 훅을 쓰지 않습니다. 이 저장소에서 훅을 설치하는 곳은 `sync`, `init`, `migrate` 셋뿐입니다. 플래그 파싱(`cli-args.mjs:203`)과 unknown-flag 검사도 이상 없습니다.
- **플래그 없는 기본 동작**: 그대로입니다. 두 훅 설치 호출이 기존 순서대로 `else` 안으로 옮겨졌을 뿐이고, 회귀 테스트가 두 훅 모두 marker 삽입을 확인합니다.
- **ship 6번 raw URL 형식**: 둘 다 정확합니다.
  - GitHub: `raw.githubusercontent.com/<owner>/<repo>/<sha>/<path>`
  - GitLab: `<host>/<namespace>/<project>/-/raw/<sha>/<path>`
- **테스트가 변이를 잡는지**: 잡습니다. 임시 복사본에서 아래 다섯 가지 변이를 넣었고 모두 테스트가 실패했습니다.
  - 플래그를 무시
  - 항상 건너뜀
  - 플래그를 줘도 post-commit만 계속 설치
  - 분기 밖에서 두 훅을 무조건 설치
  - `cli-args`에서 플래그 등록을 빼기

## 발견

| 심각도 | 위치 | 내용 |
|---|---|---|
| P2 | `commands/harness-sync.md:7` | 슬래시 명령이 인자 없는 `sync`를 그대로 실행해서 `/harness-sync`로는 `--no-hooks`를 쓸 수 없습니다. 이번 기능의 대상 사용자가 막히는 경로입니다. 설명문도 아직 "post-commit 훅 재설치"뿐입니다. |
| P2 | `commands/harness-ship.md:98` | 이미지가 안 뜰 때 "같은 URL을 링크로 건다"는 대안은 비공개 GitHub 저장소에서 통하지 않습니다. raw 주소는 토큰이 없으면 404를 냅니다. GitHub 쪽 대안은 `github.com/<o>/<r>/blob/<sha>/<path>?raw=true`가 맞아 보입니다. 다만 추론이고 직접 확인하지는 않았습니다. |
| P3 | `src/commands/migrate.mjs:167` | `migrate`는 여전히 관리자 소유 post-commit 훅에 하네스 블록을 넣습니다. 이번 변경 전부터 있던 동작이고 범위 밖입니다. README 안내가 `sync`만 다루는 점만 참고하시면 됩니다. |
| P3 | `src/cli-args.mjs:203` | 파서가 값을 문자열로 받기 때문에 `--no-hooks=false`도 참으로 판정되어 훅을 건너뜁니다. 파서 전체에 원래 있던 특성입니다. |

## 검증

- `npm test`: 1487건 중 통과 1486, 실패 0 (나머지 1건은 실패가 아닙니다).
- 변이 테스트는 `git archive`로 만든 임시 복사본에서 돌리고 삭제했습니다.
- 확인하지 못한 것: 두 raw URL이 PR·MR 본문에서 실제로 렌더되는지, 비공개 저장소에서의 동작.

리뷰 결과는 계획 파일 `~/.claude/plans/you-are-performing-an-drifting-wolf-of-b9c23d6f-1b9a-43de-ba91-691dc296b36e.md`에만 적었습니다. 프로젝트 규칙상 리뷰는 활성 task의 artifact `## Reviews` 절에 남겨야 하는데, 읽기 전용 지시라 그 기록은 하지 않았습니다.
```

<!-- harness:review kind=claude scope=diff tip=c1c1e9c00ffe373dcd05898df6444ac0da61b066 at=2026-12-03T10:10:24.674Z -->

**조치 (2026-12-03, 작성 세션)**
- P2 `commands/harness-sync.md`: 반영 — description을 "post-commit·pre-push 훅 재설치 (--no-hooks: 미러만)"로 고치고 `sync --no-hooks` 호출 블록과 이유를 더했다. `docs:generate`로 overview 반영.
- P2 ship 6번 비공개 저장소 대안: 반영 — "같은 URL을 링크로" → "같은 SHA의 blob 주소(`…/blob/<sha>/<path>`)를 링크로(리뷰어 로그인 세션)". `?raw=true` 이미지 형태는 미확인이라 쓰지 않았다.
- P3 `migrate`가 관리자 post-commit 훅에 블록 삽입: 변경 전부터 있던 동작, 범위 밖 — 남김.
- P3 `--no-hooks=false`도 참: 파서 공통 특성(다른 불리언 플래그와 같음), 범위 밖 — 남김.
- 반영 뒤 `npm test` tests 1487 / pass 1486 / fail 0, `docs:check` 통과.

### 2026-12-05T00:08:13.051Z — claude-shipcheck (harness-team review)

- engine: claude · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: fb9212e5a48e3c44ca144a49e6dcffd66dae9384 · tip: 012ab8334c5367abf46221884390397e89a00d36 · exit 0 · 5224 B

```text
## D6 정합 검증: sync-no-hooks (origin/main...HEAD, tip `012ab833`)

전하, 판정은 **fail 1건(S5, BLOCKER)**입니다. 나머지 네 항목은 통과입니다. 구현과 문서는 맞물려 있습니다. 실패 사유는 테스트가 깨졌다는 증거가 아니라, 검증 결과가 명령 출력 인용 없이 요약 산문으로만 적혀 있다는 점입니다.

| id | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | spec 요구사항마다 diff에 구현이 있다 | BLOCKER | pass | **`--no-hooks` 플래그**: spec 33행 → `sync.mjs`에 `if (ctx.flags['no-hooks']) { console.log('  hooks: skipped (--no-hooks) …') } else { installPostCommitHook…; installPrePushHook… }`가 있다.<br>**cli-args 등록**: spec 34행 → `flags: ['no-hooks']`, summary `(--no-hooks: mirror only)`.<br>**A2(ship 6번)**: diff에 `**그 파일을 담은 커밋 SHA로 고정한 raw URL**`, forge별 형식 두 개, 비공개 저장소 단서가 있다.<br>**README**: pre-push 절에 `harness-team sync --no-hooks` 줄이 추가됐다.<br>**제약 "기본 동작 불변"**: 테스트 `sync (플래그 없음): 기본 동작은 그대로`가 두 MARKER 삽입을 단언한다.<br>**제약 "bump 없음"**: 매니페스트 변경이 없고 CHANGELOG는 `[Unreleased]`에만 추가했다.<br>**Done evidence**: spec 52행이 요구한 바이트 동일, `.mdc`, manifest(`generated: ['layer.mdc']`) 단언이 `tests/sync-no-hooks.test.mjs`에 있다. |
| S2 | plan의 `- [x]`마다 변경·커밋이 실재한다 | MAJOR | pass | **실패 테스트**: `tests/sync-no-hooks.test.mjs`(c1c1e9c0).<br>**sync·cli-args 구현**: c1c1e9c0.<br>**README·CHANGELOG**: c1c1e9c0.<br>**ship 6번**: c1c1e9c0, ba1a4804.<br>**리뷰 기록**: ba1a4804의 artifact `## Reviews`.<br>**npm test·doctor·docs:check**: 커밋 대상이 아니라 artifact 13~14행이 근거다. 증거의 질은 S5에서 다룬다.<br>**[사람] spec 승인**: plan 7행 `— chad` 외에 별도 증거는 없다. 사람 단계라 결함으로 보지 않았다.<br>"테스트를 먼저 작성"이라는 순서는 단일 커밋 안이라 git으로 입증되지 않는다. artifact 6행의 서술에만 의존한다. |
| S3 | 스코프 밖 변경이 없다 | MAJOR | pass | diff 15개 파일이 모두 spec 18행 In 목록 또는 task 자체 문서(`handoff.md`, `meta.json`)에 속한다.<br>계약 테스트 두 파일과 `harness-overview.html`이 추가된 사유는 artifact 15행 "범위 보충: … 문구 변경의 계약 테스트·생성물 후속이다"에 있다.<br>In 목록을 사후에 맞춘 일은 012ab833 `spec In 목록을 실제 변경 파일과 맞춘다`로 기록돼 있다. |
| S4 | 실행된 리뷰가 전부 `## Reviews`에 마커와 함께 기록됐다 | MAJOR | pass | `### 2026-12-03T10:10:24.674Z — claude (harness-team review)` 아래 마커 `<!-- harness:review kind=claude scope=diff tip=c1c1e9c0… -->`가 있다. `meta.json`의 `reviews[0]`(tip·at 일치)과도 맞는다.<br>조치 절이 P2 2건 반영과 P3 2건 범위 밖 처리를 적었다.<br>**참고**: 리뷰 tip은 c1c1e9c0이다. 리뷰 지적을 반영한 ba1a4804(`harness-ship.md`, `harness-sync.md` 수정)는 재리뷰되지 않았다. 리뷰가 모두 기록됐는가라는 S4 기준에서는 fail이 아니다. 다만 done 가드가 리뷰의 tip 최신성을 보는지는 확인하지 않았다. 이번 D6 검증 결과도 아직 기록 전이다. |
| S5 | 검증 결과가 실제 명령·출력 인용이다 | BLOCKER | **fail** | 검증 줄이 모두 요약 산문이고 실제 출력 블록 인용이 하나도 없다.<br>• artifact 13행 `` `npm test`: tests 1487 / pass 1486 / fail 0(+perf 1/1). `npm run docs:check` 통과 ``: 숫자를 옮겨 적은 것일 뿐이다. `docs:check`는 "통과"라는 선언만 있다.<br>• 14행 doctor `경고 1건(… 로컬 환경)`: 출력은 인용하지 않았다.<br>• 7행 변이 확인 `(pass 1 / fail 1)`: 출력이 없다.<br>• 68행 `반영 뒤 npm test tests 1487 / pass 1486 / fail 0, docs:check 통과`: 산문 선언이다.<br>또 1487 − 1486 − 0 = 1건(skip 또는 todo로 추정)이 artifact에 설명되지 않았다. 리뷰 본문의 "나머지 1건은 실패가 아닙니다"뿐이다. |

### Verdict
- **FAIL: S5 [BLOCKER]**. `npm test`, `docs:check`, doctor, 변이 확인의 결과가 실제 출력 인용 없이 요약 산문으로만 기록돼 있습니다. 해결하려면 HEAD에서 세 명령을 다시 돌리고, 출력 꼬리(tests/pass/fail/skipped 줄, `docs:check` 종료 메시지, doctor 경고 원문)를 artifact에 코드 블록으로 인용하면 됩니다. skip된 1건이 무엇인지도 함께 밝혀야 합니다.
- 나머지 S1~S4는 pass입니다. S4 참고 사항(ba1a4804가 재리뷰되지 않음)은 fail이 아니지만 ship 전에 판단하실 지점입니다.

**검증하지 못한 것**: 읽기 전용이라 `npm test`, `docs:check`, doctor를 직접 돌리지 않았습니다. 따라서 이번 검증은 artifact 수치가 지금도 맞는지를 보장하지 않습니다. 이번 결과는 artifact에 기록하지 않았습니다. 필요하시면 작성 세션에서 위 블록을 `## Reviews`에 붙여 주십시오.
```

<!-- harness:review kind=claude-shipcheck scope=diff tip=012ab8334c5367abf46221884390397e89a00d36 at=2026-12-05T00:08:13.051Z -->

**조치 (2026-12-05, 작성 세션)**
- S5 BLOCKER: 반영 — `## 검증 결과`에 HEAD에서 다시 돌린 `npm test`·`docs:check`·doctor·변이 확인 출력을 코드 블록으로 인용, skip 1건의 정체를 적었다.
- S4 참고(ba1a4804 재리뷰 없음): 문서 두 줄(`harness-sync.md`·ship 6번 대안 문구)만 바꾼 커밋이고 이 shipcheck가 그 커밋을 포함한 diff를 봤다 — 추가 리뷰 없이 둔다.

## Learnings
