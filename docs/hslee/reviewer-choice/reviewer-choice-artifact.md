# reviewer-choice — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과
- 공식 기본 리뷰어 claude/opus, 개인 설정 `reviewer`, `review --propose`, 명령 문서의 실행 전 확인, D13.
- `npm test` → 0 fail · `npm run docs:check` → 통과 (리뷰 수정 뒤 재실행)
- 미검증: 에이전트가 실행 전 확인을 지키는지(문서 규범), codex 실제 실행.


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-27T06:18:20.153Z — claude (harness-team review)

- engine: claude · model: opus · scope: diff · base: claude/default-reviewer-claude · mergeBase: 2d25c922e9dc9d9af7be82fc89c80285f68b3c23 · tip: 2d81d2426377200fc7ac90a53376911360649c02 · exit 0 · 4044 B

```text
전하, P1(차단) 결함은 없습니다. 우선순위 판정과 `--propose`의 "실행·기록 없음"은 의도대로 구현됐습니다. 아래 P2 4건은 머지 전에 고치시길 권합니다.

## P2 (수정 권장)

1. **`src/commands/review.mjs:805`: 개인 설정으로 고른 프로필을 팀 기본값으로 잘못 표시합니다.**
   - `source`가 `task`가 아니면 모두 `reviewers.json default`로 출력합니다. 그래서 `config set reviewer plain` 뒤 `review`를 돌리면 `프로필 plain(reviewers.json default)`로 나옵니다.
   - 개인 설정이 엔진 이름이면 선택 근거가 아예 출력되지 않습니다.
   - `personal`의 텍스트 출력을 보는 테스트가 없습니다. `--json`의 `profileSource`는 정확합니다.

2. **`src/commands/review.mjs:621-622`: 개인 설정 오류의 복구 안내가 엉뚱한 파일을 가리킵니다.**
   - `config.json`이 깨졌거나 `reviewer` 값이 잘못돼도 `retry`는 `reviewers.json`이나 spec을 고치라고 합니다.
   - 에이전트가 이 안내를 따르면 개인 설정 문제로 팀 공유 파일을 수정하게 됩니다.

3. **`src/commands/review.mjs:282`: 개인 설정이 linked worktree에서 조용히 무시됩니다.**
   - `.harness/config.json`은 gitignore 대상이고 현재 `targetDir`에서만 읽습니다. 새 워크트리에는 이 파일이 없어 `default`나 claude/opus로 내려갑니다. 이 워크트리에도 파일이 없습니다.
   - D5가 워크트리 작업을 권장하므로 codex를 고른 팀원이 자주 겪을 상황입니다. 실행 전 확인이 피해를 줄이지만, 설정이 빠졌다는 표시는 없습니다.
   - 메인 체크아웃의 설정을 읽거나, 최소한 `commands/harness-review.md:41`에 워크트리마다 다시 설정해야 한다고 적어야 합니다.

4. **`skills/harness-review/SKILL.md:16-18`: 배포되는 Codex 스킬이 옛 순서를 지시합니다.**
   - "task 프로필 → `default` → probe fallback chain"이 그대로라 개인 설정과 claude/opus 기본값이 빠져 있고, 정본인 명령 문서와 모순됩니다.
   - `docs/prerequisites.md:36`, `docs/harness-task-guide.html:699`, `docs/harness-cheatsheet.html:128`, `docs/harness-rubric-guide.html:599`에도 codex → claude 폴백 설명이 남아 있습니다.

## P3 (사소)

- **`src/commands/review.mjs:624-625, 757`**: 대안이 여전히 모델 없는 `harness-team review claude`입니다. "동의 후 claude/opus로 대체"라는 새 규칙과 다르고, claude 자신이 실패했을 때도 같은 엔진을 권합니다. 745행의 분기를 재사용하면 됩니다.
- **`src/commands/review.mjs:291-293`**: `config set reviewer claude`는 opus가 아니라 CLI 기본 모델로 실행됩니다(`model: null`). 의도한 동작이면 `commands/harness-review.md:42`에 명시하는 편이 좋습니다.
- **`src/commands/review.mjs:582, 588`, `src/reviewers-config.mjs:53`, `commands/harness-review.md:31`**: 없어진 probe 선택을 아직 언급합니다. 588행은 사용자에게 보이는 오류 문구입니다.
- **`tests/review-command.test.mjs:212`**: 테스트 이름의 "없으면 지정 없으면 error"는 편집 중 남은 중복입니다.

## 검증 범위

- **확인함**:
  - `review --propose`를 `--json`과 `--framing adversarial`로 각각 실행했습니다. 둘 다 `claude --model opus`를 제안했고 작업 트리는 깨끗했습니다.
  - `npm run docs:check`가 통과했습니다. 다만 이 검사는 P2-4의 낡은 문구를 잡지 못합니다.
  - 템플릿과 저장소의 D2 정정 문장이 같습니다.
- **확인하지 못함**:
  - `npm test`는 plan mode라 돌리지 않았으니 작성자가 실행해야 합니다.
  - P2-1~3은 코드로만 확인했고 재현하지 않았습니다.
  - 에이전트가 실행 전 확인 절차를 실제로 지키는지는 문서 규칙이라 검증하지 못했습니다.

**최종 판정: 조건부 승인.** P2 4건을 고치고 `npm test`가 통과하면 머지해도 됩니다.
```

<!-- harness:review kind=claude scope=diff tip=2d81d2426377200fc7ac90a53376911360649c02 at=2026-12-27T06:18:20.153Z -->

판별(작성 세션): P2 4건·P3 4건 모두 유효. 조치 — source 표기, 개인 설정 오류의 복구 안내, 실패 대안 문구, `config set reviewer claude`를 opus로, 낡은 순서 문구(스킬·살아 있는 HTML 문서·prerequisites) 수정.
워크트리에서 개인 설정이 빠지는 것은 문서에 적는 것까지만 했다(메인 체크아웃 설정을 읽는 동작은 후속). 버전이 박힌 what-changes·simulation HTML은 기록이라 두었다.

## Learnings
