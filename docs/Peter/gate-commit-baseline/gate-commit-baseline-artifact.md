# gate-commit-baseline — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과

- 다이어그램: docs/Peter/gate-commit-baseline/gate-commit-baseline-diagram.html 생성 (2026-12-11)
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


## Learnings
