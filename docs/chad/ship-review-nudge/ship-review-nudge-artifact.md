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

### 남은 리스크
- 리뷰 "품질"·신선도(tip이 HEAD인지)는 보지 않는다 — 실행 사실만 본다(done 가드와 같은 한계).
- 손으로 쓴 artifact 마커도 기록으로 센다 — 안내 목적이라 `review: required`와 같은 관대한 기준을 택했다.
- 닫히지 않은 fence(손으로 깨뜨린 artifact)는 그 뒤 마커를 모두 숨긴다 — CLI는 `fenceFor`로 항상 닫으므로 손 편집에서만 생긴다.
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

## Learnings

- 리뷰 발견을 오탐으로 닫기 전에 반례 입력 공간을 넓혀 본다 — JS 강제 변환 결함은 `{}`가 아니라 `toString`을 가린 객체에서 난다.
  재현 실패 ≠ 결함 없음(2026-12-11, 사용자가 반려된 발견을 다시 지목해 바로잡음).
