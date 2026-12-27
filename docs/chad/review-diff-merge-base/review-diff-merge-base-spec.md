# review-diff-merge-base — Spec

## 목적 / 요구사항
*문제(오늘 무엇이 안 되는가) → 영향받는 사용자·시스템 → 기대 결과 → 제약 순으로 쓴다.
답 없는 질문은 요구가 아니다 — `## 참고` 절에 `- (open) …`으로 남긴다.
다른 역할에 물어야 하면 `- (ask:<역할>) …` → `(asked:<역할> <날짜> <링크>)` → `(answered <링크>)`로 상태를 적고, 반영하면 지운다.*


`harness-team review`의 diff scope(깨끗한 트리)는 리뷰어 프롬프트에 `diff against <base ref>`만 넣는다. 리뷰어가 이를 `git diff <base>`(tip 비교)로 읽으면,
분기 뒤 base에 들어온 변경이 브랜치에서 "제거"된 것처럼 보여 오탐이 난다(실측: PR #210 codex 리뷰 P2 2건이 이 브랜치가 바꾸지 않은 `src/commands/task.mjs`를 지목).
worktree scope는 `f62f833`에서 merge-base sha를 주도록 고쳤지만 diff scope는 빠졌다. `resolveScope`는 diff scope에도 `mergeBase`를 이미 계산해 넘기고 있다.
- 기대 결과: diff scope에서 merge-base를 잡으면 scope 문구에 그 sha와 `git diff <mergeBase> HEAD`를 준다. 못 잡으면 종전 문구 그대로.
- 제약: 공용 프롬프트 템플릿(placeholder)과 문서 미러의 text 블록은 바꾸지 않는다 — 채움 문구만 바꾼다.

## 범위 (In / Out)
*`- **In**: …`에 이번 task가 바꾸는 것(파일·모듈·동작)을, `- **Out**: …`에 하지 않기로 한 것과 그 이유 한 줄을 쓴다 —
요청하지 않은 기능·관련 없는 리팩터링이 섞이지 않게 긋는 경계다.*


- **In**: `src/commands/review.mjs` `buildPrompt`의 diff scope 채움 문구, `commands/harness-review.md` 3단계 "scope 자리의 채움" 설명, `tests/review-command.test.mjs`, `CHANGELOG.md` `### Fixed`.
- **Out**: worktree scope 문구 — 이미 맞다. 리뷰 기록(artifact·meta)의 `base`·`mergeBase` 필드 — 이미 둘 다 남긴다.
- **Out**: 프레이밍별 템플릿 — 모두 같은 `buildPrompt` 채움을 거친다.

## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(`/harness-interview`).
충돌·모순은 `(unresolved)`, 누락은 `(open)`(다른 역할에 물을 것이면 `(ask:<역할>)`)으로 적고, `→ 결정: …`으로 해결한 뒤 재대조해 `- 검토 완료: <날짜>`로 닫는다.
원천이 없으면 `- 없음 — <사유>` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천
- 없음 — 원천 문서 없는 내부 결함. 근거는 PR #210 codex 리뷰 판별(작성자 답글 2026-12-15)과 main의 `buildPrompt` 코드.

### 발견
- 없음
- 검토 완료: 2026-12-27

## 설계 / 접근


한 줄 수정이다. `scopeText`의 diff 분기에서 `mergeBase`가 있으면
`diff against <base> — the commits since <mergeBase>, the merge base with <base> (git diff <mergeBase> HEAD)`를 쓴다.
`diff against`로 시작해 placeholder의 선택지 이름과 맞는다(worktree 채움과 같은 규칙). diff scope는 깨끗한 트리라 범위는 `mergeBase..HEAD`다.

## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **diff scope 채움**: 깨끗한 트리에서 리뷰어 프롬프트의 `Scope:` 자리에 들어가는 문구. 리뷰 범위(`mergeBase..HEAD`)를 sha로 명시한다.
- 게이트 근거: 목표 한 문장·제약(템플릿 불변)·완료 기준(단위 테스트+e2e 프롬프트 확인)·영향 파일 4개가 위에 있다.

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

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

- `src/commands/review.mjs` `buildPrompt`·`resolveScope`, `tests/review-command.test.mjs` "공용 리뷰 프롬프트" 테스트, `f62f833`(worktree scope merge-base 수정)
