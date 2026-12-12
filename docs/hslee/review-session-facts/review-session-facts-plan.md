# review-session-facts — Plan

## 목표
claude 엔진 리뷰어의 템플릿 프롬프트 앞에 세션 사실 한 줄을 붙여, 리뷰 기록을 직접 남기려는 시도를 없앤다(harness-audit F2).

## 단계
- [x] [사람] spec 검토 승인 — hslee
- [x] `review.mjs`에 `CLAUDE_REVIEW_SESSION_FACTS`·`withReviewSessionFacts` 추가, `runReview` 프롬프트 조립에 적용
- [x] `tests/review-command.test.mjs`에 헬퍼 단위 테스트 추가
- [x] `commands/harness-review.md` claude 절 노트, `CHANGELOG.md` Unreleased 한 줄
- [x] `npm run test` 전체 통과
- [x] 리뷰(`harness-team review`) 기록·판별
- [ ] ship 완료

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- 2026-12-12: "세션 사실 줄"·"템플릿 프롬프트" 정의 추가(spec Ontology).

## 참고
- 감사 보고서 F2 (2026-12-12 harness-audit, thread storage)
