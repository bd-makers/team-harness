# sync-no-hooks — Plan

## 목표
`harness-team sync --no-hooks`로 훅을 건드리지 않고 cursor 미러만 갱신하고, ship 6번 PR 본문 SVG URL을 커밋 SHA raw URL로 바꾼다.

## 단계
- [x] [사람] spec 검토 승인 — chad
- [x] 실패 테스트: `sync --no-hooks` 훅 바이트 동일·미러 생성
- [x] `sync.mjs`·`cli-args.mjs` 구현
- [x] README·CHANGELOG `[Unreleased]`
- [x] `commands/harness-ship.md` 6번 SHA raw URL 안내(A2)
- [x] `npm test`·doctor·docs:check
- [x] 리뷰 기록
- [x] ship 완료

## Ontology 변경 로그
- 훅 관리자 소유 훅 정의 추가

## 참고
- kc-platform task `kc-harness-059-followup`
