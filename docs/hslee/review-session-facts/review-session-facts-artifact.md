# review-session-facts — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과

- 2026-12-12: claude 엔진 + 템플릿 프롬프트(공용·프레이밍)에만 `CLAUDE_REVIEW_SESSION_FACTS` 한 줄을 앞에 붙였다
  (`withReviewSessionFacts`, `runReview` 프롬프트 조립). codex·custom 엔진과 `--prompt-file`은 바이트 단위로 그대로다.
  근거: harness-audit F2 — 기록된 claude 리뷰 22회 중 2회가 리뷰를 직접 남기려 했다.
- 검증: `npm run test` exit 0 — 1491 pass / 0 fail / 1 skip, 보조 스위트 1/1. 새 테스트
  "claude 엔진의 템플릿 프롬프트에만 세션 사실 줄이 앞에 붙는다" 통과. `npm run docs:check` exit 0.
- 남은 리스크: 실제 claude 리뷰 세션에서 효과는 미측정 — 같은 diff로 전후 claude 리뷰를 비교해야 한다(문장이 리뷰마다 ~60 토큰 추가).
- 후속(별도 task): 감사 F1(리뷰 `--effort` 스윕)·F3(리뷰 사용량 기록)·F6(plan 모드 대신 읽기 전용 allowlist).

## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-12T05:56:15.955Z — codex (harness-team review)

- engine: codex · model: default · scope: worktree · base: refs/remotes/origin/main · mergeBase: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · tip: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · exit 0 · 508 B

```text
전하, 지정한 기준 커밋 대비 변경과 untracked 파일을 검토했으며, **유의미한 P1/P2/P3 발견 사항은 없습니다.**

- `git status`, `git diff`, `git diff --check` 확인 완료.
- 추가 헬퍼·공용 프롬프트 동기화 테스트 **2개 통과**.
- 전체 테스트와 실제 Claude 세션의 행동 변화는 미검증입니다.
- 파일을 변경하지 않았으며, 추가 구현 결정도 내리지 않았습니다.

**최종 판정: 검토 범위에서 승인 가능.**
```

<!-- harness:review kind=codex scope=worktree tip=c5258f9cd6627adf7cd5666373684c4bbbe6fa47 at=2026-12-12T05:56:15.955Z -->

판별: 발견 없음 — 조치할 것 없다. 리뷰어가 미검증으로 남긴 전체 테스트는 작성 세션에서 돌렸다
(`npm run test` exit 0 · 1491 pass / 0 fail / 1 skip, 보조 1/1). 실제 claude 리뷰 세션에서 "리뷰를 직접 남기려는" 빈도가
줄었는지는 측정하지 않았다 — 같은 diff로 전후 claude 리뷰를 돌려 비교하는 것이 다음 확인이다(감사 보고서 Step 7).

## Learnings
