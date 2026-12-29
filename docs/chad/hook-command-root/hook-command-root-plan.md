# hook-command-root — Plan

## 목표

세션이 하위 폴더나 worktree에 있어도 하네스 훅이 실행되고 현재 트리를 검사한다.

## 단계
- [x] 템플릿 훅 경로, CLI 대상 탐색, init·migrate 변환 구현
- [x] 회귀 테스트와 migrate 문서·CHANGELOG·overview 갱신
- [x] 다운스트림 설정 사본에 적용
- [x] 리뷰 반영, 최종 코드로 `npm test`와 실제 세션 확인
- [x] ship 완료

## Ontology 변경 로그

- 2026-12-26: 훅 스크립트 위치와 검사 대상 트리를 구분한다.

## 참고
- 다운스트림의 임시 배선(`cd "$(git rev-parse --show-toplevel)" && …` 2개)은 옛 템플릿 형태가 아니라 변환되지 않는다.
  이 판을 들일 때 그 2개를 템플릿 형태로 바꾼 뒤 `init`을 돌린다. 그대로 돌리면 훅 묶음이 중복된다.
