# review-session-facts — Spec

## 목적 / 요구사항
*문제(오늘 무엇이 안 되는가) → 영향받는 사용자·시스템 → 기대 결과 → 제약 순으로 쓴다.
답 없는 질문은 요구가 아니다 — `## 참고` 절에 `- (open) …`으로 남긴다.
다른 역할에 물어야 하면 `- (ask:<역할>) …` → `(asked:<역할> <날짜> <링크>)` → `(answered <링크>)`로 상태를 적고, 반영하면 지운다.*

- **문제**: `harness-team review claude`가 띄우는 `claude -p --permission-mode plan` 리뷰어는 자기 세션의 사실을 모른다 —
  리뷰 기록은 CLI(`runReview`)가 artifact·meta에 남기는데, 리뷰어가 이를 몰라 직접 남기려 한다. 2026-12-12 harness-audit에서
  기록된 claude 엔진 리뷰 22회 중 2회가 그랬다(작성자에게 블록을 붙여 달라고 요청 1, plan 파일에 요약 1).
- **영향**: claude 엔진 리뷰(Codex 부재 시 폴백, 또는 명시 선택). 리뷰 출력 일부가 기록 방법 설명에 쓰이고, 작성자가 같은 블록을 손으로 붙일 위험.
- **기대 결과**: claude 엔진 + 템플릿 프롬프트(공용·프레이밍)일 때만 프롬프트 앞에 세션 사실 한 줄이 붙는다.
- **제약**: codex·custom 엔진과 `--prompt-file` 프롬프트는 바이트 단위로 그대로. 리뷰어가 "검증하지 못한 것"을 밝히는 동작(D6 정직성 규칙)은 유지되도록 문구가 그것을 요구한다.
  플러그인 소비자 프로젝트에서도 참인 문장만 쓴다("파일을 쓸 수 없다"·"테스트가 임시 파일을 쓴다"는 넣지 않는다).

## 범위 (In / Out)
*`- **In**: …`에 이번 task가 바꾸는 것(파일·모듈·동작)을, `- **Out**: …`에 하지 않기로 한 것과 그 이유 한 줄을 쓴다 —
요청하지 않은 기능·관련 없는 리팩터링이 섞이지 않게 긋는 경계다.*

- **In**: `src/commands/review.mjs` — `CLAUDE_REVIEW_SESSION_FACTS` 상수, `withReviewSessionFacts` 헬퍼, `runReview`의 프롬프트 조립 한 줄.
- **In**: `tests/review-command.test.mjs` — 헬퍼 단위 테스트 1개. `commands/harness-review.md` claude 절에 문서 노트. `CHANGELOG.md` Unreleased 한 줄.
- **Out**: 같은 감사의 F1(effort 스윕)·F3(사용량 기록)·F4–F8 — 측정·판단이 필요한 flag라 별도 task.
- **Out**: `engineArgv`·runner 표 argv — 바이트 pin 계약을 건드리지 않는다.

## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(`/harness-interview`).
충돌·모순은 `(unresolved)`, 누락은 `(open)`(다른 역할에 물을 것이면 `(ask:<역할>)`)으로 적고, `→ 결정: …`으로 해결한 뒤 재대조해 `- 검토 완료: <날짜>`로 닫는다.
원천이 없으면 `- 없음 — <사유>` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천
- 2026-12-12 harness-audit 보고서(F2) — 세션 thread storage, 저장소 밖.
- `docs/decisions.md` D6(정직성 규칙), `commands/harness-review.md`(엔진 runner 표·plan 모드 설명).

### 발견
- `harness-review.md:198`은 "plan 모드가 쓰기 도구를 차단한다"고 적지만 1회는 plan 파일을 썼다 → 결정: 이 task는 문구에 "파일을 쓸 수 없다"를 넣지 않는 것으로만 대응하고, 문서 정정은 감사 F6(flag)으로 남긴다.
- 검토 완료: 2026-12-12

## 설계 / 접근

`buildPrompt`는 엔진을 모르고 테스트가 그 출력을 pin하므로 건드리지 않는다. `runReview`에서 `buildPrompt` 결과를
`withReviewSessionFacts({ engine, prompt, promptText })`로 감싼다 — `engine === 'claude' && promptText === null`일 때만
`${CLAUDE_REVIEW_SESSION_FACTS}\n${prompt}`.

## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **세션 사실 줄(CLAUDE_REVIEW_SESSION_FACTS)**: claude 엔진 리뷰 세션에서 언제나 참인 운영 사실 — plan 모드, 승인 필요한 명령 불가(검증 못 한 것을 밝힐 것), 기록은 CLI 몫. 리뷰 지시가 아니다.
- **템플릿 프롬프트**: 공용 리뷰 프롬프트 또는 프레이밍 템플릿에서 CLI가 조립한 프롬프트. `--prompt-file`로 사용자가 준 프롬프트와 구분된다.
- 게이트 근거: 목표·제약·성공 기준·영향 파일이 위에 모두 명시됨(4/4).

## Ambiguity 자가진단
*각 항목이 명확하면 체크. 3개 이상 미체크면 구현 진입 금지 — 인터뷰/브레인스토밍으로 복귀해
모호성을 제거한다. 게이트를 통과하면 그 근거를 위 Ontology 섹션에 한 줄로 남긴다.*

- [x] **Goal 명확도** (40%) — 목표가 한 문장으로 구체화되었는가?
- [x] **Constraint 명확도** (30%) — 기술/시간/범위 제약이 명시되었는가?
- [x] **Success 기준** (30%) — 완료를 어떻게 측정하는가?
- [x] **Context 명확도** (brownfield 한정) — 영향 받는 기존 코드/파일을 식별했는가?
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

성공 기준: 새 단위 테스트(claude만 붙고 codex·custom·`--prompt-file`은 그대로)와 기존 `buildPrompt` pin 테스트가 함께 통과, `npm run test` 전체 exit 0.

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

- `src/commands/review.mjs` `runReview`(프롬프트 조립 `:635`, 기록 `:688-694`), `engineArgv` `:419-423`
- `tests/review-command.test.mjs` 공용 프롬프트 pin 테스트 `:156-172`
