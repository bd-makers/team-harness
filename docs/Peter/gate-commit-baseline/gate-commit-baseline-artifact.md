# gate-commit-baseline — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과

- 다이어그램: docs/Peter/gate-commit-baseline/gate-commit-baseline-diagram.html 생성 (2026-12-11)
- 다이어그램 갱신(ship, 2026-12-11, 사용자 선택 "그 문장만 고침"): 구현 중 결정에 맞춰 "기준선 파일이 없으면 빈 기준선으로 보아 오늘처럼 막습니다"를 "baseline 선언이 없는 명령과 똑같이 판정합니다"로 고쳤습니다. 그림 구조는 그대로입니다.
- spec 검토 승인(2026-12-11): Peter가 "APTS-1491 개발 진행하자"로 구현 착수를 지시해 plan 첫 단계 `[사람] spec 검토 승인`의 근거로 삼습니다. 같은 날 Jira APTS-1491을 "할 일"에서 "업무진행"으로 옮겼습니다.

- 구현(2026-12-11): `gates.json` 최상위 선택 키 `commandOptions`(명령 문자열 → `{ changed?, baseline? }`), 새 동사 `harness-team gate baseline`,
  node 프리셋 tsc 항목의 `changed`·`baseline` 기본값을 넣었습니다. 커밋 `2938090`(gate), `ec67f28`(presets), `e109de7`(문서)입니다.
- 바뀐 파일: `src/commands/gate.mjs`, `src/presets.mjs`, `src/cli-args.mjs`(`--help` 표 한 줄), `templates/presets/node.json`,
  `tests/gate-command.test.mjs`(신규 9개, 기존 22개 무수정), `tests/presets.test.mjs`(신규 1개), `CHANGELOG.md`, `docs/harness-cycle.md`.

### 구현 중 내린 결정 (묻지 않음)
- **기준선 파일이 없으면 안내 줄 없이 선언 없는 판정과 같게 합니다.** spec 설계 절은 "빈 기준선 + 기준선 파일 없음 안내"였지만, 제약
  "선언이 없거나 기준선 파일이 없으면 바이트 단위로 같다"와 어긋나서 제약을 따랐습니다. 안내 줄을 내면 막힌 에이전트가 기준선 기록을 떠올리게 되므로 D-5와도 맞습니다. spec 설계 절을 고쳤습니다.
  빈 기준선 파일(0줄)이 있으면 비교 모드라, 진단이 하나라도 생기면 막습니다(오류 0건 저장소의 래칫).
- **신호 종료·출력 잘림(`maxBuffer` 64 MiB 초과)은 귀속 불가로 막습니다.** 잘린 출력에 기준선 안의 줄만 남으면 통과로 오판할 수 있기 때문입니다.
- **차단할 때 신규 줄은 정규화 전 원래 줄(위치 포함)로 보여 줍니다.** 같은 진단이 기준선보다 많으면 출력 순서상 초과분을 보여 줍니다.
- **형태 검증을 넓혔습니다**: `baseline.file`이 저장소 밖 경로이거나 여러 명령이 같은 기준선 파일을 쓰면 설정 오류입니다. 모르는 하위 키는 무시합니다(혼합 버전 안전).
- **`normalize`는 줄 안의 모든 일치를 치환합니다**(`g` 플래그). `match`는 플래그 없이 씁니다.
- **`gate baseline`은 선언된 명령을 모두 성공적으로 돌린 뒤에만 씁니다.** 하나라도 127·신호·진단 0줄 실패면 아무 파일도 쓰지 않습니다.
- `src/cli-args.mjs`의 `gate` 도움말에 `baseline`을 넣고, 낡은 `.harness/config.json` 표기를 `.harness/gates.json`으로 고쳤습니다(spec In에 추가).
- CHANGELOG 항목은 그 파일의 기존 문체(한다체)를 따랐습니다.

## 검증 (2026-12-11, node 24.22.1 — `mise exec node@24.22.1 -- …`)

- 신규 테스트가 구현 전 코드에서 실패하는지 확인했습니다. `git show HEAD:src/commands/gate.mjs`로 되돌려 `node scripts/test-isolated.mjs --test tests/gate-command.test.mjs`를 돌리면
  `ℹ pass 23` / `ℹ fail 8`(신규 8개만 실패, 기존은 전부 통과)이었고, 구현을 되돌려 놓은 뒤에는 `ℹ pass 31` / `ℹ fail 0`이었습니다.
- `node scripts/test-isolated.mjs --test tests/presets.test.mjs tests/gate-command.test.mjs` → `ℹ tests 53` / `ℹ pass 53` / `ℹ fail 0`.
- `node bin/harness-team.mjs scenario check` → `scenario: pass (7 checked)`, exit 0.
- `npm test` → 단위·e2e `ℹ tests 1497` / `ℹ pass 1496` / `ℹ fail 0` / `ℹ skipped 1`, perf `ℹ tests 1` / `ℹ pass 1`, exit 0(약 53초).
- `node bin/harness-team.mjs doctor` → `All checks passed (plugin-dev mode).`, exit 0.
- `node bin/harness-team.mjs release --dry-run` → `ⓘ release (dry-run): 0.59.0 → 0.59.1 — 변경 없음`, exit 0. dry-run 기본값이 patch라 이렇게 나오며, 이 변경의 실제 릴리스 크기는 spec대로 minor입니다.

### e2e — bodoc4 출력을 흉내 낸 가짜 명령

준비: scratchpad에 git 저장소(`package.json` scripts.test, `tsconfig.json`, `yarn.lock`, `README.md`)를 만들고 PATH 앞에 가짜 `yarn`을 둡니다.
가짜 `yarn tsc …`는 yarn classic 머리말(`yarn run v1.22.22`, 실행 디렉터리 절대경로가 든 `$ …/node_modules/.bin/tsc` 줄)과 `tsc-out.txt`(진단 1,593줄,
284파일, 정규화하면 284종이 겹침, 이어짐 줄 531줄 — 모두 2,124줄)를 냅니다. `error TS`가 있으면 실패 꼬리말과 exit 2를, 없으면 `Done in 0.<pid>s.`를 냅니다.
`yarn run test`는 `ok`를 내고 exit 0입니다. CLI는 이 체크아웃의 `node bin/harness-team.mjs`를 썼고, 각 단계 사이에 커밋했습니다.
가짜 앱에 node_modules가 없어서 차단 메시지에 설치 흔적 단서(`ℹ️ 환경 원인일 수 있습니다`)가 붙는데, 이는 기존 동작입니다. 경로의 `<scratch>`는 scratchpad 경로를 줄인 것입니다.

```text
[단계 1] gate suggest --yes
$ harness-team gate suggest --yes
[stdout]
커밋 게이트 제안 (프리셋: node, 패키지 매니저: yarn) → .harness/gates.json
  commit: yarn tsc --noEmit
  commit: yarn run test
  commandOptions [yarn tsc --noEmit]: 바뀐 파일이 *.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json} yarn.lock package-lock.json pnpm-lock.yaml bun.lock bun.lockb 에 맞을 때만 실행 · 기준선 .harness/baselines/tsc.txt 이 있으면 그 밖의 진단 줄만 실패
✓ .harness/gates.json 갱신 — 팀과 공유하려면 커밋하세요.
[stderr 0줄]
[exit 0]

[단계 2] 기준선 없이, .tsx 수정 → 오늘과 같음(전체 출력 + 차단)
$ harness-team gate commit
[stdout]
[stderr 2132줄]
🔍 커밋 전 검증 실행 중... (2개)
yarn run v1.22.22
$ <scratch>/app/node_modules/.bin/tsc --noEmit
src/screens/s0.tsx(10,1): error TS2322: Type 'string' is not assignable to type 'number'.
   …(중략)…
info Visit https://yarnpkg.com/en/docs/cli/run for documentation about this command.
❌ 커밋 게이트 실패: yarn tsc --noEmit (exit 2)
   ℹ️ 환경 원인일 수 있습니다 — yarn.lock은 있는데 설치 흔적(node_modules)이 없습니다. 코드를 고치기 전에 `yarn install --frozen-lockfile`로 준비하세요.
   커밋을 중단합니다.
[exit 2]

[단계 3] gate baseline
$ harness-team gate baseline
[stdout]
.harness/baselines/tsc.txt: 1593줄 (이전 0줄, +1593 −0)
기준선 파일은 팀이 리뷰하는 추적 파일입니다 — 늘어난 줄은 MR diff에서 확인하고 커밋하세요.
[stderr 1줄]
🔍 yarn tsc --noEmit
[exit 0]

기준선: 1593줄, 정규화 뒤 중복 종류 284

[단계 4] .tsx 수정, 기존 오류만(전 줄 번호 밀림) → 통과
$ harness-team gate commit
[stdout]
{"systemMessage":"✅ 커밋 게이트 통과 — .harness/gates.json 선언 2개 실행(yarn tsc --noEmit, yarn run test) · 기준선 통과 1593줄 · 이 머신 환경 기준, 선언 밖 검사는 없음"}
[stderr 7줄]
🔍 커밋 전 검증 실행 중... (2개)
ℹ️ 기준선 안의 실패 1593줄 — yarn tsc --noEmit 는 통과로 판정합니다.
yarn run v1.22.22
$ echo ok
ok
Done in 0.96777s.
✅ 검증 통과. 커밋을 진행합니다.
[exit 0]

[단계 5] README만 수정 → tsc 건너뜀
$ harness-team gate commit
[stdout]
{"systemMessage":"✅ 커밋 게이트 통과 — .harness/gates.json 선언 1개 실행(yarn run test) · 건너뜀 1개(변경 없음) · 이 머신 환경 기준, 선언 밖 검사는 없음"}
[stderr 7줄]
🔍 커밋 전 검증 실행 중... (2개)
⏭️ 건너뜀 — changed glob에 맞는 변경 없음: yarn tsc --noEmit
yarn run v1.22.22
$ echo ok
ok
Done in 0.96829s.
✅ 검증 통과. 커밋을 진행합니다.
[exit 0]

[단계 6] .tsx 수정 + 새 오류 1줄 → 차단, 신규 줄만
$ harness-team gate commit
[stdout]
[stderr 5줄]
🔍 커밋 전 검증 실행 중... (2개)
❌ 커밋 게이트 실패: yarn tsc --noEmit (exit 2) — 기준선(.harness/baselines/tsc.txt)에 없는 진단 1줄:
   src/screens/new.tsx(3,9): error TS2304: Cannot find name 'foo'.
   ℹ️ 환경 원인일 수 있습니다 — yarn.lock은 있는데 설치 흔적(node_modules)이 없습니다. 코드를 고치기 전에 `yarn install --frozen-lockfile`로 준비하세요.
   커밋을 중단합니다.
[exit 2]

[단계 7] 새 오류 대신 기존과 같은 오류가 1번 더 → 차단
$ harness-team gate commit
[stdout]
[stderr 5줄]
🔍 커밋 전 검증 실행 중... (2개)
❌ 커밋 게이트 실패: yarn tsc --noEmit (exit 2) — 기준선(.harness/baselines/tsc.txt)에 없는 진단 1줄:
   src/screens/s0.tsx(999,1): error TS2322: Type 'string' is not assignable to type 'number'.
   ℹ️ 환경 원인일 수 있습니다 — yarn.lock은 있는데 설치 흔적(node_modules)이 없습니다. 코드를 고치기 전에 `yarn install --frozen-lockfile`로 준비하세요.
   커밋을 중단합니다.
[exit 2]

```

## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: `<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->`*

### 2026-12-11T02:24:59.653Z — claude (harness-team review)

- engine: claude · model: default · scope: diff · base: refs/remotes/origin/main · mergeBase: 0df686c24d64da5309006a9993b49346de013b76 · tip: 6006ade9532d2f33eb5fc6108e0d12ab5150bf8d · exit 0 · 3488 B

```text
I found no P1 (blocking) or P2 (should-fix) problems in this branch, compared against `origin/main`. Below are five P3 nits, none of which block merging. I read the code and checked brace-glob matching on Node 24, but I did not run `npm test`, because plan mode allows only read-only actions.

**What I checked**
- `src/commands/gate.mjs`: the new `commandOptions` reading (`changed` glob, `baseline`), the `gate commit` baseline comparison, and the new `gate baseline` verb.
- `src/presets.mjs`: `evaluate`, `buildProposal`, `applyProposal` and `describeProposal`.
- `templates/presets/node.json`, `src/cli-args.mjs`, CHANGELOG, harness-cycle, and the 10 new tests.
- How `init` and `migrate` use `applyProposal`.

**Correct as written**
- The comparison counts copies of each line, so one more copy of a known error is treated as new. An empty baseline file (`[]`) still turns comparison on.
- A failure with no matching lines, a signal, `ENOBUFS` or exit 127 still blocks the commit.
- Commands without options, or without a baseline file, run with streamed output exactly as before.
- When the change set can't be computed (no HEAD, or git unavailable), the command runs.
- `normalize` patterns use the `g` flag and `match` patterns don't, so `.test()` has no carried-over state.
- Baseline file paths are normalized; absolute paths and `..` are rejected, and two commands can't share a file.
- `commandOptions` is outside the fingerprint, so doctor's drift check doesn't change.
- `init` and `migrate` only write when `gates.json` doesn't exist, so existing installs keep their behavior, as the CHANGELOG says.
- `matchesGlob` expands braces (`*.{ts,tsx,json}`), which I confirmed on Node v24.22.1 (engines `>=24`).
- The tests cover cases S1–S7, the workspace (map) shape, and the suggest overwrite path.

**P3 (nits)**
1. `src/commands/gate.mjs:127-138` — A non-zero exit passes if every matching line is already in the baseline. A second failure that prints no matching line is then hidden, for example a plugin crash alongside known lint errors. This is low risk for the tsc preset, but for hand-written baselines on other tools it would help to document it next to the "pretty: true" limitation.
2. `src/commands/gate.mjs:262` — stdout and stderr are joined without a separator. If stdout doesn't end in a newline, its last line merges with stderr's first line and can miss `match` or produce a key that differs from the baseline. Joining with `'\n'` would avoid this.
3. `src/commands/gate.mjs:193-202` — `gate baseline` writes its files one after another. If a later write fails, the earlier files are already overwritten, so the "nothing is written" promise covers run failures but not write failures. A rare case.
4. `src/commands/gate.mjs:234-236` — The repo-boundary check on the baseline path is text-only. A symlinked directory inside the repo could send `gate baseline` writes outside it. Low impact, since a person runs this locally from a team-reviewed config.
5. `templates/presets/node.json:430-437` — New installs (`init --yes`, or `migrate` with no `gates.json`) now get the `changed` glob, so tsc is skipped when no listed file type changed. This only loosens the gate and the proposal text shows it, but the CHANGELOG's "consumer impact" note only describes existing installs.

**Verdict:** Approve. The design keeps its promise not to be stricter than before, and the edge cases and tests are handled carefully. The nits can be fixed now or later.
```

<!-- harness:review kind=claude scope=diff tip=6006ade9532d2f33eb5fc6108e0d12ab5150bf8d at=2026-12-11T02:24:59.653Z -->

**판별 (작성 세션, 2026-12-11)** — 엔진은 사용자가 claude로 지정했습니다(이 PC에 codex CLI가 없어 D2 codex 리뷰를 대신합니다. claude 엔진은 컨텍스트만 분리하고 vendor는 분리하지 않습니다).
P1·P2는 없고 P3 다섯 건을 코드와 재현으로 대조했습니다. 재현은 scratchpad의 가짜 명령으로 했습니다.

1. **사실, 다만 spec이 받아들인 동작입니다.** `process.stdout.write('E1: known\n'); process.stderr.write('Plugin crashed!\n'); exit 2`를
   기준선 `E1: known`과 돌리면 통과합니다(`기준선 통과 1줄`). spec 판정 표의 "≠0 · 진단 ≥1 · 신규 0 → 통과" 행 그대로이고, 진단 줄이 아닌 실패는
   기준선으로 귀속할 수 없다는 한계입니다. 결함이 아니라 문서 누락으로 봅니다. 조치 제안: CHANGELOG의 알려진 한계에 한 줄 추가합니다.
2. **진짜 결함입니다.** `runCaptured`가 `${stdout}${stderr}`로 이어 붙여, stdout이 개행 없이 끝나면 두 줄이 합쳐집니다. 재현:
   stdout `E1: known`(개행 없음) + stderr `E2: new` → 차단 출력이 `E1: knownE2: new` 한 줄로 나왔습니다. 합쳐진 줄은 기준선과 달라 막는 쪽(더 엄격)으로만 틀리고,
   잘못 통과시키지는 않습니다. 하지만 기준선 안의 줄을 신규로 오판해 커밋을 막을 수 있습니다. 조치 제안: `'\n'`으로 이어 붙이고 테스트를 하나 추가합니다.
3. **사실입니다(드묾).** `gateBaseline`이 기존 기준선 읽기와 쓰기를 파일마다 번갈아 해서, 두 번째 파일에서 읽기나 쓰기가 실패하면 첫 파일은 이미 바뀌어 있습니다.
   조치 제안: 모든 기존 파일을 먼저 읽은 뒤 쓰도록 순서를 바꿉니다. 쓰기 자체의 중간 실패는 디스크·권한 문제라 남깁니다.
4. **사실이지만 고치지 않길 권합니다.** `baseline.file` 경계 검사는 문자열만 봅니다. 저장소 안 심볼릭 링크 디렉터리를 거치면 `gate baseline`이 밖에 쓸 수 있습니다.
   팀이 리뷰한 `gates.json`을 사람이 로컬에서 실행하는 명령이고, `.harness/gates.json`·npm scripts와 같은 신뢰 수준이라 영향이 작습니다.
5. **사실입니다(문서).** 새 설치(`init --yes`, `gates.json`이 없는 `migrate`)는 제안에 `changed`가 실려 TS와 무관한 커밋에서 tsc를 건너뜁니다.
   완화일 뿐이고 제안 화면에도 보이지만, CHANGELOG의 소비자 영향 문단은 기존 설치만 말합니다. 조치 제안: 새 설치 한 문장을 추가합니다.

이 명령은 review-only라 여기서는 고치지 않았습니다. 2·3·1·5의 수정은 사용자 지시가 있을 때 진행합니다.

**조치 (2026-12-11, 사용자 지시 "4건 고쳐 줘")** — 4는 권장대로 고치지 않았습니다.
- 2: `runCaptured`가 stdout과 stderr를 `'\n'`으로 이어 붙입니다. 테스트 `commandOptions 리뷰 P3-2: 개행 없이 끝난 stdout의 마지막 줄과 stderr 첫 줄을 합치지 않는다`를 추가했습니다.
- 3: `gateBaseline`이 기존 기준선 파일을 모두 읽은 뒤에 씁니다. 읽기에 실패하면 `(아무것도 기록하지 않았습니다)`로 끝납니다. 테스트 `commandOptions 리뷰 P3-3: gate baseline은 기존 기준선을 하나라도 못 읽으면 어느 파일도 쓰지 않는다`를 추가했습니다.
- 1·5: CHANGELOG의 알려진 한계에 "진단 줄 없는 다른 실패는 가려진다(명령을 나누라)"를, 소비자 영향에 새로 제안받는 저장소(`init`·`migrate`)의 기본 동작을 적었습니다.
- 확인: 새 테스트 2개는 수정 전 `gate.mjs`에서 `ℹ pass 32` / `ℹ fail 2`(이 2개만 실패)였고, 수정 후 `ℹ pass 34` / `ℹ fail 0`입니다.
  `npm test` → `ℹ tests 1499` / `ℹ pass 1498` / `ℹ fail 0` / `ℹ skipped 1`, perf `ℹ pass 1`, exit 0. `doctor` → `All checks passed (plugin-dev mode).` exit 0.
  `release --dry-run` exit 0. `scenario check` → `scenario: pass (7 checked)`.

## Learnings
