# review-run-accounting — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과

- 2026-12-12 claude 리뷰 실행 기록(F1)·실패 원인 stdout 표시(F5) 구현. `npm run test` exit 0 (1496 tests, pass 1495, fail 0, skipped 1 — 기존 skip), `docs:check` 최신.
- **후속 task 입력 — json 결과 필드 실측** (2026-12-12, `claude -p "Reply with the single word ok." --output-format json --permission-mode plan`, `/tmp`에서 실행, 키 이름만 확인):
  - 최상위: `result`·`session_id`·`total_cost_usd`·`usage`·`modelUsage`·`is_error`·`subtype`·`stop_reason`·`terminal_reason`·`num_turns`·`duration_ms`·`duration_api_ms`·`permission_denials`·`safety_stops` 등.
  - `usage`: `input_tokens`·`output_tokens`·`cache_creation_input_tokens`·`cache_read_input_tokens`·`cache_creation`·`service_tier`·`speed`·`iterations` 등 — billing class별 토큰 기록에 쓸 수 있다.
  - `modelUsage`: 모델 id별 객체(`inputTokens`·`outputTokens`·`cacheReadInputTokens`·`cacheCreationInputTokens`·`thinkingTokens`·`costUSD` 등). 이 실행에는 `claude-opus-5-5`와 `claude-haiku-5-5`가 함께 있었다 — 기본 모델이 Opus 5.5이고 보조 호출이 Haiku로 간다.
  - 한 단어 응답 호출의 `total_cost_usd`가 약 $0.35였다(사용자 설정·CLAUDE.md 로드로 생긴 캐시 쓰기 포함 추정). 리뷰 1회의 고정 비용이 작지 않다는 신호 — effort 스윕(F3) 비용 추정의 출발점.
  - 이 task는 문서가 보장한 세 필드만 읽는다(spec Out). 위 필드는 실측이지 문서 보장이 아니므로 후속 task에서 CLI 버전과 함께 기록해 쓴다.


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-12T06:36:36.050Z — claude (harness-team review)

- engine: claude · model: default · scope: worktree · base: refs/remotes/origin/main · mergeBase: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · tip: 9994397d42eb2ae87c39fc77829c11f89c0af151 · exit 0 · 4258 B

```text
**차단(P1) 결함은 없습니다, 전하.** 손볼 만한 것은 P2 한 건(`is_error`를 무시함)과 P3 네 건입니다. 범위는 커밋된 `review-session-facts` 변경(2953ce68)과 미커밋 `review-run-accounting` 변경 둘 다입니다.

## 발견

**P2 → claude가 `is_error: true`를 주면서 exit 0으로 끝나도 리뷰 증거로 기록됩니다.** `src/commands/review.mjs:453`(`unwrapClaudeJson`), `:675`, `:693`

- **발생 조건:** 성공 여부는 exit 0과 비어 있지 않은 본문만으로 판정합니다. 그래서 `{"is_error":true,"result":"API Error: 529 …"}`이 exit 0으로 오면 그 오류 문자열이 `meta.reviews`에 리뷰로 들어가고, `review: required` 가드를 통과합니다.
- **`result`가 없을 때:** `error_max_turns`처럼 `result` 필드가 없는 오류 subtype이면 폴백이 작동해, JSON 봉투 전체(`session_id`·비용 포함)가 artifact 본문으로 기록됩니다.
- **spec 근거와의 충돌:** spec은 "`is_error`·`subtype`은 확인되지 않아 읽지 않는다"고 적었습니다. 그런데 이 저장소의 `tests/sim/agentloop.mjs:134`와 `tests/sim/skilltest.mjs:123`은 이미 `ok: r.code === 0 && !json?.is_error`로 판정합니다. 저장소 안에 반대 선례가 있는 셈입니다.
- **확인하지 못한 것:** CLI가 실제로 exit 0과 `is_error: true`를 함께 내는지는 검증하지 못했습니다. text 출력 시절에도 감지할 수 없던 문제라 회귀는 아닙니다.
- **권장안:** JSON이 공짜로 신호를 주게 됐으니, `is_error === true`이면 exit≠0과 같은 오류 경로로 보내는 한 줄 가드를 넣는 것을 권합니다. 넣지 않겠다면 spec의 근거 문장을 위 선례에 맞게 고쳐야 합니다.

**P3 → exit≠0 오류 패킷의 stdout 꼬리가 codex·custom에도 붙습니다.** `review.mjs:682`

- spec 제약은 "codex·custom … 출력 처리는 바이트 단위로 그대로"입니다. 구현은 모든 엔진에 `stdout:` 줄을 더합니다.
- 해롭지는 않고 문서(`harness-review.md`)도 엔진을 가리지 않게 적었습니다. spec 문구만 실제 동작에 맞추면 됩니다.

**P3 → `meta.reviews` 항목 모양을 적은 주석이 낡았습니다.** `src/commands/summary.mjs:47`

- 이 주석에는 `model`(기존 누락)에 더해 이번에 추가된 `durationMs`·`sessionId`·`costUsd`도 빠져 있습니다.

**P3 → `tailLines(stderr, …)` 매개변수 이름이 남아 있습니다.** `review.mjs:445`

- 함수 이름은 바꿨는데 매개변수 이름은 `stderr` 그대로입니다. 이제 stdout에도 쓰입니다.

**P3 → 추적되지 않는 `graft/.cache/`가 작업 트리에 있습니다.**

- 텔레메트리와 세션 캐시이고 `.gitignore`에 없습니다. `git add -A`를 하면 함께 커밋될 위험이 있습니다. 이번 변경과는 무관합니다.

## 확인한 것

- **본문 기준 처리:** claude의 빈 본문 판정, `outputBytes`, artifact 블록이 모두 JSON 봉투가 아니라 `result`를 봅니다. 파싱 실패와 `result`가 문자열이 아닌 경우는 stdout으로 폴백하고, 테스트가 커버합니다.
- **codex 경로 불변:** codex는 JSON 모양 stdout도 풀지 않는다는 테스트가 있습니다.
- **세션 사실 줄:** `withReviewSessionFacts`는 `promptText`가 `null`일 때만 붙입니다. `runReview`의 기본값도 `null`이라 `--prompt-file`과 task-docs에는 붙지 않습니다. 이번 리뷰 프롬프트 맨 앞에 실제로 그 줄이 붙어 왔습니다.
- **테스트 헬퍼:** `only`·`captureLogs`·`withExit`·`makeFixture` 모두 `review-model.test.mjs` 안에 정의돼 있습니다.

## 검증하지 못한 것

- **테스트 미실행:** plan 모드라 `npm run test`를 돌리지 않았습니다. 테스트 통과 여부는 작성자가 확인해야 합니다.
- **실제 JSON 미확인:** 이 실행이 남기는 meta 세 키와 artifact 본문 모양, 그리고 usage 필드명(plan의 미완 단계)은 이 리뷰가 끝난 뒤 작성 세션이 확인해야 합니다.

## 판정

**P1 없이 머지할 수 있습니다.** 다만 P2(`is_error` 처리)는 가드를 넣든 spec 근거를 고치든 둘 중 하나로 정리한 뒤 ship하기를 권합니다.
```

<!-- harness:review kind=claude scope=worktree tip=9994397d42eb2ae87c39fc77829c11f89c0af151 at=2026-12-12T06:36:36.050Z -->

**판별·조치 (2026-12-12, 작성 세션)** — 이 실행 자체가 F1 실측이다: meta 새 항목에 `durationMs` 79,710 · `sessionId`(문자열) · `costUsd` 0.907(CLI 추정) · `outputBytes` 4,258(본문 기준)이 남았고, artifact에는 JSON 봉투가 아니라 본문이 들어갔다. 리뷰어는 이 저장소 기준 기본 모델로 돌았다(`model: default`).
- P2 `is_error` 무시 → **진짜 결함, 수정.** 저장소 선례(`tests/sim/agentloop.mjs:134`·`skilltest.mjs:123`)와 실측 필드가 근거. `unwrapClaudeJson`이 `isError`를 돌려주고, exit 0 + `is_error: true`는 실패 경로(기록 안 함). `result` 없는 오류 봉투도 `is_error`로 잡는다. 테스트 2개 추가. spec R1 결정 변경 기록.
- P3 stdout 꼬리가 codex·custom에도 붙음 → **의도한 동작.** 실패 원인이 stdout에 있을 수 있는 것은 엔진과 무관하다. spec 제약 문구를 실제에 맞췄다.
- P3 `summary.mjs:47` reviews 모양 주석 낡음 → **수정** (`model`·`durationMs`·`sessionId?`·`costUsd?`).
- P3 `tailLines(stderr…)` 매개변수 이름 → **수정** (`text`).
- P3 추적 안 되는 `graft/` → **범위 밖.** 이 clone에서 graft 도구가 만든 캐시다. 커밋에 넣지 않는다.
- 수정 뒤 `npm run test` exit 0 (1497 tests, pass 1496, fail 0, skipped 1 — 기존 skip).

## Learnings
