# prompt-audit-fixes — Spec

## 목적 / 요구사항
`/doctor prompt-audit`(2026-12-12, 대상 모델 Opus 5.5)이 에이전트 지시 파일에서 서로 모순되는 규칙과 현재 모델을 과하게 미는 문구를 찾았다.
- **문제**: (1) 같은 상황에 두 파일이 반대 규칙을 줘 세션마다 판단이 갈린다. (2) 3단계 이상이면 무조건 플랜 모드, "서브에이전트 적극 활용" 같은 문구가 현재 모델에 과잉 계획·과잉 위임을 부른다.
- **영향**: 이 저장소의 매 세션, 그리고 템플릿을 받는 모든 소비자 프로젝트.
- **기대 결과**: 충돌이 사라지고, 플랜 모드·위임은 이득이 분명할 때만 쓰도록 문구가 바뀐다.
- **제약**: 관리 절은 `templates/*.hbs`와 루트 파일이 함께 바뀌어야 한다(드리프트 테스트). 고정된 문구(`tests/agent-files.test.mjs:208-210`, `:464`)는 유지한다.

## 범위 (In / Out)
- **In**: `CLAUDE.md`·`templates/CLAUDE.md.hbs` — §1 플랜 모드, §2 서브에이전트, §6 버그 수정. `AGENTS.md`·`templates/AGENTS.md.hbs` — 핵심 원칙의 임시 수정 줄. `.claude/commands/harness-release.md:14`. 저장소 밖(사용자 승인): `~/.claude/commands/run-job-scraper.md` 삭제.
- **Out**: 감사의 나머지 항목(§3 강조 문구, `/model opus` 예시, `게으름 금지` 라벨, `~/.claude` rules·agents 문구, §5-A 게이트, 플러그인) — 효과가 작거나 측정되지 않은 가설이라 이번에 하지 않는다(사용자 결정 2026-12-12).

## 원천 검토 (R1)
### 원천
- prompt-audit 리포트·findings (스레드 저장소, 2026-12-12)
- `MAINTAINING.md:198`, `src/commands/release.mjs:247-255` (release 실행 중 경고는 advisory)

### 발견
- 버그 리포트: 프로젝트 §6 "바로 고친다" ↔ 전역 `CLAUDE.md:13` "진단 요청엔 구현하지 않는다" → 결정: 고쳐 달라는 리포트만 재현·원인 확인 후 바로 고치고, 증상 질문엔 진단을 보고한다.
- 임시 수정: `AGENTS.md:11` "없다" ↔ 전역 `CLAUDE.md:27` "제약·제거 조건 명시 시 허용" → 결정: 명시 시 허용.
- harness-release: `:14` "실행 중 적용하지 않는다" ↔ 4단계 적용 지시·`MAINTAINING.md:198` "가급적" → 결정: MAINTAINING에 맞춰 advisory로.
- run-job-scraper: command(`python`) ↔ skill(`uv run`), 대상은 uv 프로젝트 → 결정: command 삭제.
- 검토 완료: 2026-12-12

## 설계 / 접근
문구만 바꾼다. 각 관리 절 변경은 템플릿에 먼저 쓰고 루트 파일에 같은 텍스트를 반영한 뒤 `npm test`로 드리프트·고정 문구를 확인한다.

## Ontology
- **플랜 모드 게이트**: 사용자 승인을 받고 시작하는 작업의 범위 — 접근이 여러 갈래이고 되돌리기 비싼 작업만.
- **조사 위임**: 크고 독립적인 리서치를 컨텍스트 격리 서브에이전트에 맡기는 것 — 기본값이 아니라 이득이 비용을 넘을 때.
- 게이트 근거: 결정 4건이 사용자 답으로 확정됨(2026-12-12).

## Ambiguity 자가진단
- [x] **Goal 명확도** (40%) — 충돌 4건 해소 + 과잉 지시 2건 재작성
- [x] **Constraint 명확도** (30%) — 문구만, 템플릿 동반, 고정 문구 유지
- [x] **Success 기준** (30%) — `npm test` 통과, 위 결정이 파일에 반영
- [x] **Context 명확도** (brownfield 한정) — 대상 파일·줄 식별
- [x] **Ambiguity ≤ 0.2** — 가중합 1.0

## Done evidence
<!--
```json
{ "version": 1, "review": "required", "tests": "required" }
```
-->

## 참고
- `tests/agent-files.test.mjs:28` (루트↔템플릿 드리프트), `:208-210`, `:464`
