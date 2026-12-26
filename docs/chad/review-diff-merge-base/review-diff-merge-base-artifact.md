# review-diff-merge-base — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-26T20:23:24.682Z — codex (harness-team review)

- engine: codex · model: gpt-6-luna · scope: worktree · base: refs/remotes/origin/main · mergeBase: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · tip: c5258f9cd6627adf7cd5666373684c4bbbe6fa47 · exit 0 · 260 B

```text
No significant findings found.

**Verdict:** The diff scope now gives reviewers the merge-base SHA and the matching `git diff <mergeBase> HEAD` command, addressing the base-tip comparison ambiguity. The untracked task files contain no additional code changes.
```

<!-- harness:review kind=codex scope=worktree tip=c5258f9cd6627adf7cd5666373684c4bbbe6fa47 at=2026-12-26T20:23:24.682Z -->

## Learnings

**판별 (작성 세션, 2026-12-27)** — 발견 없음, 조치 없음. 설정 기본 모델 `gpt-6.2-sol`은 ChatGPT 계정에서 지원되지 않아 exit 1(증거 미기록)이었고, `--model gpt-6-luna`로 다시 돌렸다.

**검증 (2026-12-27, node 24.22.2)**
- 수정 전 코드에서 새 단언이 `Scope: diff against origin/main.`으로 실패하는 것을 확인했다.
- `npm test` → `ℹ tests 1491` / `ℹ pass 1490` / `ℹ fail 0` / `ℹ skipped 1`, perf `ℹ pass 1`. `doctor` → `1 warning(s)`(Codex 훅 신뢰 — 이전과 같은 환경 경고).
- e2e: 임시 저장소에서 `feat`가 갈라진 뒤 `main`에 커밋을 하나 더 얹고, `.harness/reviewers.json` custom 엔진을 `printf %s {prompt}`로 두어 `review custom` 실행 →
  artifact의 프롬프트가 `Scope: diff against refs/remotes/origin/main — the commits since 5469337…, the merge base with refs/remotes/origin/main (git diff 5469337… HEAD).`였고, `git merge-base origin/main HEAD`와 같은 sha였다.
