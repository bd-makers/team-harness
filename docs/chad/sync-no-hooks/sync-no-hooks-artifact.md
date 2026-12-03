# sync-no-hooks — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- 2026-12-03 `tests/sync-no-hooks.test.mjs` 먼저 작성 → `sync: unknown flag --no-hooks`로 실패 확인 → `src/commands/sync.mjs`·`src/cli-args.mjs` 구현 뒤 통과.
  변이 확인: 가드를 `if (false && …)`로 바꾸면 "훅 바이트 그대로" 테스트가 실패(pass 1 / fail 1), 원복.
- 2026-12-03 ship 6번 URL 안내를 커밋 SHA raw URL로 바꿨다. 근거 `curl -sI`(공개 저장소):
  `raw.githubusercontent.com/…/<ref>/….svg` → `image/svg+xml`·`nosniff`·`CSP …; sandbox`, gitlab.com `/-/raw/<ref>/….svg` → `image/svg+xml`·`Content-Disposition: attachment`.
  PR 본문 실제 렌더·비공개 저장소는 미확인이라 문서에 단서로 남겼다.
- 옛 문구 "PR head 브랜치의 파일 URL(blob)"를 `tests/docs-retired-phrases.json`에 등록, 그 문구를 고정하던 `tests/agent-files.test.mjs` 단언을 새 문구·forge 형식 두 개로 바꿨다.
  전수 검색(`grep -rn blob` commands·skills·templates·src·README·docs/*.html) 결과 같은 안내는 ship.md 한 곳뿐이었다.
- `npm test`: tests 1487 / pass 1486 / fail 0(+perf 1/1). `npm run docs:check` 통과(`docs:generate`로 overview에 새 테스트 파일 한 행 추가).
  `node bin/harness-team.mjs doctor`: 경고 1건(`.codex/hooks.json` 훅 신뢰 미승인 — 이번 변경과 무관한 로컬 환경).
- 범위 보충: spec In 목록 외에 `tests/agent-files.test.mjs`·`tests/docs-retired-phrases.json`·`docs/harness-overview.html`(생성물)을 바꿨다 — 문구 변경의 계약 테스트·생성물 후속이다.


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*


## Learnings
