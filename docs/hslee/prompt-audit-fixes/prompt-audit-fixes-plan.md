# prompt-audit-fixes — Plan

## 목표
prompt-audit가 찾은 지시 충돌 4건을 없애고, 플랜 모드·서브에이전트 문구를 이득이 분명할 때만 쓰도록 다시 쓴다.

## 단계
- [x] [사람] spec 검토 승인 — hslee
- [x] CLAUDE.md §1 플랜 모드·§2 서브에이전트·§6 버그 수정 문구 재작성 (템플릿 동반)
- [x] AGENTS.md 임시 수정 줄을 제약·제거 조건 명시 시 허용으로 (템플릿 동반)
- [x] harness-release.md:14를 MAINTAINING.md:198과 맞춤
- [x] ~/.claude/commands/run-job-scraper.md 삭제 (저장소 밖, 백업 남김)
- [x] §3 교정 규칙·§5-A 파일 수 기준 정리 (사용자 추가 요청, 템플릿 동반)
- [x] npm test 통과 확인
- [x] 리뷰 기록 (artifact ## Reviews)
- [x] ship 완료

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- (none)

## 참고
- spec: prompt-audit-fixes-spec.md
