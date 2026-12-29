# review-run-accounting — Spec

## 목적 / 요구사항
*문제(오늘 무엇이 안 되는가) → 영향받는 사용자·시스템 → 기대 결과 → 제약 순으로 쓴다.
답 없는 질문은 요구가 아니다 — `## 참고` 절에 `- (open) …`으로 남긴다.
다른 역할에 물어야 하면 `- (ask:<역할>) …` → `(asked:<역할> <날짜> <링크>)` → `(answered <링크>)`로 상태를 적고, 반영하면 지운다.*

- **문제 1 (감사 F1)**: `harness-team review claude`는 `claude -p`를 기본 text 출력으로 돌려 `meta.reviews` 항목에 `exitCode`·`outputBytes`만 남긴다.
  리뷰 한 회의 비용·세션·소요 시간이 없어서 리뷰어의 effort(F3)와 시간 제한(F4)을 측정으로 정할 수 없다.
  2026-12-12 harness-audit(`src/commands`, 대상 Opus 5.5) 시점에 기록된 claude 리뷰 20건은 모두 `model: default`였고 비용 기록은 0건이다.
- **문제 2 (감사 F5)**: 엔진이 exit≠0으로 끝나면 오류 패킷은 stderr 꼬리만 담는다. `claude -p`는 실행 중 실패(인증 없음 등)를
  stdout에 결과로 출력하므로(Claude Code headless 문서), 작성 세션은 원인 없는 "claude exit 1"만 받는다.
- **영향**: claude 엔진 리뷰(명시 선택 또는 codex 부재 시 probe 폴백)와 그 기록을 읽는 사람·가드.
- **기대 결과**:
  - claude 엔진은 `--output-format json`으로 실행하고, artifact에는 JSON의 `result`(리뷰 본문)를 종전 text 출력과 같은 모양으로 넣는다.
  - `meta.reviews` 항목에 `durationMs`(모든 엔진), `sessionId`·`costUsd`(claude, JSON에 있을 때만)를 더한다.
  - exit≠0 오류 패킷의 cause에 stdout 꼬리(claude는 `result` 본문)를 함께 싣는다.
- **제약**:
  - 문서가 보장한 필드(`result`·`session_id`·`total_cost_usd`)만 읽는다. JSON이 아니거나 `result`가 문자열이 아니면 stdout을 그대로 본문으로 쓴다(종전 동작).
  - codex·custom 엔진의 argv와 성공 시 출력 처리는 바이트 단위로 그대로. 실패 패킷의 stdout 꼬리는 엔진을 가리지 않는다(원인이 stdout에 있을 수 있는 것은 같다 — 2026-12-12 claude 리뷰 P3 반영).
  - 기존 `meta.reviews` 항목은 건드리지 않고 새 항목에 키를 더하기만 한다. done 가드·`verify` 판정은 그대로.
  - `costUsd`는 CLI의 클라이언트 측 추정치다 — 청구액이 아니라고 문서에 적는다.

## 범위 (In / Out)
*`- **In**: …`에 이번 task가 바꾸는 것(파일·모듈·동작)을, `- **Out**: …`에 하지 않기로 한 것과 그 이유 한 줄을 쓴다 —
요청하지 않은 기능·관련 없는 리팩터링이 섞이지 않게 긋는 경계다.*

- **In**: `src/commands/review.mjs` — claude argv에 `--output-format json`, `unwrapClaudeJson` 헬퍼, `runReview`의 소요 시간 측정·본문 추출·entry 키 추가, exit≠0 패킷의 stdout 꼬리.
- **In**: `commands/harness-review.md` runner 표 claude 두 행(pin 미러)과 기록 필드 설명 한 줄.
- **In**: `tests/review-model.test.mjs`(argv pin), `tests/review-command.test.mjs` 또는 같은 계열에 `unwrapClaudeJson`·기록 필드·실패 패킷 테스트. `CHANGELOG.md` Unreleased 한 줄.
- **Out**: billing class별 토큰(uncached·cache write·cache read·output)과 모델별 내역 — 확인한 문서가 필드명을 명시하지 않아 추측하지 않는다. 실제 JSON 확인 뒤 후속 task.
- **Out**: effort(F3)·시간 제한(F4) 값 설정 — 이 task가 남기는 기록으로 측정한 뒤 정한다.
- **Out**: 리뷰어의 세션 상속(F2), boundary 메시지(F6), task-gate 안내(F7) — 감사에서 사용자 결정 또는 Low flag로 분류.

## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(`/harness-interview`).
충돌·모순은 `(unresolved)`, 누락은 `(open)`(다른 역할에 물을 것이면 `(ask:<역할>)`)으로 적고, `→ 결정: …`으로 해결한 뒤 재대조해 `- 검토 완료: <날짜>`로 닫는다.
원천이 없으면 `- 없음 — <사유>` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천
- Claude Code 문서 "Run Claude Code programmatically" (https://code.claude.com/docs/en/headless) — `--output-format json`은 `result`·`session_id`·`total_cost_usd`와 메타데이터를 준다, 실패 시 non-zero exit, 실행 중 실패는 stdout에 결과로 출력.
- 2026-12-12 harness-audit 보고서(F1·F5) — 세션 thread storage, 저장소 밖.
- `commands/harness-review.md` 엔진 runner 표(pin 정본).

### 발견
- json 결과의 usage·모델별 내역 필드명이 문서 페이지에 명시되지 않았다 → 결정: 이 task는 세 필드만 읽고, 실제 실행 1회의 JSON으로 이름을 확인해 후속 task 입력으로 artifact에 남긴다.
- 문서는 실패 시 non-zero exit를 보장한다 → 결정(초안): `is_error`·`subtype`은 확인되지 않아 읽지 않는다.
  → 결정 변경(2026-12-12, claude 리뷰 P2): `is_error`는 읽는다. 근거 — `tests/sim/agentloop.mjs:134`·`tests/sim/skilltest.mjs:123`이 이미 `!json?.is_error`로 판정하고, 같은 날 실측 JSON에도 `is_error`가 있었다. exit 0 + `is_error: true`는 실패 경로로 보내 기록하지 않는다. `subtype`은 여전히 읽지 않는다(선례 없음).
- 검토 완료: 2026-12-12

## 설계 / 접근

- `engineArgv('claude', …)` → `['-p', '--permission-mode', 'plan', '--output-format', 'json', ...(model ? ['--model', model] : []), prompt]`. codex 행 불변.
- `export function unwrapClaudeJson(stdout)` → `{ text, accounting }`. 파싱 실패·`result` 비문자열이면 `{ text: stdout, accounting: {} }`. `session_id`(문자열)→`sessionId`, `total_cost_usd`(숫자)→`costUsd`.
- `runReview`: 엔진 호출 앞뒤 `Date.now()` 차이를 `durationMs`로. claude면 `unwrapClaudeJson(result.stdout)`, 아니면 stdout 그대로를 `output`으로 쓰고, 빈 출력 판정·`outputBytes`·artifact 블록이 `output`을 본다. entry에 `durationMs, ...accounting`.
- exit≠0 패킷: cause에 `stdout:` 접두로 본문(claude는 unwrap 결과) 꼬리 20줄을 stderr 꼬리와 함께 싣는다.
- 감사 diff(thread storage `harness-audit-src-commands.diff`)가 출발점이다. F5 부분은 diff에 없어 새로 쓴다.

## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **리뷰 본문**: artifact 블록에 들어가는 리뷰어의 답. claude는 JSON의 `result`, 그 밖의 엔진(또는 JSON 해석 실패)은 stdout 그대로.
- **실행 기록(run accounting)**: `meta.reviews` 항목의 `durationMs`·`sessionId`·`costUsd`. 측정용이며 가드 판정에는 쓰지 않는다.
- 게이트 근거: 목표·제약·성공 기준·영향 파일이 감사 결과와 문서 확인으로 모두 정해졌다(2026-12-12).

## Ambiguity 자가진단
*각 항목이 명확하면 체크. 3개 이상 미체크면 구현 진입 금지 — 인터뷰/브레인스토밍으로 복귀해
모호성을 제거한다. 게이트를 통과하면 그 근거를 위 Ontology 섹션에 한 줄로 남긴다.*

- [x] **Goal 명확도** (40%) — claude 리뷰 실행의 소요 시간·세션·비용을 기록하고, 실패 원인을 패킷에 보인다.
- [x] **Constraint 명확도** (30%) — 문서 보장 필드만, codex·custom 불변, 기존 기록·가드 불변.
- [x] **Success 기준** (30%) — 테스트 통과 + 실제 claude 리뷰 1회에서 artifact 본문이 text 출력과 같은 모양이고 meta에 세 키가 남는다.
- [x] **Context 명확도** (brownfield 한정) — `review.mjs`·`harness-review.md` runner 표·`review-model.test.mjs` pin.
- [x] **Ambiguity ≤ 0.2** — 위 항목 가중합 ≥ 0.8

<!-- 선택 선언. 아래 주석을 벗기면 done 가드가 검사한다.
     미선언 기본값: "tests": "optional" ("required"면 소스가 바뀔 때 테스트 파일 변경을 요구), "review": "optional",
     "verify": "optional" ("required"면 검증 프레이밍 kind 마커 — -adversarial 등 — 를 요구).
     R2(옵트인): "scenarios": [{ "id", "given", "when", "then", "test", "cmd" }] — 수용 기준을 Given/When/Then으로 쓰고
     증거(테스트 이름·명령)를 잇는다. `harness-team scenario check`가 cmd exit 0을, `review <engine> --framing scenario`가
     "증거가 Then을 검증하는가"를 판정한다. 선언하면 verify 증거는 -scenario kind만 센다. -->
## Done evidence

```json
{ "version": 1, "review": "required", "tests": "required" }
```

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

- 이 브랜치는 `claude/review-session-facts`(9994397d, 미머지) 위에 쌓았다 — 그 PR이 먼저 머지돼야 한다.
- iCloud 저장소에서 `git worktree add`가 `mmap failed`로 두 번 실패해 iCloud 밖 clone(`~/worktrees/harness-review-run-accounting`)에서 작업한다.
