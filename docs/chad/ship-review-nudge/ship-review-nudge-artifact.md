# ship-review-nudge — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과

- **pr-check**: task마다 판정 창 안의 코드 리뷰 기록(artifact `harness:review` 마커 + `meta.reviews` 성공 항목,
  `-shipcheck`·`-contrarian`·`-simplifier` 제외)이 없으면 `권장: 코드 리뷰 기록 없음 — …` note를 낸다. 통과/실패는 그대로다(D11).
  ship 8단계·pre-push 훅·CI가 같은 안내를 본다. (`src/commands/pr-check.mjs` `hasCodeReview`)
- **ship 명령 문서**: 핵심 제약에 "코드 리뷰는 권장이고, 없으면 반드시 알린다" 추가. 2번 끝에 "리뷰 확인" — 중요도와 무관하게
  기록을 보고, 없으면 `AskUserQuestion`으로 리뷰 먼저(권장)/건너뛰고 계속을 묻는다. 건너뛰거나 물을 수 없으면
  보고에 `코드 리뷰: 미실행 (사용자 선택|확인 못 함)`. 보고 형식·예시에 코드 리뷰 줄 추가.
- **미러·문서**: `skills/harness-ship/SKILL.md`(Codex), `README.md` pr-check 절, `docs/harness-cycle.md` S7 행·§5.
- **테스트**: `tests/pr-check.test.mjs` 신규 1건(안내 표시·통과 유지, 문서 전용 프레이밍·실패 실행·재개 전 기록 제외,
  `-adversarial`·meta 성공 항목 인정). 기존 fixture artifact에 리뷰 마커를 넣고, 리뷰 누락을 다루는 done 가드 테스트는
  마커 없는 `UNREVIEWED`를 쓰게 했다. `tests/ship-command.test.mjs` pin 1건 신규·1건 정규식 갱신.

### 검증
```
$ node scripts/test-isolated.mjs --test tests/ship-command.test.mjs tests/pr-check.test.mjs
ℹ tests 47 · pass 46 · fail 1   (다이어그램 pin 정규식 — 문구 변경 반영 전)
$ npm test
ℹ tests 1489 · pass 1488 · fail 0 · skipped 1
ℹ tests 1 · pass 1 · fail 0          (perf)
$ node scripts/test-isolated.mjs --test tests/pr-check.test.mjs tests/ship-command.test.mjs   (리뷰 조치 후)
ℹ tests 47 · pass 47 · fail 0
$ npm test   (codex 2차 조치 후 최종)
ℹ tests 1489 · pass 1488 · fail 0 · skipped 1
ℹ tests 1 · pass 1 · fail 0          (perf)
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
```

### done 가드 확장 (2026-12-11, 사용자 요청)
- fence 규칙을 `src/md-fence.mjs`(`fencedLines`·`stripFenced`)로 옮기고 `parseReviewMarkers`가 fence 밖만 읽는다 — done 가드
  (`review: required`·`verify: required`), `migrate --adopt-reviews`, pr-check가 같은 판정을 쓴다. pr-check의 개별 `stripFenced` 호출은 지웠다.
- 소급 영향 실측(`docs/*/*/*-artifact.md` 전체): fence 밖 마커 266 · fence 안 4. fence 안 4개는 모두 shipcheck 출력의 인용 또는
  붙여 넣기용 초안(`ledger-only-pr-check`)이고, 네 task 모두 같은 kind의 실제 마커가 fence 밖에 따로 있다 — 판정이 바뀌는 task 없음.
- 테스트: `parseReviewMarkers` fence 3종(```·~~~·중첩 긴 fence) 단언, `review: required + fence 안 인용 마커뿐 → 차단` 통합 테스트.
  변이 확인: 파서의 `stripFenced`를 빼면 3개 테스트 실패(exit 1), 복원 후 통과.
```
$ npm test   (done 가드 확장 후)
ℹ tests 1491 · pass 1490 · fail 0 · skipped 1
ℹ tests 1 · pass 1 · fail 0          (perf)
$ npm run docs:generate && npm run docs:check   (새 모듈 src/md-fence.mjs 인벤토리 반영)
harness overview 생성 상태가 최신입니다.
```

### 최종 검증 (codex 3차 조치 후)
`npm test > /tmp/full7.log 2>&1` → exit 0, 요약 줄 원문(`grep -E "^ℹ " /tmp/full7.log`):
```
$ npm test
ℹ tests 1491
ℹ pass 1490
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
ℹ duration_ms 87697.571125
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1672.620084
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
```

### 최종 검증 (shipcheck S1 조치 후)
`npm test > /tmp/full8.log 2>&1` → exit 0, `grep -E "^ℹ (tests|pass|fail|skipped)" /tmp/full8.log` 원문:
```
ℹ tests 1491
ℹ pass 1490
ℹ fail 0
ℹ skipped 1
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
```

### 최종 검증 (shipcheck 2차 S1 조치 후)
`npm test > /tmp/full9.log 2>&1` → exit 0, `grep -E "^ℹ (tests|pass|fail|skipped)" /tmp/full9.log` 원문:
```
ℹ tests 1491
ℹ pass 1490
ℹ fail 0
ℹ skipped 1
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
```

### 최종 검증 (마커 판정 단순화 후)
위 "done 가드 확장"의 `src/md-fence.mjs` 설명은 당시 기록이다 — 최종 구현은 아래 shipcheck 3차 조치를 본다.
`npm test > /tmp/full10.log 2>&1` → exit 0, `grep -E "^ℹ (tests|pass|fail|skipped)" /tmp/full10.log` 원문:
```
ℹ tests 1491
ℹ pass 1490
ℹ fail 0
ℹ skipped 1
ℹ tests 1
ℹ pass 1
ℹ fail 0
ℹ skipped 0
$ npm run docs:check
harness overview 생성 상태가 최신입니다.
```

### 남은 리스크
- 리뷰 "품질"·신선도(tip이 HEAD인지)는 보지 않는다 — 실행 사실만 본다(done 가드와 같은 한계).
- 손으로 쓴 artifact 마커도 기록으로 센다 — 안내 목적이라 `review: required`와 같은 관대한 기준을 택했다.
- 열 0 단독 줄이 아닌 손 마커(목록·들여쓰기·산문 안)는 이제 증거가 아니다 — 이 저장소에는 없지만 다른 설치본에 있으면 done 가드가 막을 수 있다. 닫히지 않은 열 0 fence는 뒤 마커를 숨기고, 들여 연 fence 안의 열 0 마커는 센다.
- 공용 파서 `parseIsoInstant` 수정은 done 가드 판정에도 닿는다 — 문자열이 아닌 시각(손으로 깨뜨린 meta)을 이제 없는 기록으로 본다.
- `CHANGELOG.md`는 릴리스 때 갱신한다(이 task에서 건드리지 않음).


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-11T08:43:48.379Z — codex (harness-team review)

- engine: codex · model: default · scope: worktree · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 0df686c24d64da5309006a9993b49346de013b76 · exit 0 · 1408 B

```text
- **P2** [src/commands/pr-check.mjs:93](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/commands/pr-check.mjs:93) — `scope=task-docs`로 커스텀 프롬프트를 실행하면 일반 `kind=codex`로 기록될 수 있어, 문서만 리뷰했는데도 코드 리뷰 권장 안내가 사라집니다.
- **P2** [src/commands/pr-check.mjs:91](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/commands/pr-check.mjs:91) — 메타데이터의 잘못된 타임스탬프 객체가 판정 중 `TypeError`를 일으켜, 리뷰 권장 안내가 `pr-check` 자체를 실패시킬 수 있습니다.
- **P3** [commands/harness-ship.md:50](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/commands/harness-ship.md:50) — ship 절차는 `pr-check`와 같은 기준이라고 설명하지만 실패한 `meta.reviews` 항목을 제외하는 규칙이 빠져 있어 두 단계의 안내가 달라질 수 있습니다.

`git status`와 지정 커밋 기준 `git diff`로 범위를 확인하고 미추적 파일 5개를 읽었습니다. `git diff --check`와 ship 테스트 7개가 통과했고, 두 P2 동작은 인메모리 검증으로 확인했습니다. 임시 저장소를 만드는 `pr-check` 통합 테스트는 이번 읽기 전용 검토에서 실행하지 않았습니다.

**최종 판정 — P1은 없으며, P2 두 건은 머지 전에 수정하는 편이 좋겠습니다.**
```

<!-- harness:review kind=codex scope=worktree tip=0df686c24d64da5309006a9993b49346de013b76 at=2026-12-11T08:43:48.379Z -->

판별·조치 (2026-12-11):
- **P2 task-docs scope — 진짜 결함, 고침.** `review.mjs:590`이 `--scope task-docs --prompt-file`을 허용해 kind가 엔진 이름 그대로
  (`codex`)인 문서 리뷰가 기록될 수 있다. `isCodeReview`가 `scope=task-docs`를 제외하게 했고 테스트를 더했다.
  변이 확인: scope 조건을 지우면 `scope=task-docs 기록은 kind 가 엔진 이름이어도 세지 않는다` 단언이 실패(exit 1), 복원 후 통과.
- **P2 잘못된 타임스탬프로 TypeError — 진짜 결함, 고침.** 처음엔 `{}`·`[]`·`5`·`null`만 넣어 보고 오탐으로 판정했으나 틀렸다 —
  `{"toString": 1}`처럼 toString 을 가린 JSON 객체는 `ISO_INSTANT_RE.test`의 문자열 변환에서
  `TypeError: Cannot convert object to primitive value`를 던진다(`parseMetaReviews`·`evidenceWindowStart` 둘 다 `node -e` 재현).
  공용 파서라 done 가드에도 있던 결함이다. 근본 수정: `task.mjs` `parseIsoInstant`가 문자열만 받는다(배열 시각도 더는 통과하지 않음 — 더 엄격).
  테스트: `done-guard.test.mjs` 파서 단언, `pr-check.test.mjs` 깨진 meta 통합 단언. 변이 확인: 가드를 되돌리면 두 테스트 실패(exit 1), 복원 후 통과.
- **P3 ship 문서에 실패 항목 제외 누락 — 맞음, 고침.** ship 2번 리뷰 확인과 Codex 스킬에 "성공 항목"·`scope=task-docs` 제외를 적었다.

### 2026-12-11T08:55:58.091Z — codex (harness-team review)

- engine: codex · model: default · scope: worktree · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 0df686c24d64da5309006a9993b49346de013b76 · exit 0 · 1415 B

```text
- **P2** [src/commands/pr-check.mjs:94](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/commands/pr-check.mjs:94) — artifact 전체를 스캔하므로 문서 정합 검증(`shipcheck`) 출력의 코드 블록에 인용된 마커만으로도 코드 리뷰 권장 안내가 사라집니다.
- **P3** [src/commands/pr-check.mjs:89](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/commands/pr-check.mjs:89) — 저장소에 남아 있는 레거시 `scope=release-docs` 마커도 코드 리뷰로 집계되어, 릴리스 문서 검토만 있어도 권장 안내가 사라집니다.

1차 지적 3건의 수정은 확인했습니다. artifact와 메타데이터 모두 `task-docs`를 제외하고, `parseIsoInstant`는 문자열만 받으며, ship 명령과 Codex 스킬은 성공한 리뷰 항목만 센다고 명시합니다.

`git status`와 기준 커밋 대비 `git diff`로 추적 변경 9개와 미추적 파일 5개를 검토했습니다. `git diff --check`, 문서 생성 상태 검사, 읽기 전용으로 실행 가능한 테스트 11건이 통과했습니다. 두 발견은 Git 조회를 모킹한 `collectPrCheck`에서 재현했습니다. 임시 저장소를 쓰는 통합 테스트는 읽기 전용 요청에 따라 실행 범위에서 제외했습니다. 변경한 파일은 없습니다.

**최종 판정 — P1은 없습니다. P2 수정 후 머지를 권장합니다.**
```

<!-- harness:review kind=codex scope=worktree tip=0df686c24d64da5309006a9993b49346de013b76 at=2026-12-11T08:55:58.091Z -->

판별·조치 (2026-12-11, 2차):
- 1차 3건 수정은 codex가 확인했다.
- **P2 fence 안 인용 마커 — 진짜 결함, 고침.** `parseReviewMarkers`는 파일 전체를 스캔해 리뷰 출력 블록에 인용된 마커도 센다
  (이 artifact의 2차 출력도 `scope=release-docs`를 인용한다). pr-check는 `stripFenced`로 fence 밖만 읽는다 — fence 규칙은
  `review.mjs`의 `insertBeforeHeading`과 같은 `fencedLines` 하나를 공유한다(두 벌 금지). done 가드의 `review: required`도 같은
  전체 스캔이었다 — 처음엔 소급 무효화 위험으로 미뤘으나, 사용자 요청으로 같은 task에서 공용 파서를 고쳤다(아래 "done 가드 확장").
- **P3 옛 `scope=release-docs` — 맞음, 고침.** 저장소 실측: scope 분포 worktree 237·diff 170·branch 1·release-docs 1(`docs/hslee/audit-cleanup`).
  제외 목록 대신 코드 대상 scope 허용 목록(`diff`·`worktree`·`branch`, 없음은 옛 손 마커로 인정)으로 바꿨다.
- 변이 확인: `stripFenced` 제거 → `fence 안에 인용된 마커는 기록이 아니다` 실패(exit 1), 허용 목록을 task-docs 제외로 되돌림 →
  `옛 release-docs 같은 문서 scope 는 세지 않는다` 실패(exit 1). 둘 다 복원 후 통과.

### 2026-12-11T09:39:57.978Z — codex (harness-team review)

- engine: codex · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 2f4e6b57cc31198910823197792c3b9f07867934 · exit 0 · 1707 B

```text
- **P2** [src/md-fence.mjs:9](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/md-fence.mjs:9) — 목록 항목과 같은 줄에서 시작하는 fence를 놓쳐 인용 마커만으로 `review: required`와 레거시 `verify: required`가 모두 통과하고, 들여쓴 닫는 줄을 새 fence로 읽어 뒤의 실제 마커까지 누락합니다. [CommonMark 목록 규칙](https://spec.commonmark.org/0.31.2/#list-items)
- **P2** [src/md-fence.mjs:15](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/md-fence.mjs:15) — 줄 전체를 백틱 3개로 감싼 인라인 코드를 열린 fence로 오인해 뒤의 실제 마커로도 `done` 가드가 실패하고, 리뷰 블록은 `## Learnings` 뒤에 삽입됩니다. [CommonMark fence 규칙](https://spec.commonmark.org/0.31.2/#fenced-code-blocks)
- **P3** [skills/harness-ship/SKILL.md:30](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/skills/harness-ship/SKILL.md:30) — 스킬은 `diff`와 `worktree`만 인정한다고 안내해, 레거시 `branch` 또는 scope 없는 마커를 인정하는 `pr-check`와 리뷰 권장 여부가 달라질 수 있습니다.

`git status`와 `refs/remotes/origin/main` 기준 `git diff`로 검토했습니다. 기존 artifact 202개에서 유효 마커 4개가 제외됐으며, 필수 리뷰·검증 증거를 잃은 task는 0건이었습니다. 읽기 전용 테스트 11건과 문서 검사, `git diff --check`가 통과했고 두 P2는 `collectDoneIssues`에서 인메모리로 재현했습니다. 전체 테스트 스위트는 미실행이며 작업 트리 변경은 없습니다.

**최종 판정 — P1 없음. P2 두 건을 수정한 뒤 머지를 권장합니다.**
```

<!-- harness:review kind=codex scope=diff tip=2f4e6b57cc31198910823197792c3b9f07867934 at=2026-12-11T09:39:57.978Z -->

판별·조치 (2026-12-11, 3차):
- **P2 목록·인용 접두 뒤 fence — 진짜 결함, 고침.** `node -e` 재현: `- ```text` … `  ```` 뒤 실제 마커는 숨고 안의 인용만 셌다(`["quoted"]`),
  `> ```` 인용 fence 안 마커도 셌다(`["quoted","real"]`). `src/md-fence.mjs` 여는 줄이 목록(`- `·`1. `)·인용(`>`) 접두를,
  닫는 줄이 들여쓰기·`>` 접두를 허용한다.
- **P2 "```npm test```" 한 줄을 fence로 오인 — 진짜 결함, 고침.** 재현: 뒤 실제 마커가 숨었다(`[]`). CommonMark대로 백틱 fence의
  info string에 백틱이 있으면 fence가 아니다. `insertBeforeHeading`도 같은 규칙이라 리뷰 블록 삽입 위치도 함께 바로잡힌다.
- **P3 스킬의 scope 안내가 pr-check와 다름 — 맞음, 고침.** ship 명령·Codex 스킬에 옛 `branch`·scope 없음 인정을 적었다.
- 테스트: `parseReviewMarkers` 단언에 list·ordered·quote·inline 4경우 추가. 변이 확인: 목록 접두 허용을 빼면, 백틱 info 검사를
  빼면 각각 done-guard 테스트 실패(exit 1), 복원 후 통과.
- 소급 영향 재측정(새 규칙): 유효 마커 271 중 267 인정 — 빠지는 4개는 2차 측정과 같은 4개 artifact의 인용·초안이고 잃는 kind 없음.

### 2026-12-11T09:47:19.442Z — codex-shipcheck (harness-team review)

- engine: codex · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 1c03fbcef0e5a3107a1ec9f9a2aa3fd6762dd5c2 · exit 0 · 3474 B

```text
`refs/remotes/origin/main` 대비 17개 파일을 읽기 전용으로 검토했습니다. `git status`에서 작업 트리가 깨끗했고, `git diff --check`는 종료 코드 `0`이었습니다. Ship 테스트 7건, 파서 테스트 2건, 문서 생성 상태 검사가 통과했습니다. 임시 파일을 만드는 전체 `npm test`는 재실행하지 않았습니다.

| ID | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | Spec 요구사항과 구현 일치 | BLOCKER | **fail** | Spec은 “artifact 마커는 fence 밖의 것만 센다”고 명시합니다. diff는 `text.split('\n')`으로 줄을 나누고, 여는 fence 정규식은 CRLF의 `\r`을 처리하지 못합니다. 인메모리 재현에서 같은 입력이 LF에서는 `["real"]`, CRLF에서는 `["quoted","real"]`을 반환했습니다. 목록 안에 인용문을 둔 fence에서는 `["quoted"]`를 반환해 실제 마커까지 누락했습니다. [Spec](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:50) · [파서](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/md-fence.mjs:8) |
| S2 | Plan 완료 항목의 근거 | MAJOR | **na** | 1·2·3a의 변경은 `52e9704a`, `a60edc3d`, `caafd517`에서 확인했습니다. 3의 검증 기록도 커밋에 있습니다. `[x] [사람] spec 검토 승인 — chad`는 체크 문구만 있어 실제 승인 여부를 독립적으로 확인할 수 없었습니다. [Plan](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-plan.md:7) |
| S3 | 스코프 준수 | MAJOR | **pass** | 제품·테스트 변경은 spec의 `In` 목록에 대응합니다. 생성 HTML diff는 `<code>src/md-fence.mjs</code>` 인벤토리 행을 추가하며, 나머지 추가 파일은 이 task의 문서와 리뷰 메타데이터입니다. [Spec 범위](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:13) · [생성 HTML](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/harness-overview.html:2078) |
| S4 | 리뷰와 마커 기록 | MAJOR | **pass** | 메타데이터에 기록된 리뷰 3건 모두 artifact `## Reviews`의 `kind=codex` 마커와 일치합니다. `08:43:48.379Z`와 `08:55:58.091Z`는 `scope=worktree`, `09:39:57.978Z`는 `scope=diff`이며 세 건 모두 `tip`도 일치합니다. [리뷰 메타데이터](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-meta.json:11) · [Artifact Reviews](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:68) |
| S5 | 검증 명령과 실제 출력 인용 | BLOCKER | **fail** | `docs:check`는 명령과 실제 출력 문구를 기록했습니다. 최종 `npm test`의 `ℹ tests 1491 · pass 1490 · fail 0 · skipped 1`은 재편집한 요약입니다. 테스트 러너는 `ℹ tests`, `ℹ pass`, `ℹ fail`을 각각 별도 줄에 출력하며, 최종 기록에 해당 출력 발췌가 없습니다. [Artifact 최종 검증](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:51) |

**최종 판정 — PR 준비 보류.** 실패 항목은 **S1** fence 안의 인용 마커를 리뷰 기록으로 집계하는 파서 동작과 **S5** 최종 `npm test`의 실제 출력 인용 누락입니다.
```

<!-- harness:review kind=codex-shipcheck scope=diff tip=1c03fbcef0e5a3107a1ec9f9a2aa3fd6762dd5c2 at=2026-12-11T09:47:19.442Z -->

판별·조치 (2026-12-11, shipcheck):
- **S1 BLOCKER — 진짜 결함, ship에서는 보고만(문서만 고친다는 ship 계약).** `node -e` 재현: 같은 입력이 LF `["real"]`, CRLF
  `["quoted","real"]`(여는 정규식이 `\r`을 못 넘김), 목록 안 인용 fence `- > ```` `["quoted"]`(실제 마커 숨김).
  저장소 artifact 중 CRLF는 0개(`git ls-files --eol`)지만 Windows `autocrlf` 작업 트리를 읽는 done 가드는 닿는다.
  → 사용자 지시("S1 고치고 shipcheck 다시")로 고침: `fencedLines`가 줄 끝 CR을 떼고 보고, 여는 줄 접두는 목록·인용이 섞여 겹쳐도 된다.
  테스트: 6개 edge(list·ordered·quote·inline·listQuote·quoteList)를 LF·CRLF 둘 다 단언. 변이 확인: CR 제거를 빼면, 접두를 단일
  목록으로 되돌리면 각각 done-guard 테스트 실패(exit 1), 복원 후 통과. 소급 재측정(`parseReviewMarkers` vs 원시 마커):
  ```
  {"all":272,"kept":268}
  sim-sc6-retired-phrases raw=3 kept=2
  ledger-only-pr-check raw=2 kept=1
  brief-diagram-svg-embed raw=3 kept=2
  adopt-reviews-closed raw=2 kept=1
  ```
- **S2 na — 문서 보강.** 사람 승인 단계의 근거: 2026-12-11 세션에서 사용자가 AskUserQuestion "spec 승인" 질문에 "승인"으로 답했다.
- **S5 BLOCKER — 맞음, 고침.** 최종 `npm test` 기록을 재편집 요약에서 러너 출력 원문 줄(`grep -E "^ℹ "`)로 바꿨다.

### 2026-12-11T09:54:42.452Z — codex-shipcheck (harness-team review)

- engine: codex · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 839c6704f1aa26909e55e70414a2a3d3516bdcd8 · exit 0 · 3599 B

```text
`refs/remotes/origin/main` 대비 17개 파일을 읽기 전용으로 검토했습니다. `git status`는 깨끗했고 `git diff --check`와 `pr-check`는 종료 코드 `0`이었습니다. 파서 테스트 4건, ship 테스트 7건, 문서 생성 상태 검사가 통과했습니다. 전체 `npm test`는 기존 로그로 대조했으며, 파일 변경은 없습니다.

| ID | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | Spec 요구사항과 구현 일치 | BLOCKER | **fail** | diff의 `raw.replace(/\r$/, '')`와 반복 접두 패턴으로 직전 CRLF·목록/인용 중첩 재현은 모두 `["real"]`을 반환했습니다. 다만 spec은 “artifact 마커는 fence 밖의 것만 센다”고 명시합니다. `CLOSE_RE`의 `[ \t]*`는 최상위 fence 본문에서 공백 네 칸 뒤 백틱 세 개를 닫는 줄로 오인합니다. 이 입력에서 파서는 `["quoted"]`를 반환해 인용 마커를 세고 실제 마커를 누락했습니다. [Spec](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:50) · [파서 diff](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/md-fence.mjs:10) · [CommonMark fence 규칙](https://spec.commonmark.org/0.31.2/#fenced-code-blocks) |
| S2 | Plan 체크 항목의 변경·커밋 근거 | MAJOR | **na** | 1·2의 `권장: 코드 리뷰 기록 없음`과 `리뷰 확인`은 `52e9704a`, 3의 `최종 검증`은 `839c6704`, 3a의 `stripFenced(artifact)`와 CRLF 테스트는 `a60edc3d`·`adcb3718`에서 확인했습니다. 사람 승인 단계에는 `AskUserQuestion 응답 "승인"`이 추가됐으나, 원 세션 응답은 독립적으로 확인할 수 없었습니다. [Plan](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-plan.md:7) |
| S3 | 변경 범위 준수 | MAJOR | **pass** | 제품·테스트 변경은 spec의 `In` 목록에 대응합니다. 생성 HTML에는 `<code>src/md-fence.mjs</code>` 인벤토리 행이 추가됐고, 나머지는 해당 task의 문서와 리뷰 메타데이터입니다. [Spec 범위](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:13) · [생성 HTML](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/harness-overview.html:2079) |
| S4 | 리뷰 결과와 마커 기록 | MAJOR | **pass** | `meta.reviews` 4건 모두 artifact `## Reviews`의 `harness:review` 마커와 `kind`, `scope`, `tip`, `at`이 일치합니다. 직전 리뷰의 `kind=codex-shipcheck scope=diff` 마커도 확인했습니다. [메타데이터](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-meta.json:11) · [Artifact 마커](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:200) |
| S5 | 검증 명령과 실제 출력 인용 | BLOCKER | **pass** | artifact의 `npm test > /tmp/full8.log 2>&1` 아래 `ℹ tests 1491`, `ℹ pass 1490`, `ℹ fail 0`, `ℹ skipped 1`을 포함한 8줄이 원본 로그와 줄 단위로 일치합니다. 문서 검사도 `harness overview 생성 상태가 최신입니다.`를 출력했습니다. [Artifact 최종 검증](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:73) |

**최종 판정 · PR 준비 보류.** 실패 항목은 **S1** 한 건입니다. 최상위 fence 본문의 4칸 들여쓰기를 닫는 fence로 오인해 리뷰 마커 판정이 뒤바뀝니다.
```

<!-- harness:review kind=codex-shipcheck scope=diff tip=839c6704f1aa26909e55e70414a2a3d3516bdcd8 at=2026-12-11T09:54:42.452Z -->

판별·조치 (2026-12-11, shipcheck 2차):
- **S1 BLOCKER — 진짜 결함, 고침.** 재현: 최상위 fence 본문의 4칸 들여쓴 닫는 줄을 fence 끝으로 오인해 `["quoted"]`.
  닫는 줄 들여쓰기를 여는 열 + 3 이하로 제한했다. 더해, 닫는 줄을 잊은 인용·목록 fence는 컨테이너가 끝나면 닫힌 것으로 본다.
- 변이 확인: 들여쓰기 제한·인용 종료·목록 종료 규칙을 각각 빼면 `indentedBody`·`quoteEnds`·`listEnds` 단언이 실패(exit 1), 복원 후 통과.
- 소급 재측정: 원시 마커 273 중 269 인정. 빠지는 4개는 이전과 같은 4개 artifact이고 잃는 kind 없음.
- S2 na — 사람 승인은 세션 응답이라 저장소만으로 독립 확인할 수 없다(그대로 둔다). S3·S4·S5 pass.

### 2026-12-11T10:29:45.733Z — claude-shipcheck (harness-team review)

- engine: claude · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 065209bda3ea834022e5d9314e0d0d13ff80786d · exit 0 · 3474 B

`````text
`refs/remotes/origin/main`(0df686c2)...HEAD(065209bd)의 17개 파일을 읽기 전용으로 검토했습니다. 파서 테스트 4건과 ship 테스트 7건, `docs:check`, `pr-check`(exit 0), `git diff --check`가 통과했습니다. 전체 `npm test`는 재실행하지 않고 `/tmp/full9.log`와 대조했습니다.

| ID | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | spec 요구사항 ↔ 구현 | BLOCKER | **fail** | 직전 S1 입력은 고쳐졌으나(`["real"]`), spec:52 "artifact 마커는 fence 밖의 것만 센다"를 어기는 입력이 남아 있습니다(아래 상세). |
| S2 | plan `- [x]` ↔ 변경·커밋 | MAJOR | **na** | 1·2는 `52e9704a`, 3a는 `a60edc3d`·`caafd517`·`adcb3718`·`bac00b88`, 3은 artifact:88-101에서 확인했습니다. plan:7의 사람 승인은 "AskUserQuestion 응답 "승인"" 진술뿐이라 대응 변경·커밋이 없습니다. |
| S3 | 스코프 밖 변경 없음 | MAJOR | **pass** | 제품·테스트·문서 변경이 모두 spec:14-15의 In 목록에 있고, 나머지는 이 task의 문서와 메타데이터입니다. |
| S4 | 리뷰 기록·마커 | MAJOR | **pass** | `meta.reviews` 5건(codex 3, codex-shipcheck 2)이 artifact의 fence 밖 마커와 kind·scope·tip·at까지 일치합니다. |
| S5 | 검증 결과가 실제 출력 인용 | BLOCKER | **pass** | artifact:90-97의 8줄(`ℹ tests 1491`, `ℹ pass 1490`, `ℹ fail 0` 등)이 `/tmp/full9.log`와 일치합니다. 참고로 artifact:20-29·44-46의 중간 기록은 아직 재편집 요약입니다. |

**직전 S1 조치 확인**
- 최상위 fence의 4칸·탭 들여쓴 닫는 줄은 LF·CRLF 모두 `["real"]`입니다.
- artifact:257의 변이 주장 3건도 인메모리로 재현했습니다.

**S1에 남은 결함** (모두 머리 주석의 '범위 밖' 목록에 없음)
1. **인용 아닌 fence 본문의 `> ```` 줄을 닫는 줄로 봅니다** (`src/md-fence.mjs:31`).
   - 여는 fence가 인용 안인지와 무관하게 `>`를 모두 떼기 때문입니다.
   - 본문에 `> ```` 다음 인용 마커가 오면 `["quoted"]`를 반환해 인용 마커를 세고 실제 마커를 숨깁니다. `> ```` 한 줄만 있어도 실제 마커가 사라져(`[]`) `review: required`가 잘못 막힙니다.
   - **main 대비 회귀입니다.** 같은 입력에서 `insertBeforeHeading`이 main은 `## Learnings` 앞에, HEAD는 파일 끝에 블록을 넣습니다.
   - 인용 fence 안의 `> > ```` 줄도 같은 원인으로 `["quoted","real"]`을 반환합니다.
2. **1–3칸 들여 연 fence에서는 직전 S1이 재현됩니다** (`src/md-fence.mjs:37`).
   - 한도가 컨테이너가 아니라 여는 열 + 3이라, 1칸에 열고 4칸에 닫으면 `["quoted"]`입니다. 2칸/5칸, 3칸/6칸도 같습니다.

실제 노출은 낮습니다. CLI가 쓰는 블록은 `fenceFor`가 본문보다 긴 fence를 써서 영향이 없고, 손으로 쓴 fence만 해당합니다. 저장소 재측정은 273 중 269로 artifact 기록과 같습니다.

**최종 판정 — PR 준비 보류. fail: S1(BLOCKER) 1건.** 두 결함을 고치거나, 의도한 한계로 '범위 밖' 목록과 artifact 남은 리스크에 기록하면 S1이 해소됩니다. 다만 1번은 회귀이므로 고치기를 권합니다. 인용 안에서 연 fence일 때만 `>`를 떼는 한 줄 변경으로, 인메모리에서 `> > ```` 변형을 뺀 1번 입력이 해소됐고 함께 돌린 기존 edge 10개도 통과했습니다.
`````

<!-- harness:review kind=claude-shipcheck scope=diff tip=065209bda3ea834022e5d9314e0d0d13ff80786d at=2026-12-11T10:29:45.733Z -->

판별·조치 (2026-12-11, shipcheck 3차 — claude 엔진, codex는 서버 연결 실패로 두 번 exit 1이라 기록 없음):
- **S1 BLOCKER — 두 결함 모두 재현, 진짜 결함.** 본문의 인용 백틱 줄을 닫는 줄로 본 것은 main 대비 회귀였다.
- 조치(사용자 결정 "A 방식으로 단순화"): CommonMark 중첩을 흉내 내던 `src/md-fence.mjs`를 지우고 `review.mjs`를 main 원본으로
  되돌렸다(회귀 해소). `parseReviewMarkers`는 CLI가 쓰는 형태 — 열 0 단독 줄, 열 0에서 연 fence 밖 — 만 센다.
  들여 연 fence 안의 열 0 마커를 세는 것은 의도한 한계로 spec Ontology에 적었다.
- 변이 확인: 열 0 조건·백틱 info 규칙·닫는 줄 들여쓰기 제한·fence 추적·CRLF 줄 분리를 각각 빼면 done-guard 테스트가 실패(exit 1), 복원 후 통과.
- 소급 재측정: 단순화 전후 모두 270개로, 저장소 artifact 전체의 판정이 같다(파일별 kind 목록 대조).
- S2 na — 사람 승인은 세션 응답이라 저장소만으로 확인할 수 없다. S3·S4·S5 pass.

### 2026-12-11T10:38:04.914Z — codex-shipcheck (harness-team review)

- engine: codex · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 542fc6dd76ef691d77b1a6117f8087c631f7c7ca · exit 0 · 3014 B

```text
직전 S1의 인용 백틱 회귀는 해소됐습니다. LF·CRLF 모두 fence 안의 인용 마커를 건너뛰고 실제 마커만 집계했습니다. 리뷰 블록도 `## Learnings` 앞에 삽입됐습니다.

`refs/remotes/origin/main` 대비 15개 파일을 검토했습니다. `git status`는 깨끗했고 `git diff --check`와 `pr-check`는 종료 코드 0이었습니다. 파서 테스트 4건, ship 테스트 7건, 문서 생성 상태 검사가 통과했습니다. 전체 `npm test` 결과는 기존 로그와 대조했습니다. 파일 변경은 없습니다.

| ID | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | Spec 요구사항과 구현 일치 | BLOCKER | **fail** | Spec은 판정 창 안의 “artifact `harness:review` 마커”를 인정하고, `pr-check`는 `parseReviewMarkers(artifact ?? '')`로 전체 본문을 읽습니다. Ship 명령은 “artifact `## Reviews`의 … 마커”만 보면서 “같은 기준”이라고 명시합니다. 판정 창 안의 유효 마커가 `## 결과`에만 있고 메타 기록이 없으면 두 기준의 리뷰 권장 여부가 갈립니다. [Spec](docs/chad/ship-review-nudge/ship-review-nudge-spec.md#ontology) · [pr-check](src/commands/pr-check.mjs#L92) · [Ship 명령](commands/harness-ship.md#L49) |
| S2 | Plan 완료 항목의 변경·커밋 근거 | MAJOR | **na** | `권장: 코드 리뷰 기록 없음`, `리뷰 확인`, 마커 파서 변경과 `최종 검증` 기록은 diff에서 확인했습니다. `[사람] spec 검토 승인`의 `AskUserQuestion 응답 "승인"`은 원 세션 응답을 확인할 수 없었습니다. [Plan](docs/chad/ship-review-nudge/ship-review-nudge-plan.md#L6) |
| S3 | 변경 범위 준수 | MAJOR | **pass** | Spec의 `In`에 `pr-check.mjs`, `task.mjs`, ship·review 문서, 미러, 테스트, README·cycle 문서가 명시돼 있습니다. 나머지 diff는 이 task의 문서와 메타데이터입니다. [Spec 범위](docs/chad/ship-review-nudge/ship-review-nudge-spec.md#L13) |
| S4 | 리뷰 결과와 마커 기록 | MAJOR | **pass** | `## Reviews`의 마커 6건이 `meta.reviews`와 `kind`, `scope`, `tip`, `at`까지 일치합니다. 결과가 생성되지 않은 두 시도도 “서버 연결 실패로 두 번 exit 1”로 기록돼 있습니다. [Artifact](docs/chad/ship-review-nudge/ship-review-nudge-artifact.md#reviews) · [메타데이터](docs/chad/ship-review-nudge/ship-review-nudge-meta.json#L11) |
| S5 | 검증 명령과 실제 출력 인용 | BLOCKER | **pass** | `npm test > /tmp/full10.log 2>&1`의 `ℹ tests 1491`, `ℹ pass 1490`, `ℹ fail 0`을 포함한 8줄이 원본 로그와 일치했습니다. 문서 검사도 인용된 `harness overview 생성 상태가 최신입니다.`를 출력했습니다. [Artifact 최종 검증](docs/chad/ship-review-nudge/ship-review-nudge-artifact.md#L103) |

**최종 판정 · PR 준비 보류.** 실패는 **S1(BLOCKER)** 한 건입니다. Ship 명령과 `pr-check`가 리뷰 마커를 찾는 범위가 다릅니다.
```

<!-- harness:review kind=codex-shipcheck scope=diff tip=542fc6dd76ef691d77b1a6117f8087c631f7c7ca at=2026-12-11T10:38:04.914Z -->

판별·조치 (2026-12-11, shipcheck 4차 — codex):
- 직전 S1(인용 백틱 회귀) 해소를 확인받았다.
- **S1 BLOCKER — 맞음, 문서 고침.** ship 명령은 `## Reviews` 절의 마커만, pr-check·done 가드는 artifact 전체를 본다고 적혀 기준이
  달랐다. 코드가 기존 동작(절 무관 전체 스캔)이므로 ship 명령 문구를 "artifact(절 무관)"로 맞췄다.
- S2 na — 사람 승인은 세션 응답이라 저장소만으로 확인할 수 없다. S3·S4·S5 pass.

### 2026-12-11T10:41:14.456Z — codex-shipcheck (harness-team review)

- engine: codex · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 705865de3a0fdcf6a73a3fd20b00868e9171874f · exit 0 · 3721 B

```text
`refs/remotes/origin/main` 대비 `705865de`의 변경 파일 15개를 읽기 전용으로 검토했습니다. `git status`에서 작업 트리는 깨끗했고, 파일을 변경하지 않았습니다.

| ID | 항목 | 심각도 | 판정 | 근거 |
|---|---|---|---|---|
| S1 | Spec 요구사항과 diff 일치 | BLOCKER | **pass** | Ship의 `artifact(절 무관)의 harness:review 마커`가 `pr-check`의 `parseReviewMarkers(artifact ?? '')`와 일치합니다. `## 결과`에만 유효 마커가 있는 입력에서도 `pr-check`가 리뷰 권장을 생략하는 것을 확인했습니다. 리뷰 기록이 없을 때의 `notes.push('권장: 코드 리뷰 기록 없음 …')`과 ship의 `코드 리뷰: 미실행 (사용자 선택)`도 diff에 있습니다. 들여 연 fence 처리는 spec에 명시된 의도한 한계입니다. [Ship 명령](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/commands/harness-ship.md:49) · [pr-check](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/src/commands/pr-check.mjs:92) · [Spec](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:50) |
| S2 | Plan 완료 항목의 변경·커밋 근거 | MAJOR | **na** | 1·2의 `권장: 코드 리뷰 기록 없음`과 `리뷰 확인`은 `52e9704a`, 3의 `최종 검증`은 artifact, 3a의 `REVIEW_MARKER_LINE_RE`는 `62e05710`에서 확인했습니다. `[사람] spec 검토 승인`의 `AskUserQuestion 응답 "승인"`은 plan에 기록돼 있으며, 원 세션 응답은 독립적으로 확인할 수 없었습니다. [Plan](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-plan.md:7) · [Artifact](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:103) |
| S3 | 변경 범위 준수 | MAJOR | **pass** | 제품·테스트·공용 문서 변경 10개는 spec의 `In` 목록과 일치합니다. 나머지 5개는 이 task의 spec·plan·artifact·handoff·리뷰 메타데이터입니다. [Spec 범위](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-spec.md:13) |
| S4 | 리뷰 결과와 마커 기록 | MAJOR | **pass** | `## Reviews`의 리뷰 결과와 `<!-- harness:review … -->` 마커 7건을 `meta.reviews`와 대조해 `kind`, `scope`, `tip`, `at`이 모두 일치함을 확인했습니다. 결과가 생성되지 않은 두 시도는 `서버 연결 실패로 두 번 exit 1`로 기록돼 있습니다. [Reviews](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:127) · [메타데이터](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-meta.json:11) |
| S5 | 검증 명령과 실제 출력 인용 | BLOCKER | **pass** | `npm test > /tmp/full10.log 2>&1`에 붙인 `ℹ tests 1491`, `ℹ pass 1490`, `ℹ fail 0` 등 8줄이 원본 로그와 일치했습니다. 문서 검사도 `harness overview 생성 상태가 최신입니다.`를 출력했습니다. [Artifact 최종 검증](/Users/chadonpro/.paseo/worktrees/3ea7bcvs/relaxed-giraffe/docs/chad/ship-review-nudge/ship-review-nudge-artifact.md:103) |

`git diff --check`, `pr-check`, 문서 생성 상태 검사가 모두 종료 코드 `0`이었고, ship 테스트 7건과 마커·메타 파서 테스트 4건이 통과했습니다. 전체 `npm test`는 기존 로그와 대조했습니다.

**최종 판정 — 정합 검증 통과. `fail` 없음.** 직전 S1의 마커 검색 범위 불일치는 해소됐습니다. S2는 사람 승인 원본을 확인할 수 없어 `na`입니다.
```

<!-- harness:review kind=codex-shipcheck scope=diff tip=705865de3a0fdcf6a73a3fd20b00868e9171874f at=2026-12-11T10:41:14.456Z -->

판별·조치 (2026-12-11, shipcheck 5차 — codex): **통과, fail 없음.** S1·S3·S4·S5 pass. S2 na — 사람 승인은 세션 응답이라 저장소만으로
확인할 수 없다(조치 없음).

## Learnings

- 리뷰 발견을 오탐으로 닫기 전에 반례 입력 공간을 넓혀 본다 — JS 강제 변환 결함은 `{}`가 아니라 `toString`을 가린 객체에서 난다.
  재현 실패 ≠ 결함 없음(2026-12-11, 사용자가 반려된 발견을 다시 지목해 바로잡음).
