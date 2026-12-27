# reviewer-choice — Spec

## 목적 / 요구사항

- **문제**: 리뷰어가 팀 공유 `default` 하나라 팀원마다 쓸 수 있는 프로바이더가 다른 상황에 맞지 않고, 리뷰가 묻지 않고 돈다.
- **기대 결과**: 팀원별 리뷰어 설정, codex → gemini → claude/opus 순서, 실행 전 사용자 확인.
- **제약**: 하네스 전체(명령 문서·템플릿)에 적용. 자동 작업은 시작할 때 한 번만 묻는다.

## 범위 (In / Out)

- **In**: `review` 리뷰어 판정 순서, 개인 설정 `reviewer`, `review --propose`, 명령 문서의 실행 전 확인, 템플릿·루트 AGENTS.md, D13, CHANGELOG.
- **In(대기)**: gemini 엔진 — 이 Mac의 gemini 0.35.0은 `UNSUPPORTED_CLIENT`로 실행되지 않아 사용자 결정을 기다린다.
- **Out**: 실행 가능 여부 live probe — 비용이 들고, 실패 후 재질문이 덮는다. CLI 수준 확인 강제 — CLI는 비대화형이다.

## 원천 검토 (R1)

### 원천
- 사용자 요청(2026-12-27)과 승인한 동작 1–5, `docs/decisions.md` D2·D7.

### 발견
- task 프로필과 개인 설정의 우선순위가 요청에 없음 → 결정: task 프로필이 위(그 task에 대한 명시 선택). 어차피 실행 전에 묻는다.
- "자동 작업은 한 번만" 대 "실패하면 다시 묻기" → 결정: 시작 질문에서 claude 대체 동의까지 받는다.
- `default`가 뒤로 가면 codex 모델 프로필이 무시됨 → 결정: codex를 고를 때 `default`가 codex 프로필이면 그 프로필을 쓴다.
- 검토 완료: 2026-12-27

## 설계 / 접근

`resolveReviewer`가 순서를 판정한다. `review --propose`는 판정만 출력하고, 확인은 `commands/harness-review.md`의 "실행 전 확인"이 정본이다.

## Ontology

- **제안 리뷰어**: `--propose`가 알려 주는 실행 전 판정 값.
- **개인 설정**: `.harness/config.json` `reviewer` — 프로필 이름 또는 엔진 이름.
- 게이트 근거: 목표·제약·성공 기준·영향 파일이 위에 명시됨.

## Ambiguity 자가진단

- [x] **Goal 명확도** (40%)
- [x] **Constraint 명확도** (30%)
- [x] **Success 기준** (30%) — 순서·propose 테스트 통과, 문서에 확인 절차.
- [x] **Context 명확도** (brownfield 한정)
- [x] **Ambiguity ≤ 0.2**

## Done evidence
<!--
```json
{ "version": 1, "review": "required", "tests": "required" }
```
-->

## 참고

- 선행 task: `default-reviewer-claude`
