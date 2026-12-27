# default-reviewer-claude — Spec

## 목적 / 요구사항

- **문제**: 이 저장소는 `.harness/reviewers.json`이 없어 엔진을 생략한 `review`가 probe 체인(codex → claude)으로 간다. 작성 머신(집 Mac)에서는 2026-12-27 현재 codex가 PATH에 있어도 `codex exec`가 exit 1이다(개인 `~/.codex/config.toml`의 `gpt-6.1-sol`을 계정이 지원하지 않음). 다른 머신·과거 실행까지 실패한다는 뜻은 아니다.
- **기대 결과**: 이 저장소에서 엔진을 생략한 `review`는 claude/opus를 고른다.
- **제약**: 저장소 설정만 바꾼다.

## 범위 (In / Out)

- **In**: `.harness/reviewers.json` 추가(프로필 `claude-opus`, `default`).
- **Out**: 팀원별 선택, 실행 전 확인, 공식 기본 리뷰어 결정(D13) — 후속 PR(하네스 전체 변경). 기본값을 claude로 두는 근거는 사용자 결정이며 결정 로그는 그 PR이 남긴다.

## 원천 검토 (R1)

### 원천
- 사용자 요청(2026-12-27): 기본 리뷰어 변경은 별도 PR.

### 발견
- 없음
- 검토 완료: 2026-12-27

## 설계 / 접근

기존 `reviewers.json` 스키마(`profiles`·`default`)를 그대로 쓴다. 코드 변경 없음.

## Ontology

- **기본 리뷰어**: `reviewers.json`의 `default` 프로필. 엔진 인자·task 프로필이 없을 때 쓰인다.
- 게이트 근거: 목표·제약·성공 기준·영향 파일이 위에 명시됨.

## Ambiguity 자가진단

- [x] **Goal 명확도** (40%)
- [x] **Constraint 명확도** (30%)
- [x] **Success 기준** (30%) — `resolveReviewer`가 `claude`/`opus`/`default`를 돌려준다.
- [x] **Context 명확도** (brownfield 한정)
- [x] **Ambiguity ≤ 0.2**

## Done evidence
<!--
```json
{ "version": 1, "review": "required", "tests": "required" }
```
-->

## 참고

- `src/commands/review.mjs` `resolveReviewer`
