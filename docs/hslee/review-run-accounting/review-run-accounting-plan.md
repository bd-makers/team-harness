# review-run-accounting — Plan

## 목표
claude 리뷰 실행의 소요 시간·세션·비용을 `meta.reviews`에 남기고, 실패 시 원인을 패킷에 보인다(harness-audit F1·F5).

## 단계
- [x] [사람] spec 검토 승인 — hslee
- [x] `review.mjs`: claude argv `--output-format json`, `unwrapClaudeJson`, entry에 `durationMs`·`sessionId`·`costUsd`
- [x] `review.mjs`: exit≠0 패킷에 stdout(본문) 꼬리
- [x] `commands/harness-review.md` runner 표·기록 필드 설명, `tests/review-model.test.mjs` pin 갱신
- [x] 테스트 추가: `unwrapClaudeJson`(JSON·비JSON), 기록 필드, 실패 패킷 stdout 꼬리
- [x] `CHANGELOG.md` Unreleased 한 줄
- [x] `npm run test` 전체 통과
- [x] 실제 `harness-team review claude` 1회 — artifact 본문 모양·meta 세 키 확인, JSON의 usage 필드명을 artifact에 기록(후속 task 입력)
- [x] 리뷰(`harness-team review`) 기록·판별
- [ ] ship 완료

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- 2026-12-12: "리뷰 본문"·"실행 기록(run accounting)" 정의 추가(spec Ontology).

## 참고
- 감사 보고서·diff: thread storage `harness-audit-src-commands.md`·`.diff` (저장소 밖)
- 선행: `claude/review-session-facts` 머지
