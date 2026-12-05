# sync-no-hooks — Spec

## 목적 / 요구사항
**문제**: `harness-team sync`는 cursor 미러를 만든 뒤 post-commit·pre-push 훅 설치를 항상 부른다(`src/commands/sync.mjs:9-10`).
`installGitHook`은 덮어쓰지 않고 표식 없는 sh 훅 맨 위에 블록을 삽입하지만, 훅 관리자(lefthook 등)가 pr-check를 이미
자기 설정으로 돌리는 저장소에서는 그 삽입이 (1) pr-check 이중 실행 (2) CLI 부재 정책 불일치(하네스 블록은 통과, 관리자 설정은 차단일 수 있음)
(3) 공유 hooks 디렉터리라 모든 worktree 영향을 낳는다. 그래서 그런 저장소는 sync를 피하고 `.mdc`를 손으로 쓰며 manifest가 어긋났다
(kc-platform 실측, 2026-12-03 — `kc-layer-structure.mdc`가 manifest에 없음).

**기대 결과**: `harness-team sync --no-hooks`가 미러·manifest만 갱신하고 훅 파일은 한 바이트도 바꾸지 않는다.

**A2(같은 MR)**: `commands/harness-ship.md` 6번이 PR 본문 SVG를 "PR head 브랜치 blob URL"로 걸라고 한다. 머지 뒤 브랜치가 지워지면 깨지고
blob 페이지는 HTML이다. 커밋 SHA로 고정한 raw URL로 바꾼다.

**제약**: 기본 동작(플래그 없음)은 바뀌지 않는다. 버전 bump는 하지 않는다(harness-release 몫).

## 범위 (In / Out)
- **In**: `src/commands/sync.mjs`, `src/cli-args.mjs`(sync 플래그·summary), README sync·pre-push 절, `commands/harness-sync.md`(리뷰 P2), `commands/harness-ship.md` 6번, CHANGELOG `[Unreleased]`, 테스트(`tests/sync-no-hooks.test.mjs`, 문구 계약 `tests/agent-files.test.mjs`·`tests/docs-retired-phrases.json`), 생성물 `docs/harness-overview.html`.
- **Out**: 훅 관리자 자동 감지(lefthook은 `core.hooksPath`를 쓰지 않아 기존 판정으로 안 잡히고, 파일 서명 감지는 깨지기 쉽다 — 명시 플래그가 더 단순).
  A3(HTML 검사기 CLI)은 다운스트림 CSP로 해결해 철회, A4·A5는 별도 이슈.

## 원천 검토 (R1)
### 원천
- kc-platform 실측 검토 `harness-0.59-improvement-proposal.md`(kc 저장소, 2026-12-03)
### 발견
- (resolved) 원문 A1의 "sync가 pre-push를 덮는다"는 부정확 — 삽입이다(`src/git-hooks.mjs:103-148`). → 문제 정의를 이중 실행·정책 불일치로 바꿨다.
- (resolved) A2 forge 헤더 실측(2026-12-03 `curl -sI`): GitHub `raw.githubusercontent.com/<o>/<r>/<sha>/<path>.svg` → `image/svg+xml`, `nosniff`, `CSP: …; sandbox`.
  gitlab.com `/-/raw/<sha>/<path>.svg` → `image/svg+xml`, `Content-Disposition: attachment`, `nosniff`(`<img>`는 attachment를 무시한다 — 추론).
  공개 저장소 기준이며 비공개 저장소·PR 본문 실제 렌더는 미확인.
- 검토 완료: 2026-12-03

## 설계 / 접근
- `sync.mjs`: `ctx.flags['no-hooks']`면 `installPostCommitHook`·`installPrePushHook`을 부르지 않고 `hooks: skipped (--no-hooks)` 한 줄을 출력한다.
- `cli-args.mjs` sync 항목 `flags: ['no-hooks']`, summary에 플래그를 반영한다.
- 문서: README에 "훅 관리자가 pr-check를 직접 돌리면 `sync --no-hooks`" 한 줄. ship 6번 URL 안내를 SHA raw URL + forge 형식 예시 + 비공개 저장소 단서로 바꾼다.

## Ontology
- **훅 관리자 소유 훅**: lefthook·husky 등이 생성·재생성하는 `.git/hooks/*` 또는 `core.hooksPath` 파일. 하네스가 끼워 넣으면 관리자 재설치 때 사라지거나 이중 실행된다.
- 게이트 근거: 변경 지점 2곳(sync·cli-args)과 문서 2곳이 특정됐고 완료 기준이 바이트 비교로 검사 가능하다.

## Ambiguity 자가진단
- [x] **Goal 명확도** (40%) — `sync --no-hooks`는 훅 파일을 바꾸지 않고 미러·manifest만 갱신
- [x] **Constraint 명확도** (30%) — 기본 동작 불변, bump 없음
- [x] **Success 기준** (30%) — 아래 테스트
- [x] **Context 명확도** (brownfield 한정) — sync.mjs·cli-args.mjs·README·ship.md
- [x] **Ambiguity ≤ 0.2** — 가중합 1.0

## Done evidence
```json
{ "version": 1, "review": "required", "tests": "required" }
```
- 테스트: 기존 pre-push·post-commit 훅이 있는 임시 저장소에서 `sync --no-hooks` 뒤 두 훅 파일 바이트 동일 + `.cursor/rules/*.mdc`·manifest 생성. 플래그 없는 sync는 여전히 블록을 넣는다.
- `npm test` 통과, `node bin/harness-team.mjs doctor`·`docs:check` 통과.

## 참고
- 다운스트림: kc-platform task `kc-harness-059-followup`
- `tests/git-hooks.test.mjs`, `tests/cursor-rules-mirror.test.mjs`
