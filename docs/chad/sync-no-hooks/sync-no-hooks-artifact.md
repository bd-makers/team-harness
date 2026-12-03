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

## Learnings
