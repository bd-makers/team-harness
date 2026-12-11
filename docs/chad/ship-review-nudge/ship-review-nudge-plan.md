# ship-review-nudge — Plan

## 목표
코드 리뷰 기록 없이 ship하면 pr-check와 ship 절차가 그 사실을 명시적으로 알리고 리뷰를 먼저 권한다(막지 않음).

## 단계
- [x] [사람] spec 검토 승인 — chad (2026-12-11 세션 AskUserQuestion 응답 "승인")
- [x] 1. pr-check: 코드 리뷰 기록 없음 note + 테스트
- [x] 2. ship 명령 문서: 리뷰 확인 단계·보고 줄, Codex 스킬 미러, pin 테스트, README·harness-cycle 동기화
- [x] 3. 전체 테스트·docs:check 통과
- [x] 3a. done 가드 리뷰 마커도 열 0 단독 줄·fence 밖만 센다 — 공용 파서 수정 (사용자 요청, 2026-12-11)
- [ ] 4. ship 완료

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- 2026-12-11: 리뷰 마커는 열 0 단독 줄이고 코드 fence 밖인 것만 기록이다(done 가드·pr-check·migrate 공통)
- 2026-12-11: "코드 리뷰 기록" 정의 추가 — 문서 전용 프레이밍(shipcheck·contrarian·simplifier)은 세지 않는다

## 참고
-
