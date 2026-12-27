# prompt-audit-fixes — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- `CLAUDE.md`·`templates/CLAUDE.md.hbs`: §1 플랜 모드를 되돌리기 비싼 작업으로 좁힘, 검증 단계 플랜 모드 줄 삭제. §2 서브에이전트를 이득이 비용을 넘을 때만으로. §6은 고쳐 달라는 리포트만 바로 고치고, 증상 질문엔 진단을 보고.
- `AGENTS.md`·`templates/AGENTS.md.hbs`: 임시 수정은 제약·제거 조건을 적을 때만. `docs/harness-operations-playground.html:382` 같은 문구도 맞춤.
- `.claude/commands/harness-release.md:14`: `MAINTAINING.md:198`·`release.mjs`의 advisory 경고에 맞춤.
- 저장소 밖: `~/.claude/commands/run-job-scraper.md` 삭제(같은 이름 skill이 현행, 백업 `/tmp/prompt-audit-backup/`).
- 추가: §3 교정 규칙을 3회 승격 기준으로 합침, §5-A 트리거를 실질 변경 크기로 좁힘. `npm test` 1484 pass / 0 fail.
- `CHANGELOG.md` `[Unreleased]` 항목 추가. `npm test` 1484 pass / 0 fail / 1 skip(수정 전 1회차).

## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-12 — read-only-reviewer (별도 컨텍스트, D6) — PASS WITH MINOR
<!-- harness:review kind=claude-adversarial scope=worktree tip=none at=2026-12-12T14:20:00+09:00 -->
- **Important** §2 "검토·재확인은 직접 한다"가 D6(read-only 검증자 허용)과 충돌 → 수용. 구절 삭제, "몇 번의 읽기·검색으로 끝날 일은 직접 한다"만 남김.
- **Minor** §1 "바로 진행"이 task 규칙 생략으로 읽힐 수 있음 → 수용. "플랜 모드 없이 진행"으로.
- **Minor** §1↔§5-A, §6↔§5-A 겹침 → 모순 아님/기존 모호함, 조치 없음(범위 밖).
- **Minor** CHANGELOG 제목·harness-release 미기재 → 조치 없음(harness-release는 소비자에 배포되지 않는 메인테이너 문서).
- 리뷰어가 짚은 `docs/harness-operations-playground.html:382` 잔존 문구 → 수용, 맞춤.
- 조치 후 `node --test tests/agent-files.test.mjs` 45 pass / 0 fail, `npm run docs:check` 최신.

## Learnings
