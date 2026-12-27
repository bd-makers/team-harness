# default-reviewer-claude — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- `resolveReviewer({ targetDir })` → `{"engine":"claude","model":"opus","source":"default"}`
- `npm test` → 1515건 중 1514 통과, 1 skip · `npm run docs:check` → 통과


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-27T06:21:26.094Z — claude (harness-team review)

- engine: claude · model: opus · scope: diff · base: refs/remotes/origin/main · mergeBase: 4d6d34d459f7d560e2248967aaf83cb05bcb0115 · tip: 2d25c922e9dc9d9af7be82fc89c80285f68b3c23 · exit 0 · 3245 B

```text
P1은 없습니다. P2 2건은 머지 전에 정리하기를 권합니다. 설정 파일은 의도대로 동작하며, 문제는 팀 전체에 미치는 영향과 근거 기록입니다.

## P1
없음.

## P2

**1. `.harness/reviewers.json:5`: codex를 쓸 수 있는 팀원도 기본 리뷰가 claude/opus로 바뀝니다.**
- 이 파일은 커밋되는 팀 공유 설정이고, `default`는 probe 체인(codex → claude)보다 앞섭니다(`src/commands/review.mjs:266-278`).
- 작성자가 Claude이므로 엔진을 생략한 리뷰에서 vendor 분리가 사라집니다. `commands/harness-review.md`도 claude 엔진은 "같은 모델의 맹점은 공유한다"고 적고 있습니다.
- `AGENTS.md` 역할표와 D2는 여전히 리뷰어를 Codex로 둡니다. D7이 claude 엔진을 허용하므로 금지 위반은 아니지만, 기본값을 뒤집은 결정이 `docs/decisions.md`에 없습니다.
- 권장: 후속 커밋 `ee5acd1a`(D13, codex를 `default`보다 앞에 둠)와 함께 머지하십시오. 이 PR을 먼저 머지한다면 임시 조치라는 점과 제거 조건을 결정 로그나 spec에 적어야 합니다.

**2. `docs/hslee/default-reviewer-claude/default-reviewer-claude-spec.md:5`: "codex는 … 계정 모델 오류로 실패한다"는 근거가 저장소 기록과 맞지 않습니다.**
- 과거의 400 오류는 개인 `~/.codex/config.toml`의 모델 값 때문이었고, 2026-09-25에 복구된 것으로 기록돼 있습니다(`review-base-full-ref-artifact.md:31`).
- 그 뒤로도 codex 리뷰는 exit 0으로 기록됐습니다. 최근 예는 2026-12-12 `docs/hslee/review-session-facts`(기본 모델)와 2026-12-26 `docs/chad/review-diff-merge-base`(`gpt-6-luna`)입니다.
- 지금 다시 실패한다면 어느 머신·계정·모델에서 났는지와 오류 출력을 남기십시오. 한 머신의 문제라면 팀 `default`로 풀 일이 아닙니다.

## P3

- **`default-reviewer-claude-plan.md:8`**: `npm test`·`docs:check` 통과가 체크돼 있지만 artifact의 `## 결과`가 비어 있어 확인할 근거가 없습니다. 명령과 결과를 한 줄씩 적으십시오.
- **`default-reviewer-claude-spec.md:12`**: 후속 순서를 "codex → gemini → claude"로 적었습니다. 그러나 Gemini는 D7에서 제외됐고, `ee5acd1a`의 실제 순서에도 없습니다.

## 확인한 것
- `resolveReviewer`를 이 저장소에서 직접 실행했습니다. 엔진을 생략하면 `claude`/`opus`/`source: default`이고, `codex`를 명시하면 그대로 codex입니다.
- JSON은 스키마를 통과하며, `.gitignore`에 걸리지 않고, npm 패키지 `files`에도 들어가지 않아 소비자 프로젝트에 영향이 없습니다.
- 보안 문제는 보이지 않습니다. `custom.command`가 없어 새로운 셸 실행 경로가 생기지 않습니다.

## 검증하지 못한 것
- `npm test`와 `npm run docs:check`는 실행하지 않았습니다. 작성자가 확인해야 합니다.
- 현재 codex가 실제로 실패하는지는 실행해 보지 않았습니다.

**최종 판정: 조건부 승인.** 코드 결함은 없습니다. P2-2의 근거를 바로잡고, P2-1은 후속 PR과 함께 머지하거나 임시 조치임을 명시한 뒤 머지하십시오.
```

<!-- harness:review kind=claude scope=diff tip=2d25c922e9dc9d9af7be82fc89c80285f68b3c23 at=2026-12-27T06:21:26.094Z -->

판별(작성 세션): P2-1 — 유효. 후속 PR이 claude를 공식 기본으로 정하고 D13을 남긴다(vendor 분리 상실은 사용자가 확인하고 정함). P2-2·P3 2건 — 유효, spec 근거를 좁혀 적고 결과를 채웠다.

## Learnings
