# review-diff-merge-base — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- 바뀐 파일: `src/commands/review.mjs`(diff scope 채움 문구), `tests/review-command.test.mjs`(buildPrompt 단언 + resolveScope→runReview 배선 테스트), `commands/harness-review.md`(채움 설명), `CHANGELOG.md`(`### Fixed`).
- 검증하지 못한 것: 리뷰어가 새 문구를 받고 실제로 merge-base 기준으로 diff를 보는지(엔진 행동)는 확인하지 않았다 — e2e는 프롬프트 문구까지만 본다. PR #210 같은 분기 상황에서 codex를 다시 돌려 오탐이 사라지는지도 아직 보지 않았다.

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

**판별 (작성 세션, 2026-12-27)** — 발견 없음, 조치 없음. 설정 기본 모델 `gpt-6.2-sol`은 ChatGPT 계정에서 지원되지 않아 exit 1(증거 미기록)이었고, `--model gpt-6-luna`로 다시 돌렸다.

**검증 (2026-12-27, node 24.22.2)**
- 수정 전 코드에서 새 단언이 `Scope: diff against origin/main.`으로 실패하는 것을 확인했다.
- `npm test` → `ℹ tests 1491` / `ℹ pass 1490` / `ℹ fail 0` / `ℹ skipped 1`, perf `ℹ pass 1`. `doctor` → `1 warning(s)`(Codex 훅 신뢰 — 이전과 같은 환경 경고).
- e2e: 임시 저장소에서 `feat`가 갈라진 뒤 `main`에 커밋을 하나 더 얹고, `.harness/reviewers.json` custom 엔진을 `printf %s {prompt}`로 두어 `review custom` 실행 →
  artifact의 프롬프트가 `Scope: diff against refs/remotes/origin/main — the commits since 5469337…, the merge base with refs/remotes/origin/main (git diff 5469337… HEAD).`였고, `git merge-base origin/main HEAD`와 같은 sha였다.

**재리뷰 반영 (2026-12-27, 커밋별 read-only 리뷰 — 1ef7176·1964495)**
- 1ef7176 P2 진짜 결함(테스트 공백): diff scope에서 `resolveScope`→`runReview` 배선을 보는 테스트가 없었다. `resolveScope: diff scope passes the merge base, not the moved base tip, to the reviewer`를 더했다 — 분기 뒤 main을 한 커밋 전진시키고, 프롬프트에 분기점 sha가 있고 main tip은 없음을 본다. 수정 전 `review.mjs`로 돌리면 fail 1, 수정 후 pass다.
- 1ef7176 P3 진짜(주석): "diff는 깨끗한 트리"는 `--scope diff`를 dirty 트리에서 부르는 경우와 어긋난다. 범위가 `mergeBase..HEAD`(미커밋 제외)라고 고쳤다. 동작 변화 없음.
- 1964495 P3 4건 진짜: spec In·영향 파일 수에 `CHANGELOG.md` 추가, `### 원천`/`### 발견` 내용 위치 바로잡음, 판별·검증을 `## Reviews` 안으로 옮김, `## 결과` 채움.
- 오탐 2건: spec 승인 체크는 사용자 지시(2026-12-27)로 했다. codex가 본 트리는 CHANGELOG까지 포함한 뒤였고 그 뒤 커밋 1ef7176까지 코드는 바뀌지 않았다.
- `npm test`(재리뷰 반영 뒤) → `ℹ tests 1492` / `ℹ pass 1491` / `ℹ fail 0` / `ℹ skipped 1`. `pr-check` 통과.

## Learnings
