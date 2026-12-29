# gate-commit-baseline — Spec

## 목적 / 요구사항
*문제(오늘 무엇이 안 되는가) → 영향받는 사용자·시스템 → 기대 결과 → 제약 순으로 쓴다.
답 없는 질문은 요구가 아니다 — `## 참고` 절에 `- (open) …`으로 남긴다.
다른 역할에 물어야 하면 `- (ask:<역할>) …` → `(asked:<역할> <날짜> <링크>)` → `(answered <링크>)`로 상태를 적고, 반영하면 지운다.*

**목표(한 문장)**: 원래 있던 오류가 많은 저장소에서, 커밋 게이트가 **이 변경이 만들지 않은 실패**로는 커밋을 막지 않고 **새로 생긴 실패**는 계속 막게 합니다.
이를 위해 언어에 중립적인 선언 두 가지(변경 파일 glob, 기록된 기준선)를 `.harness/gates.json`에 추가합니다.

- **문제**: `harness-team gate commit`은 `gates.json` `commit`의 명령을 돌리고 exit 0이 아니면 막습니다. 사내 RN 앱 bodoc4에는
  원래 있던 타입 오류가 1,593건 있어서 `yarn tsc --noEmit`이 늘 exit 2로 끝납니다. 그래서 TS 파일을 하나도 바꾸지 않은 커밋도 막힙니다.
  `selectByChange`는 workspace 디렉터리 키를 고를 때만 변경 파일을 보므로 단일 앱에서는 늘 전체 tsc가 돕니다(`src/commands/gate.mjs`).
  막힐 때마다 tsc 출력 3,044줄(463 KB)이 stderr로 그대로 나가 에이전트 컨텍스트를 채웁니다.
- **영향**: 원래 있던 오류가 있는 상태로 하네스 커밋 게이트를 켠 소비자 저장소(첫 사례는 bodoc4)와, 그 저장소에서 커밋하는 Claude Code 세션입니다.
  우회 수단이 `--no-verify`(PreToolUse 훅에는 해당하지 않음)나 `gates.json` 편집밖에 없어서, 게이트를 통째로 끄는 쪽으로 기웁니다.
- **기대 결과**
  1. 명령마다 "이 glob에 맞는 파일이 바뀌었을 때만 실행"을 선언할 수 있습니다. 선언하면 TS와 무관한 커밋에서는 tsc를 건너뜁니다.
  2. 명령마다 "이 기준선 파일에 없는 출력 줄이 있을 때만 실패"를 선언할 수 있습니다. 선언하면 기존 오류만 남은 커밋은 통과하고
     새 오류가 생긴 커밋은 막힙니다. 막을 때는 **기준선에 없는 줄만** 보여 줍니다.
  3. 기준선은 사람이 명시적인 명령(`harness-team gate baseline`)으로 기록하고 팀이 커밋합니다. 게이트는 기준선을 쓰지 않습니다.
  4. node 프리셋이 tsc 항목에 위 두 선언의 기본값을 제안합니다. 출력 줄을 고르고 정규화하는 규칙(tsc 출력 형식 지식)은 프리셋 데이터에만 둡니다.
- **제약**
  - D11: 언어 지식은 프리셋 데이터로만 둡니다. `gate.mjs`·`presets.mjs`에 `tsc`·`TS\d+` 같은 분기를 넣지 않습니다.
  - **오늘보다 엄격해지지 않습니다**: 선언이 없거나 기준선 파일이 없으면 동작이 오늘과 바이트 단위로 같습니다. 기준선은 실패를 통과로 바꿀 뿐이고,
    통과를 실패로 바꾸지 않습니다.
  - **혼합 버전 팀에서 안전해야 합니다**: 새 키를 이해하지 못하는 구버전 CLI는 오늘처럼 동작해야 하고, 차단 오류("설정 오류")가 나면 안 됩니다.
  - 훅은 추적 파일을 쓰지 않습니다(규칙표: post-commit 훅 규칙과 같은 정신). 게이트는 기준선을 읽기만 합니다.
  - 런타임 npm 의존성 0개를 유지하고, 훅 timeout(bodoc4 120초) 안에서 명령을 한 번만 실행합니다.
  - 새 필수 요건이 아닙니다. 모든 선언은 선택이며 기본값은 권장입니다(규칙표 "새 필수 요건은 메인테이너가 정한다", D11).

## 범위 (In / Out)
*`- **In**: …`에 이번 task가 바꾸는 것(파일·모듈·동작)을, `- **Out**: …`에 하지 않기로 한 것과 그 이유 한 줄을 쓴다 —
요청하지 않은 기능·관련 없는 리팩터링이 섞이지 않게 긋는 경계다.*

- **In**: `gates.json` 최상위 선택 키 `commandOptions`(명령 문자열 → `{ changed?, baseline? }`)의 해석, 변경 glob에 따른 건너뛰기,
  기준선 비교 판정, 차단 시 신규 줄만 출력, 통과 systemMessage에 건너뜀·기준선 요약 — `src/commands/gate.mjs`.
- **In**: 새 동사 `harness-team gate baseline` — 기준선이 선언된 명령을 실행해 정규화한 줄을 기준선 파일에 기록합니다. usage 문자열도 고칩니다 — `src/commands/gate.mjs`, `--help` 표 `src/cli-args.mjs`.
- **In**: 프리셋 항목의 `changed`·`baseline` 필드를 제안(`buildProposal`, **단일 모양만**)으로 옮기고, `applyProposal`·`describeProposal`이
  `commandOptions`를 쓰고 보여 줍니다. `gate suggest`의 덮어쓰기 경고에 기존 `commandOptions`도 표시합니다 — `src/presets.mjs`, `src/commands/gate.mjs`.
- **In**: node 프리셋 tsc 항목에 `changed`·`baseline` 기본값을 추가합니다 — `templates/presets/node.json`.
- **In**: 테스트 — `tests/gate-command.test.mjs`, `tests/presets.test.mjs`. 문서 — `CHANGELOG.md`, `docs/harness-cycle.md` S5 행의 한 구절.
- **In** (PR #210 리뷰 반영, 2026-12-14): 진단 줄의 키를 만들 때 `normalize` 앞에서 저장소 루트 절대경로(`targetDir`과 그 realpath)를 `<root>`로 바꿉니다(D-10).
  어떤 `commit` 명령과도 맞지 않는 `commandOptions` 키에 경고 한 줄을 냅니다(막지 않음) — `src/commands/gate.mjs`, `tests/gate-command.test.mjs`.
  문서 — `docs/decisions.md` D11 정정 한 줄, `CHANGELOG.md`(경로 치환·키 경고·알려진 한계 "TS를 바꾼 커밋은 저장소 전체 tsc를 그대로 돌린다").
- **In** (PR #210 재리뷰 반영, 2026-12-15): `<root>` 치환을 경로 경계에서만 합니다(D-10 재리뷰 정정, S10). 키 불일치 경고 출력을 한 곳으로 모으고
  `commitCommands`를 `allCommitCommands`로 바꿉니다(동작 변화 없음) — `src/commands/gate.mjs`, `tests/gate-command.test.mjs`, `CHANGELOG.md` 한 구절.
  `docs/decisions.md` D11 정정을 "소유하지 않는 것" 항목 안의 괄호에서 D11 끝의 정정 절로 옮깁니다(문구·의미 그대로).
- **Out**: bodoc4에 적용하는 MR(migrate로 옛 훅 교체 → `gate suggest` 또는 손 편집 → `gate baseline` → 커밋) — 다른 저장소의 별도 작업입니다.
- **Out**: `/verify` 스킬의 기준선 정렬 — 오늘도 bodoc4에서 `/verify`는 tsc ❌이므로 이 task로 나빠지지 않습니다. 템플릿을 바꾸면 stock sha 등록과 migrate refresh가 따라오므로 후속 task로 둡니다.
- **Out**: workspace 객체 모양과 turbo·nx 위임에 대한 **자동 제안** — 손으로 쓴 `commandOptions`는 명령 문자열이 같으면 그대로 동작합니다.
  workspace별 기준선 파일 이름 규칙은 수요가 생기면 정합니다.
- **Out**: doctor의 고아 키(어떤 `commit` 명령과도 맞지 않는 `commandOptions` 키) 경고 — 키가 어긋나면 오늘처럼 판정하므로(fail-closed) 급하지 않습니다.
  대신 `gate commit`·`gate baseline`이 실행할 때 경고 한 줄을 냅니다(PR #210 리뷰 반영, 막지 않음).
- **Out**: 기준선 증가의 비교·알림·차단 — D-6에 따라 MR 리뷰에 맡깁니다.
- **Out**: python 프리셋(ruff·pytest)의 기준선 기본값 — 출력 형식 실측이 없습니다. 메커니즘은 언어 중립이라 손으로 선언할 수는 있습니다.
- **Out**: 원래 있던 오류 1,593건 정리(frank의 1순위) — 소비자 저장소의 작업입니다. 기준선 축소 알림이 그 진행을 돕습니다.

## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(`/harness-interview`).
충돌·모순은 `(unresolved)`, 누락은 `(open)`(다른 역할에 물을 것이면 `(ask:<역할>)`)으로 적고, `→ 결정: …`으로 해결한 뒤 재대조해 `- 검토 완료: <날짜>`로 닫는다.
원천이 없으면 `- 없음 — <사유>` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천
- 팀 채팅(요청 세션 경유 요약): Peter의 제안 ① 커밋할 파일에 TS가 없으면 건너뛰기 ② 바꾼 파일의 오류만 보기 ③ 브랜치 변경분만 검사.
  메인테이너 Chad: "하네스에 적용해서 같이 올려 달라". frank: "바뀐 파일만 보면 참조하는 쪽 오류를 놓친다. 1순위는 오류 0건 또는 건너뛰기,
  다음은 커밋 전후 오류를 비교하는 스크립트".
- `docs/decisions.md` D11(범위 헌장·신규 기능 판정 질문·2차 장치 규칙·"언어 지식은 프리셋 데이터로만"), D12(heliosent 사례: 새 worktree에 `node_modules` 없음).
- `MAINTAINING.md` 반복 실수 규칙표, 릴리스 크기 판단.
- bodoc4 실측(2026-12-11, 이 PC, 읽기 전용): 아래 `### 실측`.

### 실측
- `.harness/gates.json` commit = `["yarn tsc --noEmit", "yarn run test"]`, fingerprint preset `node`, pm `yarn`. `.claude/settings.json`에서 `pre-commit-check.sh` 훅의 timeout이 120초임을 확인했습니다.
  `.claude/hooks/pre-commit-check.sh`는 `yarn type-check`가 직접 적힌 옛 훅입니다(요청 세션 조사).
- yarn 1.22.22(classic). `yarn tsc --version`의 출력은 `yarn run v1.22.22` / `$ /Users/…/bodoc4/node_modules/.bin/tsc --version` /
  `Version 5.9.2` / `Done in 0.48s.`입니다. **머리말에 머신별 절대경로와 실행마다 달라지는 시간이 들어갑니다.** 출력 전체를 기준선으로 삼을 수 없습니다.
- `./node_modules/.bin/tsc --noEmit --pretty false`(node 24.22.1, mise): **8초, exit 2, 3,044줄(463,033 B)**. 그중 `^.+\(\d+,\d+\): error TS\d+:` 줄이
  **1,593줄**(채팅의 1,593건과 일치), `^error TS\d+:`(위치 없음) 0줄, 나머지는 들여쓴 이어짐 줄입니다. 오류가 있는 파일은 284개입니다.
  `(줄,열)`을 지우면 같은 줄이 **227종** 겹칩니다. 그러므로 비교는 집합이 아니라 **개수까지 세는 다중집합**이어야 합니다.
  명령: `S=$(date +%s); tsc --noEmit --pretty false > out.txt; echo $? $(( $(date +%s)-S ))`, `grep -cE '^.+\([0-9]+,[0-9]+\): error TS[0-9]+:' out.txt`,
  `sed -E 's/\([0-9]+,[0-9]+\)//' out.txt | grep -E '^.+: error TS' | sort | uniq -d | wc -l`.
- tsconfig.json에 `pretty`·`incremental` 설정이 없습니다. 게이트가 출력을 파이프로 받으면 tsc는 non-pretty 형식으로 냅니다.

### D11 신규 기능 판정 질문
- **① 사이클의 어느 단계인가** → S5 커밋(검증 프리셋 실행, `docs/harness-cycle.md` 표). 비범위가 아닙니다.
- **② 언어·도구별 지식이 필요한가** → 필요합니다. "어느 파일이 tsc 결과를 바꿀 수 있는가"(확장자·lockfile 이름)와 "tsc 출력에서 어느 줄이 진단이고
  어떻게 정규화하는가"(`file(line,col): error TSnnnn:`)가 그 지식입니다. → 둘 다 **프리셋 데이터**(`templates/presets/node.json` tsc 항목)에 두고,
  확정 시 `gates.json`에 복사합니다. 코드는 glob 매칭·정규식 필터·치환·다중집합 차이만 압니다.
- **③ 다른 하네스 장치의 결함·부작용 때문인가** → 그렇습니다. 커밋 게이트(하네스 장치)가 "원래 있던 실패"와 "이 변경의 실패"를 가르지 못하는 것이
  원인입니다. → 아래 2차 장치 규칙 검토를 먼저 거칩니다.

### 2차 장치 규칙 — 빼거나 줄이는 안 검토
- **R-1 게이트에서 tsc를 뺀다**(후보 A의 "소비자가 직접 뺀다", 하네스 변경 0) — 기각합니다. 타입 검사가 0이 되어, 오류 0건에 도달하기 전까지
  (1,593건·284파일, 수주 단위) 새 오류가 무방비로 쌓입니다. frank의 1순위 "건너뛰기"는 TS를 바꾸지 않은 커밋에 한한 말로 읽었고, 그것은 후보 D가 답합니다.
- **R-2 프리셋 tsc 항목을 `confirm: true`로 줄인다**(후보 A) — 기각합니다. `confirm`은 무인(`--yes`) 제안에서만 보류하는 표지라서
  **이미 확정된 bodoc4 `gates.json`에는 효과가 없습니다**(`evaluate`의 `unattended && item.confirm`). 사람이 확인하는 새 소비자에게도 똑같이 들어갑니다.
  문제를 풀지 못합니다.
- **R-3 게이트 대신 소비자 스크립트**(후보 E: `commit`에 `node scripts/tsc-baseline.mjs`, 하네스 변경 0) — **기각합니다.**
  오늘 바로 할 수 있는 가장 작은 안입니다. 다만 같은 문제를 가진 소비자마다 tsc 출력 형식 지식을 각자 복제·유지해야 하고, 게이트의 출력 범람(3,044줄)은
  남습니다. 메인테이너 Chad도 "하네스에 적용"을 요청했습니다.
- **R-4 바뀐 파일의 오류만 본다**(제안 ②·③) — 기각합니다. frank 지적대로 바꾼 파일을 **참조하는 다른 파일**의 새 오류를 놓칩니다.
  출력 줄의 경로를 변경 파일과 대조하려면 출력 형식 해석(언어 지식)이 코드에 들어갑니다. ③(브랜치 단위)은 기준 브랜치 판정까지 추가됩니다.
- **R-5 오류를 0건으로 만든다**(frank 1순위) — 하네스 범위 밖이므로 병행을 권장합니다. 이 안의 기준선 축소 알림이 그 진행을 되돌릴 수 없게(래칫) 합니다.

### 발견
- D-1 방향 → 결정(Peter, 2026-12-11): **B + D**로 진행합니다. 근거는 `## 설계 / 접근`의 비교표입니다. A·C·E와 ②·③은 위 R-1–R-4와 비교표의 사유로 기각합니다.
- D-2 구버전 CLI 호환 → 결정: 기존 `commit` 문자열 배열을 객체 원소로 바꾸지 않고 **최상위 형제 키** `commandOptions`에 둡니다. 구버전 CLI는
  `gates.commit`만 읽고(`gateCommit`), doctor는 `fingerprint`만 읽으므로(`checkGateFingerprint`) 모르는 키는 무시합니다. 그 결과 오늘처럼 전체 tsc로 막고,
  "설정 오류"는 나지 않습니다. 원소를 객체로 바꾸면 구버전 `isCommandList`가 거부해, 플러그인을 갱신하지 않은 팀원 **전원의 모든 커밋**이 막힙니다.
- D-3 원시 출력 비교의 불안정성(실측: yarn 머리말의 절대경로·시간, 줄 이동) → 결정: 기준선은 `match`(정규식 목록) **에 맞는 줄만** 비교합니다.
  `normalize`(`[정규식, 치환]` 목록)를 적용한 뒤 다중집합으로 셉니다. tsc의 `match`·`normalize`는 프리셋 데이터입니다.
- D-4 `match`에 맞는 줄이 하나도 없는데 exit≠0(크래시·설정 오류·`pretty: true` 형식) → 결정: **차단**(귀속 불가, 오늘과 같음).
  `--pretty false`를 run에 덧붙이지 않습니다. 기존 `gates.json` 명령 문자열과 `commandOptions` 키가 어긋나지 않게 하려는 것입니다.
  `pretty: true` 저장소는 오늘처럼 막히며, 알려진 한계로 둡니다.
- D-5 에이전트가 막힌 뒤 스스로 기준선을 다시 기록해 우회할 위험 → 결정: 차단 메시지에 `gate baseline`을 안내하지 않습니다(CHANGELOG에만 둡니다).
- D-6 기준선 증가 정책 → 결정: **MR 리뷰에 맡깁니다.** `gate baseline`이 기록할 때 `+N −M줄` 증감을 출력하고, 기준선 파일은 추적 파일이라 MR diff에 증가가 드러납니다.
  `gate commit`은 기준선 증가를 비교·알림·차단하지 않습니다. 차단은 D11 "강제는 PR의 task 문서뿐"과 충돌하고, 알림은 HEAD 대비 비교 코드를 더하는데 diff가 이미 같은 정보를 줍니다.
- D-7 프리셋 기본값 → 결정: node 프리셋 tsc 항목의 `changed`·`baseline`을 **모든 새 제안에 기본으로 싣습니다.** 기준선 파일이 없으면 판정이 오늘과 같고
  `changed`는 완화뿐이라, 기본값으로 실어도 누구의 커밋도 새로 막히지 않습니다(규칙표 "기본값은 권장이다"와 맞습니다).
- D-8 다이어그램 → 결정: 옵트인합니다(2026-12-11, 사용자 답 "넣음"). plan에 단계가 있습니다.
- D-9 bodoc4 `yarn run test`(jest) → 결정: 이 task의 범위가 아닙니다. jest 출력은 줄 단위로 안정적이지 않아 기준선 기본값을 두지 않습니다.
  jest에 원래 있던 실패가 있는지는 bodoc4 적용 MR에서 먼저 확인합니다.
- 검토 완료: 2026-12-11
- D-10 (PR #210 리뷰, hsleedevelop, 2026-12-14) tsc는 진단 메시지 본문에 모듈 절대경로를 넣습니다(`typeof import("/abs/src/bar")`, tsc 5.9.3 재현·이 Mac의 tsc 6.0.3에서도 같음).
  `normalize`는 `(줄,열)`만 지우므로, 기준선을 기록한 체크아웃과 경로가 다른 곳(다른 팀원의 머신, D5 worktree)에서는 이 줄이 모두 신규로 판정돼 막힙니다.
  → 결정: 리뷰어 권장 1안. `runCaptured`가 `normalize` 앞에서 `targetDir`과 그 realpath를(긴 것부터) `<root>`로 바꿉니다. 저장소 위치는 언어 지식이 아니므로 코드에 둡니다(D11 정정).
  기각: 2안(프리셋 `normalize`에 `import("…")` → `import(…)`) — 서로 다른 모듈을 가리키는 같은 진단을 하나로 합쳐 봅니다.
  `gate baseline`(기록)과 `gate commit`(판정)은 같은 `runCaptured`를 거치므로 같은 치환을 받습니다. 차단 출력은 경로가 든 원래 줄을 그대로 보여 줍니다.
  재리뷰 정정(hsleedevelop, 2026-12-14): `replaceAll`은 경로 경계를 보지 않아, 루트가 `/x/proj`면 저장소 밖 `/x/proj2/...`도 `<root>2/...`로 바꿨습니다.
  → 결정: 루트 바로 뒤가 `/`·따옴표(`"` `'`)·줄 끝일 때만 바꿉니다(리뷰어 제안 그대로). 루트는 `RegExp.escape`로 이스케이프하고 긴 것부터의 순서는 유지합니다(S10).
  더 넣지 않은 경계: 백틱·`:`·공백·`)` 등은 실제 도구 출력 근거가 없어 넣지 않았습니다. 루트 **앞**의 경계(다른 경로의 끝부분이 루트와 같은 경우)도 보지 않습니다 — 리뷰 범위 밖이고 같은 근거가 없습니다.

## 설계 / 접근

### 후보 비교

| 후보 | 하네스 변경 | TS 아닌 커밋 | TS 바꾼 커밋 | 참조 쪽 새 오류 | 실행 횟수 | 유지 부담 | 판단 |
|---|---|---|---|---|---|---|---|
| A 줄이기(뺀다·confirm) | 0~1줄 | 통과 | 통과(검사 없음) | 놓침 | 0 | 없음 | 기각(R-1·R-2) |
| B 기록된 기준선 | gate·presets·preset | 막힘→**통과**(기존만 남으면) | 새 줄 있을 때만 막힘 | **잡음**(전체 실행) | 1 | 기준선 커밋·갱신 | **채택(주)** |
| C HEAD worktree 전후 비교 | gate + worktree 관리 | 통과 | 새 줄 있을 때만 막힘 | 잡음 | 2 + worktree 생성 | 없음 | 기각(아래) |
| D 명령별 변경 glob | gate·preset | **건너뜀** | 오늘과 같음(막힘) | — | 0 또는 1 | 없음 | **채택(보조)** |
| E 소비자 스크립트 | 0 | 소비자 몫 | 소비자 몫 | 소비자 몫 | 1 | 소비자마다 | 기각(R-3) |

- **C 기각 사유**: 시간은 걸림돌이 아닙니다(실측 8초 × 2 ≈ 16초 < 120초). 대신 HEAD를 띄운 임시 worktree에는 `node_modules`가 없고(D12 heliosent 사례),
  추적하지 않는 생성물(heliosent의 `next typegen`, RN codegen)도 없습니다. 그래서 "전" 실행의 환경이 "후"와 다릅니다. 의존성 링크를 만들려면 어느 경로를
  링크할지라는 설치 지식이 필요하고, 생성물은 그마저 알 수 없습니다. `git worktree add`는 훅 안에서 `.git/worktrees`를 바꾸므로 크래시 때 정리 문제가 생깁니다.
  기준선 유지가 실제로 부담이 된다는 신호가 나오면 다시 엽니다.
- **B+D를 함께 두는 이유**: D는 가장 흔한 경우(TS와 무관한 커밋)를 실행 0회로 끝내고, B는 TS를 바꾼 커밋을 "새 오류만" 기준으로 판정합니다.
  둘 다 데이터는 프리셋에 있고, 코드는 언어 중립입니다.

### `gates.json` 확장(선택 키, 형제 키라 구버전 호환)

```json
{
  "commit": ["yarn tsc --noEmit", "yarn run test"],
  "format": { "...": ["..."] },
  "fingerprint": { "...": "..." },
  "commandOptions": {
    "yarn tsc --noEmit": {
      "changed": ["*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,json}", "yarn.lock", "package-lock.json", "pnpm-lock.yaml", "bun.lock", "bun.lockb"],
      "baseline": {
        "file": ".harness/baselines/tsc.txt",
        "match": ["^.+\\(\\d+,\\d+\\): error TS\\d+: ", "^error TS\\d+: "],
        "normalize": [["\\(\\d+,\\d+\\)", ""]]
      }
    }
  }
}
```

- 키는 `commit` 명령 문자열과 **정확히 같아야** 적용됩니다. 어긋나면 그 명령에는 옵션이 없는 것으로 보고 오늘처럼 판정합니다(fail-closed).
  그런 키는 `gate commit`·`gate baseline`이 경고 한 줄로 알리고, 통과할 때는 systemMessage에도 싣습니다(막지 않음 — PR #210 리뷰 반영).
- 값의 형태가 틀리면(객체가 아님, `changed`가 비어 있지 않은 문자열 배열이 아님, `baseline.file`이 상대 경로 문자열이 아님, 정규식 컴파일 실패)
  **설정 오류로 차단**합니다. "있는데 틀린 설정은 미설정이 아니다"라는 기존 원칙과 같습니다.
- `changed` glob은 `gate format`과 같은 관례를 씁니다. `/`가 없으면 basename에, 있으면 저장소 상대 경로에 `matchesGlob`으로 맞춥니다
  (실측: `matchesGlob('src/a/b.tsx','*.{ts,tsx}')`는 false, basename은 true).

### `gate commit` 판정

1. **`changed`**: 기존 `changedFiles()`(HEAD 대비 스테이징·작업 트리·untracked)를 재사용합니다. 결과가 `null`(HEAD 없음·git 불가)이면 실행합니다.
   목록이 있고 어느 파일도 glob에 맞지 않으면 그 명령을 **건너뜁니다**. 객체(workspace) 모양에서는 `selectByChange`가 고른 뒤에 적용합니다.
2. **`baseline` 없음**: 오늘과 같습니다(출력은 stderr로 흘리고 exit로 판정).
3. **`baseline` 있음**: 기준선 파일이 없으면 2와 같습니다(제약 "바이트 단위로 같다"를 따르며, 안내 줄도 내지 않습니다 — 구현 중 결정, artifact 참조).
   파일이 있으면 출력을 파이프로 받습니다(`maxBuffer`를 명시적으로 넉넉하게 — 기본 1 MiB, 실측 463 KB). `match`에 맞는 줄을 고르고 `normalize`를 적용한 뒤
   기준선 파일과 다중집합 차이를 냅니다. 신호로 끝났거나 출력이 잘렸으면(`maxBuffer` 초과) 귀속 불가로 막습니다.

| exit | `match`에 맞는 줄 | 기준선에 없는 줄 | 판정 |
|---|---|---|---|
| 127 | — | — | 설정 오류 차단(오늘과 같음) |
| 0 | — | — | 통과. 기준선에만 있는 줄이 있으면 "N줄이 사라졌습니다" 안내 |
| ≠0 | 0 | — | **차단**(귀속 불가) — 원 출력 끝부분을 보여 줌 |
| ≠0 | ≥1 | ≥1 | **차단** — 기준선에 없는 줄만 최대 50줄과 총수 |
| ≠0 | ≥1 | 0 | **통과** — "기준선 안의 실패(M줄)" |

- 통과 systemMessage는 기존 한 줄에 `건너뜀 K개(변경 없음)`·`기준선 통과 M줄`·`기준선 축소 가능 N줄`을 덧붙입니다. stdout은 여전히 JSON 한 줄입니다.
- 기준선 비교는 실패를 통과로만 바꿉니다. 빈(또는 없는) 기준선에서 exit≠0이면 위 표의 3·4행으로 막히므로 오늘과 같습니다.

### `gate baseline`
- `commit`의 모든 명령(객체 모양이면 값 전체에서 중복 없이) 가운데 `baseline`이 선언된 것만 실행합니다. `changed`는 무시합니다.
- 127이거나 "exit≠0인데 `match`에 맞는 줄 0개"이면 **기록하지 않고** exit 1을 냅니다. 크래시를 빈 기준선으로 굳히지 않기 위해서입니다.
- 정규화한 줄을 정렬해(중복 유지) 파일에 씁니다(필요하면 디렉터리를 만듭니다). `tsc.txt: 1593줄 (이전 0줄, +1593 −0)`처럼 증감을 출력합니다.
- 훅이 아니라 사람이 부르는 명령입니다. 게이트(`gate commit`)는 기준선을 쓰지 않습니다.

### 프리셋 → 제안
- node 프리셋 tsc 항목에 `changed`·`baseline`을 둡니다(위 JSON의 값). `evaluate`는 항목을 채택할 때 그 필드를 채운 명령 문자열 키로
  `commandOptions`에 옮깁니다. **단일 모양에서만** 기록합니다(workspace·위임은 Out).
- 옵션은 fingerprint 신호에 넣지 않습니다. 그래서 기존 소비자에게 doctor 드리프트가 생기지 않습니다. 채택하려면 `gate suggest`를 실행하거나 손으로 고칩니다.
- `confirm`과 무관합니다(옵션은 완화뿐이라 무인 제안에도 싣습니다). `gate suggest`의 덮어쓰기 경고 줄에 기존 `commandOptions` 키 목록을 보여 줍니다.

### 영향 파일과 릴리스 크기
- 소스·데이터 3개(`src/commands/gate.mjs`·`src/presets.mjs`·`templates/presets/node.json`), 테스트 2개, 문서 2개(`CHANGELOG.md`·`docs/harness-cycle.md`)입니다.
  합계 7개로 §5-A의 5개 기준을 넘습니다. 2026-12-11 escalation 패킷을 보고했고, 사용자가 B+D로 진행하기로 정했습니다(D-1).
- ① 표면의 계약 추가(새 선택 키·새 동사·프리셋 기본값)이므로 **minor**입니다. 소비자 영향: 플러그인 갱신만으로는 동작이 바뀌지 않고,
  `gate suggest` 또는 손 편집 뒤 `gate baseline`과 커밋이 필요합니다.

## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **명령 옵션(`commandOptions`)**: `gates.json` 최상위의 선택 키입니다. `commit` 명령 문자열을 키로, 그 명령의 실행 조건(`changed`)과 판정 방식(`baseline`)을 값으로 둡니다.
  명령 목록 자체(`commit`)는 바꾸지 않습니다.
- **변경 glob(`changed`)**: 이 명령의 결과를 바꿀 수 있는 파일의 glob 목록입니다. HEAD 대비 바뀐 파일이 하나도 맞지 않으면 명령을 건너뜁니다. 어느 파일이 해당하는지는 프리셋 지식입니다.
- **진단 줄**: 명령 출력 가운데 `baseline.match`에 맞는 줄입니다. 나머지 줄(yarn 머리말, 이어짐 줄)은 판정에 쓰지 않습니다.
- **정규화**: 진단 줄에 `baseline.normalize` 치환을 차례로 적용하는 것입니다. 목적은 줄 이동처럼 의미 없는 변화를 지우는 것이며, tsc의 경우 `(줄,열)`입니다.
  그 앞에 저장소 루트 절대경로를 `<root>`로 바꾸는 단계가 언제나 먼저 옵니다(프리셋과 무관, D-10). 경로 하나 전체일 때만, 즉 루트 바로 뒤가 `/`·따옴표·줄 끝일 때만 바꿉니다.
- **기준선(baseline)**: 사람이 `gate baseline`으로 기록하고 팀이 커밋한, 정규화된 진단 줄의 다중집합 파일입니다. "받아들인 기존 실패"의 정본입니다.
- **신규 줄**: 현재 정규화 진단 줄의 다중집합에서 기준선을 뺀 나머지입니다. 하나라도 있으면 차단합니다.
- **귀속 불가 실패**: exit≠0인데 진단 줄이 0개인 실패입니다(크래시·설정 오류·형식 불일치). 기준선으로 판단할 수 없으므로 차단합니다.
- 게이트 근거: 목표(한 문장)·제약(D11, 오늘보다 엄격해지지 않음, 구버전 호환)·영향 파일 7개·판정 표가 위에 명시돼 있고, 형식 문제(D-3)와 호환 문제(D-2)는
  bodoc4 실측과 코드 정본으로 결정했습니다. 방향(D-1)·증가 정책(D-6)·프리셋 기본값(D-7)까지 결정해 열린 질문이 없습니다.

## Ambiguity 자가진단
*각 항목이 명확하면 체크. 3개 이상 미체크면 구현 진입 금지 — 인터뷰/브레인스토밍으로 복귀해
모호성을 제거한다. 게이트를 통과하면 그 근거를 위 Ontology 섹션에 한 줄로 남긴다.*

- [x] **Goal 명확도** (40%) — 목표가 한 문장으로 구체화되었는가?
- [x] **Constraint 명확도** (30%) — 기술/시간/범위 제약이 명시되었는가?
- [x] **Success 기준** (30%) — 완료를 어떻게 측정하는가?
- [x] **Context 명확도** (brownfield 한정) — 영향 받는 기존 코드/파일을 식별했는가?
- [x] **Ambiguity ≤ 0.2** — 위 항목 가중합 ≥ 0.8

<!-- 선택 선언. 아래 주석을 벗기면 done 가드가 검사한다.
     미선언 기본값: "tests": "optional" ("required"면 소스가 바뀔 때 테스트 파일 변경을 요구), "review": "optional",
     "verify": "optional" ("required"면 검증 프레이밍 kind 마커 — -adversarial 등 — 를 요구).
     R2(옵트인): "scenarios": [{ "id", "given", "when", "then", "test", "cmd" }] — 수용 기준을 Given/When/Then으로 쓰고
     증거(테스트 이름·명령)를 잇는다. `harness-team scenario check`가 cmd exit 0을, `review <engine> --framing scenario`가
     "증거가 Then을 검증하는가"를 판정한다. 선언하면 verify 증거는 -scenario kind만 센다. -->
## Done evidence
```json
{
  "version": 1,
  "review": "required",
  "tests": "required",
  "scenarios": [
    {"id": "S1", "given": "commandOptions[cmd].changed가 [\"*.ts\"]이고 HEAD 대비 README.md만 바뀐 저장소", "when": "gate commit", "then": "cmd를 실행하지 않고 exit 0이며 systemMessage에 건너뜀 1개가 있다. a.ts가 바뀌면 실행한다. HEAD가 없으면 실행한다", "test": "tests/gate-command.test.mjs › commandOptions S1: changed glob에 맞는 변경이 없으면 건너뛰고, 맞거나 HEAD가 없으면 실행한다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S2", "given": "기준선에 정규화된 진단 줄 2개(중복 포함)가 있고 명령이 줄 번호만 다른 같은 진단 2줄과 match 밖 머리말을 내며 exit 2", "when": "gate commit", "then": "통과(exit 0)하고 systemMessage에 기준선 통과가 적힌다", "test": "tests/gate-command.test.mjs › commandOptions S2: 기준선 안의 실패는 줄 이동·머리말과 무관하게 통과한다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S3", "given": "S2와 같되 기준선에 없는 진단 1줄이 더 나오거나 같은 진단이 기준선 개수보다 1번 더 나온다", "when": "gate commit", "then": "exit 2로 막고 stderr에는 신규 줄만 있고 기준선 줄은 없다", "test": "tests/gate-command.test.mjs › commandOptions S3: 기준선에 없는 줄(개수 초과 포함)만 보여 주며 막는다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S4", "given": "baseline이 선언된 명령이 진단 줄 없이 exit≠0으로 끝나거나 기준선 파일이 없다", "when": "gate commit", "then": "둘 다 exit 2로 막는다(귀속 불가 / 빈 기준선). 기준선 파일은 생성되지 않는다", "test": "tests/gate-command.test.mjs › commandOptions S4: 귀속 불가 실패와 기준선 파일 없음은 오늘처럼 막는다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S5", "given": "commandOptions가 객체가 아니거나 정규식이 깨졌거나 changed가 빈 배열이다", "when": "gate commit", "then": "설정 오류로 exit 2, 스택 트레이스 없음. commandOptions 키가 commit 명령과 다르면 옵션 없이 오늘처럼 판정한다", "test": "tests/gate-command.test.mjs › commandOptions S5: 형태가 틀린 옵션은 설정 오류, 맞지 않는 키는 무시한다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S6", "given": "baseline이 선언된 명령이 진단 3줄(중복 1)을 내고 exit 2", "when": "gate baseline", "then": "정렬·중복 유지된 정규화 3줄을 기준선 파일에 쓰고 증감을 출력한다. 127이나 진단 0줄 실패면 쓰지 않고 exit 1", "test": "tests/gate-command.test.mjs › commandOptions S6: gate baseline은 정규화 다중집합을 기록하고 귀속 불가면 거부한다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S7", "given": "tsconfig.json이 있는 단일 모양 node 저장소", "when": "buildProposal / gate suggest --yes", "then": "commandOptions에 채운 tsc 명령 키로 프리셋의 changed·baseline이 실리고 fingerprint는 옵션 도입 전과 같다", "test": "tests/presets.test.mjs › commandOptions S7: node 프리셋 tsc 제안은 changed·baseline을 싣고 fingerprint는 그대로다", "cmd": "node scripts/test-isolated.mjs --test tests/presets.test.mjs tests/gate-command.test.mjs"},
    {"id": "S8", "given": "기준선을 체크아웃 A(링크 경로로 진입, realpath가 다름)에서 기록했고, 진단 줄 메시지 안에 A의 절대경로가 들어 있다(tsc `typeof import(\"…\")`)", "when": "같은 기준선을 받은 다른 경로의 체크아웃 B에서 gate commit", "then": "기준선 파일에는 체크아웃 경로 대신 `<root>`가 남고, B에서 통과(exit 0, 기준선 통과 2줄)한다. 다른 진단이 1줄 더 나오면 그 1줄만 경로가 든 원래 줄로 보여 주며 막는다", "test": "tests/gate-command.test.mjs › commandOptions 리뷰 A: 기준선을 기록한 경로와 다른 경로에서 gate commit을 돌려도 통과한다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S9", "given": "commandOptions에 어떤 commit 명령과도 글자까지 같지 않은 키 2개가 있다", "when": "gate commit / gate baseline", "then": "경고 한 줄(키 목록)을 내고 판정은 바꾸지 않는다(통과는 통과, 실패는 실패). 통과하면 systemMessage에도 싣는다. 객체 모양에서 이번에 고르지 않은 workspace의 명령은 경고하지 않는다", "test": "tests/gate-command.test.mjs › commandOptions 리뷰 C: 어떤 commit 명령과도 맞지 않는 키는 경고 한 줄을 내고 판정은 그대로다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"},
    {"id": "S10", "given": "체크아웃 A(이름에 `.`·`+`가 든 체크아웃 안 링크로 진입)의 진단 줄에 루트 경로가 뒤에 `/`·`\"`·`'`·줄 끝이 오는 꼴로 나오고, 저장소 밖 형제 디렉터리 `<A>2`·`<A>-old` 경로도 나온다", "when": "A에서 gate baseline, 그 기준선을 받은 체크아웃 B(같은 바깥 경로를 찍음)에서 gate commit", "then": "기준선에는 경계가 맞는 4곳만 `<root>`이고 형제 디렉터리 경로는 글자 그대로 남는다. B는 exit 0, 기준선 통과 6줄", "test": "tests/gate-command.test.mjs › commandOptions 재리뷰 1: 루트 경로는 바로 뒤가 /·따옴표·줄 끝일 때만 <root>로 바꾼다", "cmd": "node scripts/test-isolated.mjs --test tests/gate-command.test.mjs"}
  ]
}
```

**성공 기준(추가)**: 기존 `tests/gate-command.test.mjs` 전부 무수정 통과(옵션 없는 동작 불변의 회귀 증거), `npm test` fail 0, `node bin/harness-team.mjs doctor` 통과,
scratchpad e2e — bodoc4 실측 출력 형식(yarn 머리말 + tsc 진단)을 흉내 낸 가짜 명령으로 `gate baseline` → `gate commit` 통과 → 진단 1줄 추가 → 차단을 명령과 출력으로 남깁니다.

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

- `src/commands/gate.mjs` `gateCommit`·`changedFiles`·`selectByChange`·`gateFormat`(glob 관례)·`gateSuggest`
- `src/presets.mjs` `evaluate`·`buildProposal`·`applyProposal`·`describeProposal`·`readGates` · `templates/presets/node.json` `commit`
- 구버전 호환 근거: `gateCommit`은 `gates.commit`만, `checkGateFingerprint`(`src/commands/doctor.mjs`)는 `gates.fingerprint`만 읽습니다.
- 테스트: `tests/gate-command.test.mjs`(기존 픽스처 `fixture`·`capture` 재사용), `tests/presets.test.mjs`
- 원 제안·결정 맥락: `docs/decisions.md` D11·D12, `docs/harness-cycle.md` §4-2·§4-2b
- Jira: APTS-1491 — https://bodocqa.atlassian.net/browse/APTS-1491 (설명은 이 spec의 2026-12-11 사본)
