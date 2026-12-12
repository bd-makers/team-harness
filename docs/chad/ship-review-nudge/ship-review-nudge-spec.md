# ship-review-nudge — Spec

## 목적 / 요구사항
- **문제**: ship 앞에 코드 리뷰를 권하는 장치가 없다. ship 7단계의 정합 검증(shipcheck)은 문서↔diff 정합만 보고,
  5단계는 "리뷰를 돌렸다면 기록"이라는 조건문뿐이며, shipcheck S4는 리뷰를 아예 안 했으면 na로 통과한다.
  그래서 `/harness-review` 없이 `/harness-ship`으로 바로 가도 아무도 알려 주지 않는다.
- **영향**: 하네스를 쓰는 모든 task의 ship·pre-push·CI 사용자.
- **기대 결과**: 변경의 중요도와 무관하게, 코드 리뷰 기록이 없으면 ship이 그 사실을 **명시적으로** 알리고 리뷰를 먼저 하라고 권한다.
  사용자는 무시하고 ship할 수 있다(막지 않는다).
- **제약**: D11 — 하네스가 강제하는 검사는 pr-check 문서 검사 하나다. 새 요건은 권장(안내)으로만 둔다.


## 범위 (In / Out)
- **In**: `src/commands/pr-check.mjs`(리뷰 기록 없음 안내 note), `src/commands/task.mjs` `parseIsoInstant`(문자열만 — 리뷰 P2), `parseReviewMarkers`(열 0 단독 줄·fence 밖만 — done 가드 포함), `commands/harness-review.md`(마커 형태 한 줄), `tests/done-guard.test.mjs`, `tests/pr-check.test.mjs`,
  `commands/harness-ship.md`(리뷰 확인 단계·보고 줄), `skills/harness-ship/SKILL.md`(Codex 미러 한 줄), `tests/ship-command.test.mjs`(pin), `README.md`·`docs/harness-cycle.md`(같은 사실의 다른 자리).
- **Out**: 차단(exit 1)으로 만들기 — D11 위반이고 사용자가 무시하고 ship할 수 있어야 한다.
  리뷰 품질·신선도(tip이 HEAD인지) 판정 — 기존 done 가드와 같이 "실행됐다는 사실"만 본다.
  AGENTS.md 수정 — eager 예산(`PROJECT_EAGER_MAX_BYTES`)과 정본이 ship 명령 문서이므로 건드리지 않는다.


## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(`/harness-interview`).
충돌·모순은 `(unresolved)`, 누락은 `(open)`(다른 역할에 물을 것이면 `(ask:<역할>)`)으로 적고, `→ 결정: …`으로 해결한 뒤 재대조해 `- 검토 완료: <날짜>`로 닫는다.
원천이 없으면 `- 없음 — <사유>` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천
- 없음 — 사용자 요청(2026-12-11 대화)이 유일한 원천이다.

### 발견
- 검토 완료: 2026-12-11


## 설계 / 접근

두 겹으로 알린다 — 결정론 안내 한 겹, 에이전트 절차 한 겹.

1. **pr-check note** — task마다 rev의 artifact 마커와 `meta.reviews`를 읽어, 판정 창(`evidenceWindowStart`) 안의
   **코드 리뷰** 기록이 하나도 없으면 `권장: 코드 리뷰 기록 없음 — …` note를 낸다. 다이어그램 안내와 같은 notes라
   통과/실패에 영향이 없고, ship 8단계·pre-push 훅·CI 세 호출처에 똑같이 보인다.
   코드 리뷰로 세지 않는 기록: kind `-shipcheck`(문서 정합)·`-contrarian`·`-simplifier`, scope가 코드 대상(`diff`·`worktree`·옛 `branch`,
   또는 없음)이 아닌 기록(`task-docs`·옛 `release-docs` — codex 1·2차 P2·P3), 리뷰 출력에 인용된 마커(2차 P2).
   그 밖의 kind(엔진 이름 그대로, `-adversarial`, `-testcritic`, `-scenario`)는 코드를 본 리뷰로 센다.
2. **ship 명령 문서** — 2단계(scope) 다음에 "리뷰 확인" 단계를 넣는다. 중요도와 무관하게 이 task의 코드 리뷰 기록을 확인하고,
   없으면 `AskUserQuestion`으로 "리뷰 먼저(권장) / 건너뛰고 ship 계속"을 묻는다. 건너뛰면 막지 않고 보고에
   `코드 리뷰: 미실행 (사용자 선택)`을 남긴다. 보고 형식에 `코드 리뷰:` 줄을 더한다.

## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **코드 리뷰 기록**: 이 task 판정 창 안의 artifact `harness:review` 마커 또는 `meta.reviews` 성공 항목 중 kind가
  문서 전용 프레이밍(`-shipcheck`·`-contrarian`·`-simplifier`)으로 끝나지 않고 scope가 코드 대상(`diff`·`worktree`·`branch`·없음)인 것.
  artifact 마커는 줄 맨 앞(열 0)에 단독으로 있고 열 0에서 연 코드 fence 밖인 것만 센다 — CLI가 쓰는 형태다.
  들여 연 fence 안의 열 0 마커는 구분하지 않는다(의도한 한계 — 손으로 쓴 artifact에서만 생긴다).
- **리뷰 권장 안내**: pr-check notes의 한 줄. 막지 않는다(D11). 게이트 통과 근거 — 목표·제약·성공 기준·영향 파일이 위에 모두 적혀 있다.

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
<!--
```json
{ "version": 1, "review": "required", "tests": "required" }
```
-->

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

- 다이어그램 안내 선례: `src/commands/pr-check.mjs` `taskFindings`의 `권장: 다이어그램 없음`
- 리뷰 증거 파서: `src/commands/task.mjs` `parseReviewMarkers`·`parseMetaReviews`·`evidenceWindowStart`
- 성공 기준: `node scripts/test-isolated.mjs --test tests/pr-check.test.mjs tests/ship-command.test.mjs` 통과 + `npm test` 통과
