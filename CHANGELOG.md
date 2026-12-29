# Changelog

<!--
  유지 방법:
  - 새 변경은 ## [Unreleased] 아래에 추가하세요.
  - 릴리스 시 Unreleased 항목을 새 버전 헤딩(## [X.Y.Z] - YYYY-MM-DD)으로 이동하세요.
  - 형식: Keep a Changelog (https://keepachangelog.com/ko/1.0.0/)
-->

## [Unreleased]

### Added
- **커밋 게이트 `commandOptions` — 변경 glob(`changed`)과 기록된 기준선(`baseline`), 새 동사 `harness-team gate baseline`** (task `gate-commit-baseline`, APTS-1491, minor). 원래 있던 오류가 많은 저장소(다운스트림 RN 앱 실측: 저장소 전체 tsc 오류 1,593건, 출력 3,044줄)에서 TS를 바꾸지 않은 커밋까지 막히고 출력 전체가 에이전트 컨텍스트로 쏟아지던 것을 푼다. `.harness/gates.json` 최상위 선택 키 `commandOptions`에 `commit` 명령 문자열과 **글자까지 같은** 키로 선언한다. ① `changed`: HEAD 대비 바뀐 파일(스테이징·작업 트리·untracked)이 이 glob에 하나도 맞지 않으면 그 명령을 건너뛴다(glob 관례는 `gate format`과 같다. HEAD가 없으면 실행). ② `baseline` `{ file, match, normalize }`: 기준선 파일이 있으면 출력을 캡처해 `match` 정규식에 맞는 진단 줄만 골라, 저장소 루트 절대경로(실행 경로와 그 realpath)를 `<root>`로 바꾸고(경로 하나 전체일 때만 — 루트 바로 뒤가 `/`·따옴표·줄 끝일 때다. 루트가 `/x/proj`면 저장소 밖 `/x/proj2`는 그대로 둔다) `normalize` 치환을 적용한 뒤, 기준선과 **개수까지 세는 다중집합**으로 비교한다. 경로 치환 덕분에 다른 팀원의 머신이나 다른 worktree처럼 체크아웃 경로가 달라도 같은 진단은 같은 줄이다(tsc는 `typeof import("…")` 메시지 안에 모듈 절대경로를 넣는다). 기준선에 없는 줄이 있으면 그 줄만(최대 50줄과 총수) 보여 주며 막고, 모두 기준선 안이면 통과시킨다. 진단 줄 없이 실패하거나 신호로 끝나면 막는다. 통과 systemMessage에 건너뜀·기준선 통과·기준선 축소 가능 줄 수를 덧붙인다. node 프리셋은 tsc 항목에 두 선언의 기본값(소스·JSON 확장자와 lockfile, `file(line,col): error TSnnnn:` 형식, `.harness/baselines/tsc.txt`)을 싣는다 — 언어 지식은 프리셋 데이터에만 있다(D11).
  - **오늘보다 엄격해지지 않는다**: 선언이 없거나 기준선 파일이 없으면 판정과 출력이 이전과 같다. 기준선은 실패를 통과로만 바꾼다. 구버전 CLI는 형제 키를 무시하므로 혼합 버전 팀에서도 "설정 오류"가 나지 않는다. 형태가 틀린 `commandOptions`(빈 glob 목록·깨진 정규식·저장소 밖 경로·겹치는 기준선 파일)는 설정 오류로 막는다. 어떤 `commit` 명령과도 글자까지 같지 않은 키는 막지 않고 경고 한 줄을 낸 뒤 무시한다(`gate commit` 통과 systemMessage와 `gate baseline`에도 나온다).
  - **소비자 영향**: 이미 `gates.json`이 있는 저장소는 플러그인 갱신만으로는 동작이 바뀌지 않는다. `gates.json`이 없어 새로 제안받는 경우(`init`, `migrate`)에는 두 선언이 기본으로 실려, TS·JS·JSON·lockfile이 그대로인 커밋에서 tsc를 건너뛴다(완화뿐이며 제안 화면에 보인다. 기준선 파일은 아직 없으므로 판정은 이전과 같다). 기존 저장소는 `gate suggest`(덮어쓰기 경고에 기존 `commandOptions` 키를 보여 준다)나 손 편집으로 선언하고, `harness-team gate baseline`으로 기준선을 기록해 커밋한다. `gate baseline`은 선언된 명령을 실행해 정규화한 진단 줄을 정렬해 쓰고 `tsc.txt: 1593줄 (이전 0줄, +1593 −0)`처럼 증감을 출력한다. 명령이 없거나(127) 진단 줄 없이 실패하면 아무것도 쓰지 않는다. 게이트는 기준선을 읽기만 하고, 막힐 때 기준선 재기록을 안내하지 않는다. **기준선이 늘어나는지는 MR diff 리뷰로 확인한다.**
  - 알려진 한계: 기준선 모드에서도 TS를 바꾼 커밋은 저장소 전체 tsc를 그대로 돌린다 — 줄어드는 것은 출력이지 실행 시간이 아니다. 실패한 명령의 진단 줄이 모두 기준선 안이면, 같은 실행에서 진단 줄을 남기지 않은 다른 실패(도구 크래시 등)는 가려지고 통과한다 — 진단 줄이 없는 실패는 기준선으로 귀속할 수 없어서다. 출력이 서로 다른 여러 도구를 명령 하나로 묶었다면 `baseline`을 선언하지 말고 명령을 나눈다. `tsconfig.json`의 `"pretty": true`처럼 출력 형식이 `match`와 다르면 진단 줄을 찾지 못해 지금처럼 막힌다. workspace·turbo·nx 모양에는 자동 제안하지 않는다(손으로 쓴 키는 명령 문자열이 같으면 동작한다).

## [0.60.0] - 2026-12-27

### Added
- **팀원별 리뷰어와 실행 전 확인** (task `reviewer-choice`, minor). `harness-team config set reviewer <codex|claude|custom|프로필>`로 개인 리뷰어를 두고, `harness-team review --propose`는 고른 리뷰어만 알려 준다. 리뷰를 부르는 명령 문서는 돌리기 전에 사용자에게 묻고 실패하면 claude로 돌릴지 다시 묻는다. `harness-loop`는 시작할 때 한 번만 묻는다.
- **`harness-team sync --no-hooks`** (task `sync-no-hooks`, minor). cursor 미러와 `.harness/cursor-mirror.json`만 갱신하고 post-commit·pre-push 훅 파일은 건드리지 않는다. 훅 관리자(lefthook 등)가 pr-check를 자기 설정으로 돌리는 저장소는 플래그 없는 sync가 관리자 훅 맨 위에 블록을 넣어 검사가 두 번 돌고 정책이 엇갈려 sync를 피했고, 그 결과 `.mdc`를 손으로 써 manifest가 어긋났다(다운스트림 실측). 플래그 없는 동작은 그대로다.
- **코드 리뷰 기록이 없으면 ship 전에 리뷰를 먼저 권한다** (task `ship-review-nudge`). `pr-check`는 `권장: 코드 리뷰 기록 없음` 안내를 내고 `/harness-ship`은 리뷰를 먼저 돌릴지 묻는다. 막지 않는다.

### Changed
- **BREAKING: 공식 기본 리뷰어가 claude/opus다** (task `reviewer-choice`). 엔진을 생략한 `review`는 task 프로필 → 개인 설정 → `reviewers.json` `default` → claude/opus 순이며, codex가 설치돼 있어도 자동으로 고르지 않는다. 종전처럼 codex를 쓰려면 `harness-team config set reviewer codex`(팀 전체는 `reviewers.json` `default`). `--json` 결과의 `probed` 키는 없어진다.
- **`harness-team review`가 리뷰 실행 기록을 남기고, 실패 원인을 stdout에서도 보인다** (task `review-run-accounting`). claude 엔진은 `--output-format json`으로 돌고, artifact에는 종전과 같은 리뷰 본문(`result`)이 들어간다. `meta.reviews` 새 항목에 `durationMs`(모든 엔진)와 claude의 `sessionId`·`costUsd`(CLI 추정치)가 더해진다 — 리뷰어 effort·시간 제한을 측정하기 위한 기록이며 가드 판정은 그대로다. claude JSON의 `is_error: true`는 exit 0이어도 실패로 보고 기록하지 않는다. 실패 오류 패킷은 stdout 꼬리도 싣는다(claude는 인증 실패 같은 원인을 stdout에 찍는다). 2026-12-12 harness-audit F1·F5.
- **claude 엔진 리뷰 프롬프트 앞에 세션 사실 한 줄을 붙인다** (task `review-session-facts`). plan 모드라 승인이 필요한 명령은 못 쓰니 검증하지 못한 것을 판정에 적고, artifact 기록은 CLI가 한다는 내용이다. 기록된 claude 리뷰 22회 중 2회가 리뷰를 직접 남기려 했다(2026-12-12 harness-audit F2). codex·custom 엔진과 `--prompt-file` 프롬프트는 그대로다.
- **ship 6번: PR 본문 뷰 SVG는 커밋 SHA로 고정한 raw URL로 건다.** 종전 안내(PR head 브랜치 blob URL)는 머지 뒤 브랜치가 지워지면 깨지고 blob 주소는 HTML 페이지다. forge별 형식과 비공개 저장소 단서를 함께 적었다.
- **CLAUDE.md·AGENTS.md 템플릿이 플랜 모드·서브에이전트를 덜 밀고, 전역 지침과 어긋나던 두 규칙을 맞춘다** (task `prompt-audit-fixes`). `/doctor prompt-audit`(대상 Opus 5.5)의 발견을 반영했다. §1은 "3단계 이상이면 반드시 플랜 모드"를 접근이 여러 갈래이고 되돌리기 비싼 작업으로 좁히고, 검증 단계 플랜 모드 줄을 뺐다. §2는 "서브에이전트 적극 활용"을 이득이 비용을 넘을 때만 쓰는 규칙으로 바꿨다(컨텍스트 격리 조사 위임·병렬 쓰기 금지는 유지). §6은 고쳐 달라는 리포트만 바로 고치고 증상 질문에는 진단을 보고한다. §3은 교정 1회에 규칙을 만들던 줄을 3회 반복 승격 기준으로 합쳤고, §5-A는 "영향 파일 5개 이상" 대신 실질 변경 크기로 본다(템플릿 미러·CHANGELOG·생성 문서는 세지 않음). 핵심 원칙의 "임시 수정은 없다"는 "제약과 제거 조건을 적을 때만"으로 바뀐다. 소비자 프로젝트는 `harness-team init --yes`로 관리 절을 받는다(`migrate`는 관리 절을 렌더하지 않는다).
- **리뷰 마커는 줄 맨 앞(열 0)에 단독으로 있고 코드 fence 밖인 것만 센다** (task `ship-review-nudge`). CLI가 쓰는 마커는 그대로 세고, 리뷰 출력에 인용되거나 들여쓰기·목록·인용 안에 손으로 적은 마커는 `done` 가드와 `pr-check`가 증거로 세지 않는다.

### Fixed
- **`harness-team review`의 diff scope가 리뷰어에게 merge-base sha를 준다** (task `review-diff-merge-base`, patch). 깨끗한 트리의 리뷰 프롬프트가 `diff against <base ref>`만 담아, 리뷰어가 tip 비교(`git diff <base>`)로 읽으면 분기 뒤 base에 들어온 변경을 브랜치의 "제거"로 오탐했다(실측: PR #210 codex P2 2건). 이제 merge-base를 잡으면 `diff against <base> — the commits since <mergeBase>, the merge base with <base> (git diff <mergeBase> HEAD)`를 준다. 못 잡으면 종전 문구다. worktree scope는 이미 같은 방식이었다(`f62f833`).
- **세션이 하위 폴더로 이동해도 Claude Code 훅이 실행된다** (task `hook-command-root`). 템플릿이 훅을 `./.claude/hooks/x.sh`로 배선해, `cd`로 프로젝트 루트를 벗어나면 exit 127(non-blocking)로 실패하고 위험 명령 차단·커밋 게이트가 빠졌다(다운스트림 실측). ① 템플릿의 셸 훅 6개를 `"${CLAUDE_PROJECT_DIR}/.claude/hooks/x.sh"`로 배선한다. ② 훅이 부르는 `gate commit`·`gate format`(`.harness/gates.json`)과 `boundary checkpoint`·`session-context`(`.harness/active.json`)는 `--target`이 없으면 현재 폴더에서 위로 가장 가까운 그 파일을 찾는다. git 작업 트리를 벗어나지 않으므로 중첩 worktree가 바깥 checkout을 검사하지 않는다. ③ `init`·`migrate`가 옛 상대 경로를 새 경로로 바꾼다 — 템플릿이 배선하는 스크립트의 정확한 옛 형태만 바꾸고 timeout·matcher·사용자 훅은 보존하고, `args`가 있는 훅은 건드리지 않는다. 출하한 두 경로 형태끼리는 중복 배선되지 않고(다르게 고쳐 쓴 훅은 종전처럼 템플릿 묶음이 추가된다), `doctor`도 두 형태를 모두 인식한다.

## [0.59.0] - 2026-11-27

### Added

- **`harness-team brief`가 diagram 뷰 SVG를 그림 슬라이드로 싣는다** (task `brief-diagram-svg-embed`, minor). 활성 task에 `<name>-diagram-<view>.svg`(sequence → module)가 있고 `diagram record --view`와 같은 자립성 검사를 통과하면, `## 설계` 절의 마지막 슬라이드 뒤에 data URI `<img>` 슬라이드로 넣는다. 보이는 글자를 붙이지 않아 "새 사실 0"·script 0·외부 자산 0·결정론 계약이 그대로다. 파일이 없거나 위반이면 실패하지 않고 콘솔 한 줄과 `--json` `diagrams`(view·path·status `embedded|missing|rejected`·violations)로 알린다. 레거시 `<name>-diagram.html`은 싣지 않는다. `renderBrief(spec)`를 인자 하나로 부르면 0.58.4와 같은 바이트다 — 뷰는 선택 두 번째 인자 `{ diagrams: [{ view, rel, svg }] }`로만 받는다(직접 import하는 다운스트림 래퍼 호환).

### Changed

- **뷰 SVG 자립성 검사가 태그 짝도 본다 — `diagram record --view`가 더 엄격해진다** (task `diagram-svg-wellformed`). `svgSelfContainmentViolations`가 요소 태그의 여닫이 짝(`<g><rect></g></rect>`), 닫히지 않은 요소, 루트 `</svg>` 뒤의 내용, 태그로 읽히지 않는 맨 `<`를 위반 하나(`태그 구조: …`)로 낸다. 같은 함수를 쓰는 세 곳이 함께 바뀐다: `diagram record --view`는 exit 1로 거부하고, `brief`는 그 뷰를 `rejected`로 빼며(깨진 그림을 `embedded`로 싣지 않음), `pr-check`는 PR 본문 링크 안내 대신 "자립형이 아님"을 알린다. 주석·CDATA·PI는 건너뛰고 이름은 대소문자를 그대로 비교한다(XML). 완전한 XML 검사는 아니다 — 속성 따옴표·중복 속성·엔티티 유효성·맨 `&`·따옴표 속성값 안의 `<`는 보지 않는다. 파서 없는 문자열 검사라 결정론이고 의존성이 없다. `>`를 빠뜨린 태그가 다음 태그를 속성으로 삼키지 않게 속성 이름·따옴표 없는 값에서 `<`를 받지 않는다.

- **뷰 SVG 자립성 검사가 스크립트 우회 세 갈래를 막는다 — `diagram record --view`·`brief`·`pr-check`가 더 엄격해진다** (task `svg-script-evasion`). 지금까지 `[]`(통과)였던 세 표본을 위반 하나로 낸다. ① DOCTYPE 내부 subset의 선언(`<!ENTITY`·`<!ATTLIST`·`<!ELEMENT`·`<!NOTATION`) — `<!ATTLIST rect onclick CDATA "x()">`의 기본값은 Blink·WebKit·Gecko 모두 실제 속성으로 붙여 핸들러가 돈다. 옛 `DTD 엔티티 선언` 규칙을 흡수해 위반 문구가 `DTD 내부 subset 선언: <!…>`로 바뀐다. ② `_`·ASCII 밖 글자로 시작하는 요소의 이벤트 속성(`<_x onclick=…>`) — 이름 첫 글자를 `[a-z]`로 묶어 놓쳤다. ③ SMIL `<set>`·`<animate>`의 `attributeName`이 `on…`이나 `href`(`xlink:href`·`xlink:href:x`·문자 참조 포함)인 것 — `on…` 애니메이션은 지금 엔진에서 돌지 않지만, `href`는 실제로 바뀌어 `values="javascript:…"`로 이동하고 `href=`가 없어 외부 href 규칙을 비켜 갔다. 세 호출부의 동작은 앞 항목과 같다(`record --view` exit 1, `brief` `rejected`, `pr-check` 링크 안 함). `opacity`·`fill` 같은 SMIL과 PUBLIC DOCTYPE은 그대로 통과한다. `attributeName` 검사는 긴 공백이나 공백 없이 이어 쓴 `attributeName=`에서도 선형 시간이다. `<img>` 경로에서는 스크립트가 돌지 않으므로 영향은 SVG를 직접 연 경우로 한정됐다.

### Fixed

- **뷰 SVG 자립성 검사가 긴 공백에서 멈추던 것을 고친다** (task `diagram-svg-wellformed`). 루트가 닫혔는지 보려고 끝의 공백·주석을 걷던 정규식이 공백 덩어리마다 지수로 되짚어, 공백 26칸 한 덩어리에 약 0.5초, 30칸이면 수 초가 걸렸다 — 들여쓰기 깊은 정상 SVG에서 `diagram record --view`·`brief`·`pr-check`가 멈출 수 있었다. 뒤에서부터 걷는 루프로 바꿔 선형 시간이 됐다. 같은 정규식이 루트 안 주석부터 `</svg>` 뒤 주석까지를 한 주석으로 걷어, 둘 다 있는 정상 SVG(`<svg …><!-- c --><rect/></svg>` 다음 `<!-- end -->`)를 "루트 닫히지 않음"으로 거부하던 것도 함께 고쳐진다.
- **이벤트 핸들러 속성을 문자 참조를 풀기 전 원문에서 찾는다** (task `diagram-svg-wellformed`). XML은 속성 이름과 따옴표 구조의 문자 참조를 풀지 않는데 이 규칙만 푼 글에서 찾았다. 그래서 `aria-label="say &#34;hi&#34;" onclick="x()"`처럼 값 안 `&#34;` 뒤에 있는 진짜 핸들러를 놓쳤고, `title="&#34; onclick=&#34;x()"`의 글자를 핸들러로 잘못 거부했다. 외부 참조·`@import` 규칙은 그대로 푼 글에서 찾는다(속성 값과 텍스트에서는 XML도 문자 참조를 푼다). 스크립트 요소·foreignObject 규칙도 푼 글을 보지만, 문자 참조는 요소를 만들지 못하므로 이쪽은 보수적으로 더 거부하는 것이다(`<text>&#60;script&#62;</text>`도 거부).
- **뷰 SVG 위반 문구가 긴 값을 그대로 찍던 것을 자른다** (task `svg-script-evasion`). 스크립트 요소·이벤트 핸들러·SMIL 같은 고정 규칙과 태그 구조 문구가 일치 값·태그 이름을 길이 제한 없이 넣어, 5000자 값 하나에 5000자가 넘는 한 줄이 `diagram record --view`·`brief`·`pr-check` 출력에 찍혔다. 외부 참조 규칙처럼 60자로 자른다.

## [0.58.4] - 2026-11-23

### Fixed

- **가이드 문서가 0.51.0·0.52.0 이전 사실을 적던 것을 고친다** (task `guide-docs-current`, #202). `docs/harness-cheatsheet.html`·`harness-task-guide.html`·`harness-onboarding-checklist.html`·`harness-operations-playground.html`이 `done`의 `tests` 증거 기본값을 `required`로 적고 있었다. 0.52.0부터 기본값은 `optional`이고 `skip`은 같은 뜻이다(playground 시뮬레이터 초기값·선택지도 고쳤다). `docs/prerequisites.md`·task-guide·playground·`harness-workflow-diagrams.html`의 훅 목록에 0.51.0 `block-dangerous-bash.sh`를 넣고, task-guide의 spec 골격에 0.51.0 `## 범위 (In / Out)` 절을 넣었다. 옛 `tests` 기본값 문구는 `tests/docs-retired-phrases.json`(`tests-default-required`)에 등록해 현행 문서에 다시 나타나면 `npm test`가 실패한다.

## [0.58.3] - 2026-11-23

### Fixed

- **`doctor`가 PATH CLI의 실행 실패를 옛 CLI로 오진하던 것을 고친다** (task `path-cli-run-failure`, #201). `global CLI version drift` 검사는 `harness-team --version`이 0 아닌 exit로 끝나면 모두 "`--version` 미지원(0.15.1 이전) — 구버전 CLI로 실행 중"이라 보고하고 clone `git pull`을 처방했다. mise·nvm·asdf shim이 Node 전환 뒤 `harness-team is not provided by the active node@…`로 실패하는 경우도 여기에 걸려 진단이 틀린 방향을 가리켰다. 이제 옛 CLI는 0.15.1 이전 전 릴리스가 내던 `Unknown command: --version` 응답으로만 판정하고, 그 밖의 0 아닌 exit(127 포함)는 "실행되지 않음"으로 출력 첫 줄을 싣고 활성 Node에서 `npm i -g "<clone>"`로 다시 설치·연결하라고 처방한다(`--json` `next_actions`도 같은 명령). plugin-dev 모드에서도 경고한다.

## [0.58.2] - 2026-11-23

### Fixed

- **현행 문서가 0.58.0 이전 종결 흐름을 가르치던 것을 고친다** (task `task-guide-closure-flow`, #200). `docs/harness-task-guide.html`을 비롯한 현행 문서 9개(`harness-cheatsheet`·`harness-kickoff-deck`·`harness-onboarding-checklist`·`harness-operations-playground`·`harness-rubric-guide`·`harness-workflow-diagrams`·`harness-workflow-schematics`·`harness-workflow-simulation`)가 "PR 머지 뒤 기본 브랜치에서 `done` + 종결 커밋"을 적고 있었다. 이제 모두 ship 뒤 같은 브랜치에서 plan 마지막 단계 "ship 완료" 체크 → `done`(가드만) → 커밋 → push → PR → 머지 = 종결로 적는다. 가이드에는 0.57.0 사람 검토 게이트·`brief`와 0.58.0 `reopen`도 반영했다.

### Added

- **팀 온보딩 덱 `docs/team-harness-explainer.html`** (task `team-harness-explainer-deck`, #199). 왜·무엇·어떻게를 15장으로 설명하고, 사이클 장표에 단계마다 뒤에서 도는 훅·가드·루브릭·규약을 표기한다. 0.58.1 종결 흐름과 검토 게이트에 맞췄다.
- **옛 종결 흐름 문구를 회귀 테스트에 등록한다** (`tests/docs-retired-phrases.json` `done-after-merge`, 메인테이너 표면). "머지 후 done"·"종결 커밋 하나" 같은 문구가 현행 문서에 다시 나타나면 `npm test`가 실패한다.

## [0.58.1] - 2026-11-20

### Fixed

- **워크플로우 다이어그램·스케매틱이 옛 handoff 동작을 적던 것을 고친다** (task `sim-sc6-retired-phrases`). `docs/harness-workflow-diagrams.html`의 커밋 시퀀스가 "task handoff append (다음 커밋에 포함)"을, `docs/harness-workflow-schematics.html`이 "task handoff는 훅이 append해 다음 커밋에"를 적고 있었다. 0.55.0부터 훅은 추적 파일을 쓰지 않고 워크트리 로컬 user handoff만 갱신한다 — 두 문장을 그 동작으로 바꿨다.
- **SC6 시뮬레이션이 0.57.0·0.58.0 이후에도 녹색이다** (`tests/sim/agentloop.mjs`, 메인테이너 표면). doctor green 판정을 L1과 같은 차단 목록·격리로 맞췄고(env 선언 soft warning·`CODEX_HOME` 미격리), 검토 게이트가 든 plan의 미완 박스를 모두 켜며, 종결은 `closureFromContent`의 plan 파생 판정으로 본다. `done`이 `--force`로만 끝나면 실패한다. Codex 시뮬레이션의 doctor 판정도 같은 결함을 고쳤다.

### Added

- **없앤 표면의 옛 문구가 현행 문서에 남으면 `npm test`가 실패한다** (`tests/docs-retired-phrases.*`, 메인테이너 표면). 등록한 문구만 보고 이력 문서·릴리스 배너는 제외한다. 첫 등록은 TCC와 "handoff 다음 커밋 담기"다. `MAINTAINING.md` 반복 실수 규칙표의 해당 행이 판단에서 테스트로 올라갔다.
- **SC6이 `npm test`에서 돈다** (`tests/e2e/sim-smoke.test.mjs`). 인증이 필요 없는 결정적 스모크라 `npm test` 밖에서 깨진 채 드러나지 않던 것을 막는다.

## [0.58.0] - 2026-11-20

### Added

- **`harness-team reopen <name> [--reason <text>]` — 기본 브랜치에서 종결된 task를 다시 연다** (task `done-derive`). meta에 `reopenedAt`을 쓰고 plan `## 단계` 끝에 `- [ ] 재개: <사유>`(기본 `(사유 미기재)`)를 넣어 종결 판정을 open으로 되돌린다. 종결되지 않았거나 없는 task면 아무것도 쓰지 않고 exit 1. `task <name>`도 같은 조건에서 같은 전이를 한다(출력 `reopened:`).

### Changed

- **BREAKING: 종결은 기록이 아니라 계산값이다 — 머지가 곧 종결, `done`은 검증 명령** (task `done-derive`, D11·D5 정정). 머지 뒤 종결 커밋(·보호 브랜치에서는 종결 MR)이 없어진다.
  - **판정**: task는 어떤 커밋에서 plan에 미완 `- [ ]`가 없고 `- [x]`가 하나 이상이면 종결이다. 유효한 `done --force` 우회 기록(`forcedAt` > `reopenedAt`)·옛 meta `status: done`도 종결로 읽는다(기존 task 판정 불변). 판정은 `src/task-closure.mjs` 한 곳이고 summary(원장 렌더)·session-context·wiki·migrate·원격 done nudge·doctor·clean·재개가 같은 판정을 쓴다. 팀·클론 간 판정은 기본 브랜치 원격 추적 ref 기준이다(fetch 없음).
  - **`done`은 plan 없는 task를 막는다**(`plan.md가 없음`) — plan이 없으면 머지해도 종결되지 않기 때문이다. 하네스를 저장소 하위 디렉터리에 설치해도 기본 브랜치 판정이 같은 경로를 읽는다.
  - **`done`은 추적 파일을 쓰지 않는다** — meta `status`·`closedAt`을 더 이상 쓰지 않고 가드 검증·활성 포인터 해제·user handoff만 한다. 예외: `--force`로 issue를 무시하면 meta에 `forcedAt`·`forcedIssues`를 남긴다(같은 MR에 커밋). 옛 절차(머지 뒤 `done` + 종결 커밋)를 해도 오류는 아니다.
  - **새 흐름**: 브랜치에서 `/harness-ship` → plan 마지막 단계("ship 완료") 체크 → `done` → 커밋 → push/MR → 머지 = 종결. 여러 MR에 걸친 task는 남은 단계를 plan에 `- [ ]`로 미리 적어 둔다.
  - **pre-push `pr-check`가 plan이 전부 체크된 변경 task에 `done` 가드를 같이 돈다** — push 되는 커밋이 HEAD이고 작업 트리가 깨끗할 때만(아니면 `· done 가드 건너뜀` 안내). 유효한 우회 기록이면 경고만 낸다. CI·`--pre-push` 없는 실행은 종전대로 문서만 본다.
  - **재개 조건**: `task <name>`은 기본 브랜치에서 종결됐고 작업 트리에서도 종결인 task만 다시 연다 — 머지 전 리뷰 수정 라운드(재개 뒤 re-ship 포함 — 기본 브랜치의 종결이 `reopenedAt`보다 앞이면 옛 종결로 본다)는 activate만 한다. 기본 브랜치는 원격 추적 ref, origin이 없으면 로컬 `main`/`master`다(clean과 같은 해석).
  - **`clean`은 기본 브랜치에서 종결된 task만 거부한다**(원격 추적 기본 브랜치 → 없으면 로컬 `main`/`master`). ship했지만 머지되지 않은 task는 되돌릴 수 있다.
  - **원장의 ⚠️(우회 종결)는 유효한 우회 기록일 때만 붙는다**(`forcedAt` > `reopenedAt`) — 재개 전 옛 `forcedAt`이 남은 채 정상 종결한 task에는 붙지 않는다.
  - **원장(`docs/task_summary.md`)은 종결 절차에서 빠졌다** — 머지마다 낡는 것이 정상이고, 기본 브랜치에서 필요할 때 `summary --write`로 묶어 갱신한다. 위키 컴파일(`/harness-wiki`)도 머지 뒤 원장 갱신과 묶는다.
  - **호환 주의**: 팀에 옛 CLI가 섞이면 옛 CLI는 meta `status`만 읽으므로 새 흐름으로 머지된 task를 원장에 열린 task로 그리고, 그 task에 원격 done nudge·`task <name>` 재개가 동작하지 않는다(activate로 떨어진다). 판정이 갈리지 않게 팀 전원을 이 버전 이상으로 올린다.
  - **소비자 조치**: CI에서 `harness-team summary --check`를 게이트로 쓰고 있으면 뺀다(머지마다 실패한다). PATH의 `harness-team`도 갱신한다(pre-push 훅이 그것을 부른다). `init --yes`로 `AGENTS.md`를 갱신한다. 설치된 `docs/README.md`·`docs/decisions.md`(D5 정정)는 자동으로 바뀌지 않으니 `templates/docs/`를 보고 손으로 고친다.
- **`migrate --adopt-reviews`가 기본 브랜치에서 종결된 task를 후보에서 뺀다** (task `adopt-reviews-closed`, done-derive 리뷰 P2-6). 머지가 곧 종결이라 기본 브랜치 R(`resolveClosureRef`)에서 종결된 task는 done 가드를 다시 지나지 않는다 — 후보로 보이던 "검증 마커 N개가 빠짐 → 리뷰 재실행 필요"는 거짓 비용이었다. R의 종결이 마지막 재개(`reopenedAt`)보다 앞이면(재개 MR 머지 전) 후보로 남는다. 로컬 plan만 종결(ship 했지만 머지 전)인 task와 R을 모르는 경우(git 없음·origin도 main/master도 없음)는 종전대로 후보다. fetch하지 않는다(로컬 ref 기준).

### Fixed

- **pre-push `pr-check`가 fork의 기본 브랜치로 가는 push를 검사한다** (task `pr-check-fork-main`). 종전에는 기본 브랜치 이름(`main` 등)으로의 push를 원격과 상관없이 건너뛰어, fork `main`에서 PR을 여는 흐름에서는 문서 검사와 done 가드가 돌지 않았다. 이제 훅이 git이 준 push 원격(`$1`)을 `HARNESS_PUSH_REMOTE`로 넘기고, 그것이 base 원격(origin)이 아닌 설정된 원격(이름 또는 URL)으로 풀리면 기본 브랜치 push도 검사한다. origin 기본 브랜치 push·판정 근거가 없는 경우(옛 훅 블록·안 풀리는 URL·origin 없음)는 종전대로 건너뛴다. 네트워크 호출 없음.
  - **기존 설치**: `init`·`sync`가 옛 훅 블록을 원문 그대로일 때만 새 블록으로 바꾼다. 손댄 블록은 그대로 두고 doctor가 `옛 형식` 경고를 낸다. 훅 관리자(husky 등) 설정에 블록을 넣었다면 README의 새 블록으로 교체한다.
  - **호환**: 새 블록 + 구버전 CLI는 환경변수를 무시하고 종전대로 동작한다(플래그를 쓰지 않은 이유).
  - **알려진 한계**: origin이 fork이고 upstream이 정본인 레이아웃(`gh repo fork` 기본)에서는 `git push upstream main`(PR 아닌 직접 push)도 이제 검사된다 — 우회는 `git push --no-verify`. 그 레이아웃의 base는 여전히 origin 기준이다.
- **`pr-check`가 생성물 원장만 바꾼 브랜치를 통과시킨다** (task `ledger-only-pr-check`). done-derive 뒤 원장(`docs/task_summary.md`·`docs/<user>/<user>-task.md`)은 기본 브랜치에서 `summary --write`로 묶어 갱신하는데, 그 커밋만 담은 브랜치는 "task 문서가 없음"으로 exit 1이 나고 pre-push가 막았다 — 보호 브랜치 저장소는 `--no-verify` 외에 길이 없었다. 이제 diff 가 전부 원장이면 `✓ pr-check <ref>: 생성물 원장만 변경 — task 문서 검사 대상 아님`과 note를 내고 통과한다(`--json`은 `checks[].ledgerOnly`). 원장과 다른 파일(위키 컴파일 결과 포함)이 섞이면 종전 판정이다. `docs/<user>/<user>-task.md`는 파일 이름의 user 가 디렉터리와 같을 때만 원장으로 본다.

## [0.57.0] - 2026-11-19

- **호환 주의: spec에 `reviewer`를 쓰면 팀 전원이 이 버전 이상이어야 한다** — `reviewer` 키를 모르는 옛 CLI의 `done`은 Done evidence 선언을 `알 수 없는 키: reviewer`(invalid)로 보고 막힌다.

### Added

- **`harness-team review --model <id>`와 리뷰 프로필 — 엔진과 모델을 분리한다** (task `review-model`, 설계 A6·결정 A6-1).
  - `review codex|claude --model <id>`가 모델을 엔진 CLI에 넘긴다(codex `-m <id>`, claude `--model <id>`). 모델을 고르지 않은 실행의 argv는 그대로다. `custom`과 함께, 엔진 위치 인자 없이, 빈 값·공백·선행 `-` 값이면 실행 전에 거부한다.
  - `.harness/reviewers.json`에 `profiles`(`{ "<name>": { "engine", "model"? } }`)·`default`를 더했다. 기존 `custom.command`와 공존한다. 엔진 결정 우선순위: 엔진 위치 인자 > task 프로필 > `default` > probe 체인(codex → claude, 불변). 고른 프로필의 엔진이 없거나 설정이 깨졌으면 조용히 내려가지 않고 error다.
  - `harness-team task <name> --reviewer <profile>` — 새 task의 spec Done evidence에 `{ "version": 1, "reviewer": "<profile>" }` 블록을 쓴다. 기존 task에는 거부한다(spec은 손으로 고친다). Done evidence 파서가 `reviewer`(비어 있지 않은 문자열)를 받는다 — 가드 판정은 바꾸지 않는다.
  - `meta.reviews[]` 새 항목에 `model`(`null` = 엔진 기본 모델, 키 없음 = 이전 기록), artifact `- engine:` 줄에 `· model: <id|default>`. 리뷰 마커·kind·verify 판정은 바꾸지 않는다. 기존 기록은 소급하지 않는다.
- **뷰별 다이어그램(옵트인) — `<name>-diagram-<view>.svg`와 `diagram record --view sequence|module`** (task `diagram-views`, 회고 A1). 한 파일에 시간 순 상호작용과 구성요소 관계를 섞지 않도록 뷰마다 파일 하나·plan 단계 하나(`- [ ] spec/plan 다이어그램(<view>) 작성 → …`)를 둔다. 뷰 열거의 정본은 `FLAG_CHOICES.view`다.
  - `record --view <v>`는 그 뷰의 파일 존재·plan 단계·artifact 줄만 다룬다. 생략 줄은 `- 다이어그램: 미실행 — [<view>] <사유> (날짜)`이고, 뷰 단계는 `- [x] spec/plan 다이어그램(<view>) — 미실행(<사유>)`로 닫힌다.
  - `pr-check`는 레거시 파일이나 뷰 파일 중 하나라도 있으면 다이어그램 권장 안내를 내지 않는다. `clean`은 다른 task 폴더의 뷰 파일도 보호한다.
  - **호환**: 레거시 `<name>-diagram.html`·레거시 단계·`--view` 없는 `record`는 종전 그대로다. `--view` 없는 `record`는 이제 뷰 단계를 닫지 않는다. **뷰 단계를 쓰는 plan은 팀 전원이 이 버전 이상이어야 한다** — 옛 CLI의 `record`는 뷰 단계를 레거시 단계로 닫는다. doctor·`AGENTS.md`는 바뀌지 않는다.
- **뷰 다이어그램은 단독 SVG 하나 — PR/MR 리뷰어가 이미지로 본다** (task `diagram-svg`, 회고 A2·결정 A2-1). 뷰 산출물은 `<name>-diagram-<view>.svg`이고 HTML·SVG 이중화는 없다. 상류 다이어그램 스킬이 SVG를 직접 쓰고, 하네스는 그리지도 HTML에서 떼어 내지도 않는다.
  - `diagram record --view <v>`(생성 기록 — 첫 기록·갱신)가 SVG 자립성을 결정론으로 검사한다: 루트 `<svg xmlns="http://www.w3.org/2000/svg">`, 루트가 닫힘(잘린 파일 거부), `<script>`·`on…=` 이벤트 속성·`<foreignObject>`·`@import`·DTD `<!ENTITY` 없음, `href`·`xlink:href`·CSS `url()`은 `#id`·`data:`만(숫자 문자 참조를 풀어서 본다). 텍스트 안의 `url(…)`도 걸리는 보수적 검사다. 위반이면 exit 1이고 위반 목록을 내며 아무것도 쓰지 않는다. `--skipped`와 레거시 HTML은 검사하지 않는다.
  - `pr-check`는 레거시 HTML이나 뷰 SVG가 있으면 다이어그램이 있는 것으로 보고, 있는 뷰 SVG마다 `· PR 본문에 링크: <path>.svg`(저장소 루트 기준)를 낸다(막지 않음). 커밋된 SVG가 자립성 검사에 걸리면 링크 대신 `· 뷰 SVG 가 자립형이 아님 — 링크하지 않음: …`을 낸다. `clean`은 다른 task 폴더의 `.svg`도 보호한다.
  - 문서: `/harness-diagram` 6단계에 단독 SVG 제약(`<svg>` 안 스타일·system font stack·외부 자산 0), `/harness-ship` 6단계에 "PR 본문에 SVG 링크"(PR head 브랜치의 파일 URL). 뷰 SVG에는 script 뷰어 예외가 없다.
  - **미검증**: GitLab self-managed·Obsidian에서의 `.svg` 렌더 실측, PR/MR 본문의 저장소 상대 경로 해석.
- **구현 전 사람 검토 게이트 — 새 task plan의 첫 단계가 `- [ ] [사람] spec 검토 승인 — <user>`다** (task `human-review-gate`, 회고 A5·결정 A5-2). 사이클 S2 "개발자 확인"을 plan 체크박스로 남긴다. 새 meta 필드·Done evidence 키는 없다 — plan.md가 곧 상태다.
  - **기본 동작 변경**: `harness-team task <새 이름>`이 이 단계를 `## 단계` 맨 위에 넣고 `review gate:` 줄을 출력한다. 켜지 않으면 `done` 가드가 미완 체크박스로 막는다(늦은 안전망). `task <새 이름> --no-review-gate`면 넣지 않는다(값은 받지 않는다 — `--no-review-gate=false`는 거부). 기존 task·`activated:`·`reopened:`는 그대로다(소급 없음). 기존 task에 `--no-review-gate`를 주면 거부한다(exit 1, 아무것도 쓰지 않음).
  - 규범(`/harness-task` 게이트 절): 에이전트는 사용자가 그 spec을 명시적으로 승인한 뒤에만 `[x]`로 켜고 artifact `## 결과`에 `- 검토 승인: <날짜> · 슬라이드 <경로|없음>`을 남긴다. 승인 전에는 task 문서 밖 파일을 고치지 않는다. 생성 시 질문은 다이어그램과 한 번(multiSelect, "게이트 빼기")으로 묻는다. 커밋·쓰기 차단은 없다.
  - `/harness-loop`: 다음 미완 단계가 `[사람]` 단계면 진입하지 않고, 도중에 닿으면 "승인 필요"로 멈춘다. Dev는 `[사람]` 단계를 구현하지 않고 오케스트레이터도 켜지 않는다.
  - `/harness-interview` 6번 인계: "plan 작성 → 사람 검토 승인 → 구현". plan writer는 게이트 단계를 지우지 않고 맨 위에 둔다.
  - `pr-check`는 게이트 줄(미완·완료)을 뺀 본문으로 "비어 있음"·"템플릿 그대로"를 판정한다 — 손대지 않은 plan이 게이트 줄 때문에 통과하지 않는다.
  - **Fixed**: 기존 task 거부 안내(`--reviewer`·`--no-review-gate`)의 재실행 명령이 `--member`로 고른 task면 `--member <user>`를 싣는다 — 기본 user의 동명 task로 새지 않는다.
  - 옛 CLI는 이 줄을 평범한 체크박스로 본다 — 팀 최소 버전 요구는 없다.
- **`harness-team brief` — 구현 전 검토용 슬라이드를 spec에서만 뽑는다** (task `task-brief`, 회고 A3·결정 A3-1). 활성 task spec의 `## 목적`·`## 범위`·`## 원천 검토`의 `### 발견`·`## 설계`·`## Ontology` 절(`###` 하위 절마다 한 장), 열린 항목, 선언돼 있으면 Done evidence `scenarios`를 **그대로** 렌더해 `<name>-brief.html`을 쓴다(매번 덮어쓰는 생성물·비-SSOT).
  - **새 사실 0**: 에이전트가 쓰지 않는 결정론 렌더러이고 장식 글자(슬라이드 번호·라벨·생성 시각)가 없다 — 렌더 결과의 텍스트는 모두 spec 원문의 부분 문자열이다. 출처 표지는 spec 절 제목 그대로다. 같은 spec이면 같은 바이트다. 템플릿 안내 문단과 줄머리 HTML 주석(주석 처리된 Done evidence 예시)은 렌더하지 않는다.
  - 열린 항목은 목록 항목에 맨 글자로 붙은 `(open)`·`(open → <대상>)`·`(unresolved)`·`(ask:<역할>)`·`(asked:<역할> …)`·`(answered …)`를 spec 어디서든 모은다(백틱 안은 언급이라 제외).
  - 산출물: script 0·외부 자산 0·system font stack·CSS scroll-snap 한 파일. 마크다운은 문단·목록·굵게·인라인 코드·표·코드 펜스·제목만 렌더하고 링크·이미지는 글자 그대로다. `--stage`는 `spec`만 받는다(`ship`은 후속).
  - 브리프는 검토한 시점의 스냅샷으로 task 문서와 함께 커밋한다 — 미추적으로 두면 `done`의 미커밋 가드가 막는다.
  - 열람은 로컬 브라우저다 — Obsidian은 `.html`을 네이티브로 열지 않는다. 슬래시 명령은 없고 `/harness-task`의 구현 전 사람 검토 게이트 절이 spec을 보여 줄 때 부르며, 그 경로가 artifact `- 검토 승인: … · 슬라이드 <경로>` 칸에 들어간다. `clean`은 다른 task 폴더의 `<task>-brief.html`(그 확장자만)도 보호한다. 새 task 이름으로 `brief`는 쓸 수 없다(명령 이름).

### Changed

- **spec 외부 질의 마커 — 다른 역할에 묻는 질문의 상태를 적는다** (task `spec-ask-markers`, 설계 A4-1·A4-2). `- (ask:<역할>) <질문>` → `- (asked:<역할> <YYYY-MM-DD> <링크>) …` → `- (answered <링크>) …` 순으로 상태를 적고, 답을 spec에 반영하면 마커를 지운다. 상태 전이는 사람이 적는다.
  - **세 상태 모두 `/harness-interview` 게이트를 통과하지 못한다** — 열린 질문 검사(spec 전체)와 R1 검사 ② 둘 다. 역할은 이월 대상이 아니다. `(open → ask:<역할>)`·`(open → <역할>)`은 이월로 세지 않는다. 기존 `(open)`·`(open → <대상>)`의 뜻은 그대로다.
  - `/harness-spec` 6단계는 끝에 남은 마커를 역할별로 묶어 보인다. 프로젝트가 정한 질의 게시용 rule·skill이 있으면 실행을 제안만 한다. 하네스는 아무 데도 게시하지 않고, handler 발견 장치나 설정 키를 두지 않는다.
  - 새 task의 spec 템플릿 안내문에 마커 문법을 더했다. src 파서는 없다. 문서 문구가 계약이고 pin 테스트가 지킨다.
  - **소비자 조치**: 설치된 `docs/README.md`는 자동으로 갱신되지 않는다. 규약 줄을 손으로 고친다(`templates/docs/README.md` 참고).

## [0.56.0] - 2026-11-18

### Added

- **`harness-team clean [<name>] [--base <ref>] [--yes]` — task 를 시작 전 상태로 되돌린다** (task `task-clean`). 방향이 틀렸거나 결과가 마음에 들지 않을 때 `done` 전에 쓴다. 상태(`dropped` 등)를 남기지 않는다.
  - 기본은 dry-run(시작점·버릴 커밋·버릴 미커밋 목록). `--yes`는 작업 트리 전체(untracked 포함, ignored 제외)를 `refs/harness/trash/<user>/<task>/<ts>`에 백업한 뒤(둘째 부모 = 인덱스) `reset --hard`하고 백업 시점의 untracked 파일만 지우고 활성 포인터를 비운다. ignored 파일은 지우지 않는다. 복구 명령을 출력한다.
  - 기본 브랜치·detached HEAD·`done`된 task·다른 task 폴더가 섞인 범위에서는 거부한다. 원격(push 된 브랜치·MR)에는 쓰지 않고 정리 명령만 안내한다.
  - 에이전트는 dry-run 목록을 사용자에게 보여 주고 명시적 승인 뒤에만 `--yes`를 붙인다(`commands/harness-task.md`).
- **task meta 에 `baseSha`(생성 시점 HEAD)를 기록한다** — `clean`의 시작점. 생성 때 1회만 쓰고 재활성화·reopen 은 바꾸지 않는다. 키가 없는 구 task 는 기본 브랜치와의 merge-base 로 대신한다.

## [0.55.0] - 2026-11-16

### Added

- **`done` 보장 범위 줄에 정보 항목을 더했다** (task `notebooklm-review-followups`). 줄 끝에 `정보: 리뷰 증거 있음|없음 · 커밋 게이트 .harness/gates.json 있음|없음`을 붙인다. 리뷰를 선언하지 않은 task가 증거 없이 닫히는 것과, 커밋 게이트가 없어 테스트가 어디서도 돌지 않는 것을 종결 시점에 보인다. 차단하지 않는다.
- **규범 준수 eval 4건을 추가했다**(`evals/50`–`53`). 스킬 라우팅이 아니라 AGENTS 규범(task-gate 질문, plan 선체크 금지, 완료 보고 4항목, PR 전 리뷰 기록) 준수를 잰다. 첫 기준선에서 50번(task-gate)이 0/3이었다.

### Changed

- `commands/harness-retro.md`가 retro를 `done` 전에 실행하라고 안내한다. `done`이 활성 task를 해제해 이후 retro는 실패한다.
- README의 슬래시 명령 개수를 실제 21개로 고쳤다(25개·19개로 적혀 있었다).

- **BREAKING: post-commit 훅이 추적 파일을 쓰지 않는다** (task `handoff-no-sweep`, D11 정정). 커밋 직후 트리가 깨끗해서 handoff만 담는 커밋이 생기지 않는다. 훅은 gitignore된 `<user>-handoff.md`만 렌더하고, 그 파일이 추적 중이거나 무시 줄이 없는 저장소에서는 그것도 쓰지 않는다.
  - **D11의 필수 문서가 spec·plan·artifact로 줄었다.** `pr-check`는 `<name>-handoff.md`를 요구하지 않는다. `task`는 파일을 계속 만들고, 이제 직접 쓰는 선택 메모다.
  - **`done`은 handoff에 완료 마커를 쓰지 않는다.** 완료 표지는 `meta.json`의 `status`·`closedAt`이다. meta 없는 옛 task의 마커는 계속 읽는다.
  - **미커밋 task handoff는 `done`과 scope 판정에서 계속 뺀다.** 옛 CLI의 훅이 쓰는 동안 막으면 handoff 단독 커밋을 강요하기 때문이다. 옛 훅을 쓰는 설치가 없다고 판단되면 지운다.
  - `<user>-handoff.md`의 Full Context 포인터는 plan을 가리킨다.
  - **소비자 조치**: PATH의 `harness-team`(마켓플레이스 clone)도 함께 갱신한다. 옛 CLI의 훅은 task handoff를 계속 더럽힌다. `init --yes`로 `AGENTS.md`를 갱신한다. 설치된 `docs/README.md`의 handoff 설명은 자동으로 바뀌지 않으니 손으로 고친다.

- **`--stack`·`--scope` 값 검증을 파서로 옮겼다.** 플래그 이름에 묶인 `FLAG_CHOICES`가 검사하므로 커맨드에 복제해도 가드가 따라간다. `review --scope <오타>`는 이제 exit 1과 오류 패킷 대신 다른 플래그 오류처럼 exit 2와 stderr 안내를 낸다. `--json`이어도 envelope은 나오지 않는다.

### Fixed

- **task-gate와 R3 설명을 결정 로그에 맞췄다.** 모든 파일 변경은 규모와 무관하게 task로 진행하며, task 없이 진행은 파일을 바꾸지 않는 질문·탐색·리뷰에만 쓴다. R3는 PR 전 권장이고 spec의 `review: required` 선언 시 `done`에서 강제한다.

- **0.54.0 소비자 조치 보충: 설치된 `docs/README.md`는 손으로 고친다.** `migrate`와 `init --yes`는 이미 있는 이 파일을 갱신하지 않아, 없어진 `harness-team context init|check` 안내가 남는다. 프로젝트 내용을 덧붙이지 않았다면 파일을 지우고 `init --yes`를 다시 돌리면 새 판을 받는다. 덧붙였다면 Context Card 언급만 지운다. `doctor`는 이 잔여 안내를 경고하지 않는다.

## [0.54.0] - 2026-11-05

### Removed
- **BREAKING: Task Context Card(TCC)를 폐지했다** (task `tcc-removal`, 하위 시스템 감사 후보 E). `harness-team context init|check` 명령과 `<name>-context.md` 생성이 사라진다.
  손으로 유지하는 캐시인데 재개에 쓰였다는 직접 증거가 없었고(재개 실사례 2건, 표본이 작다), 훅이 설치된 최대 소비자에서도 카드 68장 중 38장이 빈 채였다.
  기존 `-context.md` 파일은 지우지 않는다. 읽는 코드만 없어진다. `AGENTS.md`의 TCC·JIT retrieval 절도 함께 지워 매 세션 로드량이 1,424 B 줄었다.
  **소비자 조치**: `harness-team migrate`로 스킬을, `init --yes`로 `AGENTS.md`를 갱신한다. 그 전까지 옛 `AGENTS.md`는 없어진 `context` 명령을 안내한다.

### Changed
- **SessionStart가 plan의 첫 미완 단계를 주입한다.** 카드 대신 `[harness] 현재 단계: <줄>` 한 줄이 breadcrumb 뒤에 온다. 미완 단계가 없거나 plan을 읽을 수 없으면 breadcrumb만 나온다.
- **재현 가능한 실패 기록이 artifact로 옮겨졌다** (D12 정정). `fix-bug`·`new-feature` 스킬이 failure capsule 대신 artifact `## Failures`의 `### F-NNN`을 안내한다. 해소돼도 지우지 않고 `Resolved:`를 붙이며, 3개 상한은 없다.

### Fixed
- **`docs:generate`의 파일 인벤토리가 `git add` 순서에 따라 달라지지 않는다.** 인벤토리는 `git ls-files`(index) 기준이었다. 그래서 새 파일을
  `git add` 전에 생성하면 표에서 빠졌고, 지운 파일은 index에 남은 동안 계속 나왔다. 어느 쪽이든 CI의 `docs:check`만 깨졌다.
  이제 기준은 `git add -A`가 스테이징할 트리다. ignored 파일은 그대로 빠진다. CI 결과는 같다. sparse 체크아웃과 gitlink는 지원 범위 밖이다. 저장소 전용이며 소비자 영향은 없다.
  `MAINTAINING.md`의 eager 실측 수치는 낡아서 지우고 측정 명령만 남겼다.

## [0.53.0] - 2026-11-04

### Changed
- **`/verify` 스킬이 커밋 게이트 목록을 정본으로 읽는다** (task `verify-gates-source`, 하위 시스템 감사 후보 A). 종전 `/verify`는 AGENTS.md `## 명령`의 typecheck·lint·test 세 줄만 읽었는데, 그 줄은 package.json 스크립트에서만 나오고 커밋 게이트(`.harness/gates.json`)는 프리셋 규칙에서 나와 둘이 갈렸다 — Python은 `## 명령` 세 줄이 늘 `(configure)`라 `/verify`가 "미설정"으로 건너뛰는데 게이트는 pytest·ruff를 돌렸다. 이제 `.harness/gates.json`이 있으면 `commit`의 명령(객체 형식이면 모든 workspace 목록을 중복 없이)을 저장소 루트에서 **전부** 실행해 명령마다 ✅/❌로 보고한다 — 첫 실패에서 멈추지 않는다. 파일이 깨졌거나 형식이 틀리면 "설정 오류"로 보고하고 `## 명령`으로 내려가지 않는다(게이트와 같은 원칙). gates.json이 없을 때만 종전처럼 `## 명령`을 쓴다. 실패가 있으면 코드를 고치기 전에 `harness-team stack --json`의 `installTrace`를 보라는 안내가 붙는다. `harness-team gate commit`을 그대로 부르지 않은 이유: workspace 객체 형식은 바뀐 파일이 없으면 아무것도 돌리지 않고, 첫 실패에서 멈춘다. AGENTS.md는 바뀌지 않는다(eager 0 B). **소비자 영향:** `harness-team migrate`의 템플릿 refresh가 갱신한다 — 직전 판을 stock으로 등록했으므로(`KNOWN_STOCK_TEMPLATE_SHA256`) 손대지 않은 설치본만 바뀌고, 고친 설치본은 "looks customized" 경고만 받는다. 플러그인 갱신만으로는 닿지 않는다.

### Added
- **커밋 게이트가 실패하면 설치 흔적이 없는지 알린다** (task `gate-fail-cause`, 하위 시스템 감사 후보 C). 2026-10-11 `heliosent-profile` 워크트리의 tsc 실패는 원인이 `node_modules` 부재였지만, 차단 메시지는 `커밋 게이트 실패: <cmd> (exit N)`뿐이라 코드 결함처럼 보였다. "코드 탓 전에 `stack`의 `installTrace`를 본다"는 안내는 lazy 스킬에만 있어 훅이 막는 순간에는 로드되지 않는다. 이제 게이트 명령이 실패했을 때 `stack`과 같은 판정(0.52.0 `installTrace`)이 `absent`면 차단 메시지 끝에 `ℹ️ 환경 원인일 수 있습니다 — <lockfile>은 있는데 설치 흔적(<trace>)이 없습니다. 코드를 고치기 전에 <bootstrap>로 준비하세요.` 한 줄이 붙는다(bootstrap 명령을 모르면 "저장소의 설치 방법"). 흔적이 있거나 판정 규칙이 없으면 붙지 않고, 단서 계산이 실패해도 종전 메시지 그대로다. 판정·exit code는 바뀌지 않고, 명령을 찾지 못한 127 설정 오류 분기는 대상이 아니다. 오탐 범위는 `installTrace`와 같다(npm 의존성이 전부 optional이면 설치 뒤에도 단서가 붙는다). **소비자 영향:** 플러그인 갱신만으로 닿는다(CLI 코드). init·migrate는 필요 없다.

### Security
- **리뷰어 allow `Bash(codex:*)` 제거** (task `codex-allow-scope`, 하위 시스템 감사 후보 B). 템플릿 `.claude/settings.json`의 이 항목은 codex의 **모든** 인수를 승인 없이 허용했다 — `--sandbox danger-full-access`·`--dangerously-bypass-approvals-and-sandbox`·`--dangerously-bypass-hook-trust` 포함. D2의 "리뷰어 read-only"와 어긋난다. Claude Code의 Bash 규칙은 명령 전체를 매칭하고 `*`가 어떤 텍스트든 대신하므로(공식 permissions 문서) `Bash(codex exec --sandbox read-only *)`로 좁혀도 뒤에 붙는 위험 플래그는 통과한다 — 그래서 좁히지 않고 뺐다. 하네스의 리뷰는 `harness-team review codex`가 node에서 codex를 직접 실행하므로 이 allow가 필요 없다. 에이전트가 `codex`를 Bash로 직접 부르면 이제 승인을 묻는다. AGENTS.md 역할 표의 Codex 호출 방식도 `Bash: codex exec --sandbox read-only`에서 `harness-team review codex`로 바꿨다(eager −11 B). **소비자 영향:** settings 배열은 합집합으로 병합돼 `init`으로는 지워지지 않는다 — `harness-team migrate`가 `permissions.allow`에서 **정확히 `Bash(codex:*)` 문자열 하나만** 확인 후 지운다(다른 codex 규칙은 사용자 것이라 남긴다). 역할 표는 `roles` 관리 절이라 `harness-team init --yes`로 갱신된다(편집한 절은 init도 건너뛴다).

## [0.52.0] - 2026-11-03

### Added
- **`harness-team stack`·doctor가 저장소가 답하지 못한 환경 질문을 알린다** (task `env-blank-q1q4`, D12 정정 역할 ① 빈칸 보고). D12 정정은 Q1–Q4의 정본을 저장소의 기계 판독 선언으로 정했지만, 어느 선언이 답했고 어느 질문이 비었는지 알려 주는 곳이 없었다. 이제 `stack` envelope 최상위 `declarations`가 질문마다 `{ question, state: 'declared' | 'blank', paths }` 또는 `null`(묻지 않음)을 싣는다 — Q1 런타임 버전(`.nvmrc`·`.node-version`·`.tool-versions`·`mise.toml`·`engines.node`·`devEngines.runtime`·`volta.node`, Python은 `.python-version`·`requires-python` 등), Q2 lockfile, Q3 서비스·환경 변수 계약 파일(compose·devcontainer·`.env.example`, **존재만** 보고 읽지 않는다), Q4 bootstrap(pm의 lockfile bootstrap 규칙 또는 `setup`·`bootstrap` 스크립트, `script/bootstrap`·`bin/setup`). 답한 질문은 선언 파일의 **경로만** 가리키고 내용은 옮기지 않는다. 요약에는 `환경 선언: Q1 .nvmrc, Q2 빈칸, Q4 빈칸` 축 하나가 붙는다. doctor는 빈칸이 있으면 `env declarations` warning(후보 파일과 함께, fail 아님·exit 0), 없으면 pass 줄에 경로를 적는다. 묻지 않는 경우: Q2·Q4는 매니페스트가 비어 있지 않은 의존성 목록을 선언했을 때만(의존성 0개·빈 `{}`·빈 `dependencies = [...]`인 저장소는 묻지 않는다 — 이 저장소 포함. pyproject는 텍스트로 보므로 흔치 않은 표기는 놓친다), Q3는 서비스가 필요한지 선언으로 알 수 없어 빈칸으로 보고하지 않는다, go·generic은 묻지 않는다(`declarations: null`). Q1은 런타임 **버전** 선언만 보고 시스템 도구는 범위 밖이다. 선언 내용 대조(`.nvmrc` 대 `engines`, 선언 대 실제 런타임)와 lockfile 미추적은 판정하지 않는다. 규칙은 프리셋 `env.declare`에만 있고, `holds()`에 JSON 키(중첩 가능)가 비어 있지 않은지 보는 조건 `nonEmptyKey: [file, ...keys]`가 더해졌다. Python `requirements.txt`는 해시·pip-compile·uv 생성 헤더가 있을 때만 lockfile로 센다. **소비자 영향:** `stack`의 `status`·`next_actions`는 바뀌지 않는다(필드·축만 더해진다). **doctor는 런타임 버전 선언이 없는 저장소 대부분에서 새 warning을 낸다** — init 직후에도 `.nvmrc`·`engines`가 없으면 doctor `status`가 `success`가 아니라 `warning`이다. 추측해 선언 파일을 만들지 말고 팀이 정한다(D12 "요구하지 않는 것"). AGENTS.md 관리 절은 바뀌지 않아 init 재실행은 필요 없다.
- **`harness-team stack`이 lockfile이 선언한 의존성 설치 흔적을 보고한다** (task `env-state-q5`, D12 정정 Q5 "지금 준비됐는가"의 설치 축 하나). 2026-10-11 `heliosent-profile` 워크트리에는 lockfile이 있고 `node_modules`가 없어 커밋 게이트 tsc가 실패했는데, 에이전트는 환경이 준비되지 않았다는 것을 몰랐다. 이제 envelope 최상위 `installTrace`가 `{ state: 'present' | 'absent', lockfile, trace }`를 싣고(판정 규칙이 없으면 `null`), 요약에 `설치 흔적: 있음|없음 (package-lock.json → node_modules)` 축이 붙는다. 흔적이 없으면 `status: warning`(exit 0)과 함께 `next_actions`가 bootstrap 명령(`npm ci`·`pnpm install --frozen-lockfile`·`yarn install --immutable|--frozen-lockfile`·`bun install --frozen-lockfile`·`uv sync --locked`)을 넘긴다 — 설치는 하지 않는다. 흔적은 관측이다: 있다고 lockfile과 일치한다는 뜻은 아니다. 규칙은 프리셋 `env.installTrace`(pm별 `{ when, trace }`)에만 있다. 판정하지 않는 경우: lockfile 없음(이 저장소 포함), 의존성 0개인 npm lockfile(npm은 이때 `node_modules`를 만들지 않는다 — 실측), poetry(venv가 저장소 밖), `bun.lockb`, npm lockfileVersion 1, workspace별 설치. 알려진 오탐: npm 의존성이 전부 현재 OS에서 빠지는 optional이면 설치 뒤에도 `absent`로 남는다. 런타임 버전 대조는 이번 범위가 아니다(spec D-1). **소비자 영향:** 기존 필드는 그대로이고 필드·축만 더해진다. 단 lockfile은 있고 설치 흔적이 없는 체크아웃에서는 `stack`의 `status`가 `success`에서 `warning`으로 바뀐다 — `status`로 분기하는 스크립트는 `installTrace`를 함께 본다. AGENTS.md 관리 절은 바뀌지 않아 init 재실행은 필요 없다.
- **`done`과 커밋 게이트의 통과 출력에 보장 범위 한 줄** (task `done-scope-line`). `done: <task>`는 "테스트가 통과했다"로 읽히기 쉬웠지만, 가드는 문서·커밋·(선언 시) 파일 변경만 본다. 이제 `done:` 다음 줄에 `보장 범위 — 확인: … | 확인 안 함: …`을 찍는다. 확인에는 이번 실행에서 실제로 돈 가드만 오고, 꺼진 증거는 선언값과 함께(`테스트 파일 변경(tests: optional)`), 테스트 실행 결과·리뷰 내용은 언제나 확인 안 함에 적힌다. 커밋 게이트는 통과하면 stdout `systemMessage`로 `gates.json` 선언 몇 개를 실행했는지와 "이 머신 환경 기준, 선언 밖 검사는 없음"을 알린다. 종전 통과 줄은 stderr라 exit 0 훅에서 화면에 보이지 않았다. 판정·exit code·기존 출력 줄은 그대로이고 줄만 더해진다. 커밋할 때마다 화면에 한 줄이 늘어난다.
- **AGENTS.md `stack` 관리 절 `## 명령`에 lockfile을 지키는 `bootstrap` 줄** (task `env-describe`). 종전 관리 절은 `install: npm install`처럼 lockfile을 무시하는 명령만 적어, 새 워크트리에서 에이전트가 재현 install 명령을 몰랐다(2026-10-11 `heliosent-profile` 커밋 게이트 tsc 실패). 이제 감지한 pm의 lockfile로 `npm ci`·`pnpm install --frozen-lockfile`·`yarn install --immutable`(berry)·`yarn install --frozen-lockfile`(classic)·`bun install --frozen-lockfile`·`uv sync --locked`·`poetry install`을 렌더하고, 모르면 `(configure)`로 둔다 — `bun.lockb`만 있으면 frozen 플래그가 그 파일을 검증하지 않으므로 `(configure)`다. 규칙은 프리셋 데이터(`templates/presets/*.json`의 `env`)에만 있다. `harness-team stack` 요약에도 `bootstrap:` 축이 붙는다. `install` 줄과 settings.json allowlist는 바뀌지 않는다. **소비자 영향:** 다음 doctor가 `AGENTS.md#stack` 관리 절을 낡음으로 보고한다 — `harness-team init`을 다시 돌리면 갱신된다(편집한 절은 init도 건너뛴다).
- **TCC failure capsule에 원인 범주 `Cause` 줄(권장)** (task `capsule-cause`, D12 실패 귀인 칸). capsule에는 신호·시도·가설·판별법·source만 있어 "환경이 준비 안 됨" 같은 실패를 코드 결함과 구분해 남길 자리가 없었다(2026-10-11 `heliosent-profile`: `node_modules` 없는 워크트리에서 게이트 tsc 실패). 이제 새 TCC의 capsule stub에 `- Cause (intent | context | environment | verification | state | unknown):`가 `Compact finding / current hypothesis:` 다음에 들어가고, fix-bug·new-feature 스킬이 기록 항목에 원인 범주와 그 뜻(의도·컨텍스트·환경·검증·상태, 모르면 `unknown`)을 적는다. AGENTS.md는 바꾸지 않았다 — 상시 로드 예산(AGENTS.md+CLAUDE.md 17500 B)을 넘기 때문이다. **권장일 뿐이다** — `context check`는 이 줄을 읽지 않고, 값 목록이 콜론 앞 라벨에 있어 빈 stub은 미해결 capsule로 세지 않는다. 새 TCC는 비공백 1행·75바이트 늘어난다. **소비자 영향:** 두 경로로 도달한다. (1) capsule 줄은 CLI 코드라 플러그인 갱신 후 **새로 만드는** TCC(`task <name>` 생성·`context init`)에만 들어가고, 기존 TCC는 그대로이며 그대로 유효하다. (2) 스킬 두 개는 `harness-team migrate`의 템플릿 refresh가 갱신한다 — 직전 판을 stock으로 등록했으므로(`KNOWN_STOCK_TEMPLATE_SHA256`) 손대지 않은 설치본만 바뀌고, 고친 설치본은 "looks customized" 경고만 받는다. 관리 절은 바뀌지 않아 `init` 재실행이 필요 없다.

### Fixed
- **Python 저장소의 패키지 매니저가 `pip`으로 고정되던 것** (task `env-describe`). `pyproject.toml`만 보면 pm=`pip`, install=`pip install`(인수 없는 `pip install`은 실행되지 않는다)이었다. 이제 `uv.lock`이면 `uv`·`uv sync`, `poetry.lock`이면 `poetry`·`poetry install`이고, 그 외에는 `pip`·`(configure)`다. **소비자 영향:** uv·poetry 저장소에서 커밋 게이트를 확정해 둔 경우 다음 doctor가 "패키지 매니저 pip → uv(poetry)" 드리프트를 한 번 보고한다 — Python 프리셋에는 pm별 명령이 없어 제안 자체는 같고, `harness-team gate suggest`로 다시 확정하면 사라진다.

### Changed
- **JS lockfile→패키지 매니저 판정을 프리셋 데이터로 옮겼다** (task `js-pm-preset`, D11·D12 미결 항목). `src/detect-stack.mjs`에 하드코딩돼 있던 `pnpm-lock.yaml`→pnpm·`yarn.lock`→yarn·`bun.lockb`/`bun.lock`→bun 판정이 이제 `templates/presets/node.json`의 `env.packageManager`(`{ when, id }`, 위에서 아래로 첫 매치)에 있고, 코드는 Python과 같은 `firstHolding()` 평가만 한다. lockfile이 없을 때 파싱된 `package.json`이면 npm이라는 기본값은 코드에 남는다 — `file` 조건은 손상된 `package.json`도 통과시켜 판정이 바뀌기 때문이다. **소비자 영향 없음:** 감지 순서·`packageManager`·`cmdInstall`·`stack --json`·AGENTS.md 관리 절·커밋 게이트 fingerprint가 그대로라 init·`gate suggest` 재실행이 필요 없다.
- **`done` 가드의 `tests` 증거 기본값을 `required`에서 `optional`로 내렸다** (task `done-tests-optional`, D11 정정). spec에 `## Done evidence`를 선언하지 않은 task는 이제 소스만 바뀌어도, 기존 테스트 파일을 지워도 `done`이 막지 않는다. 종전 기본값은 D11("강제는 PR의 task 문서 하나뿐")에 적히지 않은 두 번째 강제였고, 엄격도를 하네스 기본값으로 올리면 팀원의 자유도가 떨어진다. **종전 동작이 필요한 팀은 spec에 `{ "version": 1, "tests": "required" }`를 선언한다.** 허용값에 `optional`을 추가했고, `skip`은 같은 뜻으로 계속 받는다. 새 spec 템플릿의 주석과 예시도 이에 맞췄다. 이미 만들어 두고 채우지 않은 spec은 새 템플릿과 글자가 달라져 `pr-check`의 "템플릿 그대로" 판정에 걸리지 않는다.

## [0.51.2] - 2026-11-01

### Fixed
- **`harness-team stack`이 인프로세스 DB만 쓰는 프로젝트에도 `docker info`를 권하던 것** (task `stack-inprocess-docker`). `next_actions`는 ORM이나 DB 드라이버가 하나라도 감지되면 testcontainers 확인을 안내해, 0.51.1의 `/harness-inttest`("인프로세스 DB면 `docker info`를 건너뛴다")와 어긋났다. 이제 감지된 드라이버가 전부 인프로세스(`better-sqlite3`)면 docker 확인이 필요 없다고 안내한다. 서버형 드라이버(`pg`·`mysql2`·`mongodb`)가 하나라도 있거나 드라이버 없이 ORM만 감지되면 종전 안내를 유지한다. envelope 형태는 그대로다.

## [0.51.1] - 2026-11-01

### Fixed
- **슬래시 명령 문서 4개가 `claude plugin eval`에서 재현된 잘못된 동작을 지시하던 것** (#155, task `eval-defect-triage`). 새 eval 스위트(#156)의 WITH/WITHOUT 비교 응답 원문에서 확인한 결함만 고쳤다. 커맨드 문서만 바뀌어 소비자는 **플러그인 갱신만** 하면 된다.
  - **`/harness-interview`** — 모든 차원이 pass인데 "통과를 막지 않는" 질문을 덧붙였다(all-pass 응답 5회 중 3회). 이제 비차단 참고 질문도 질문으로 본다. 모순이나 정의되지 않은 경우가 보이면 그 차원을 fail로 고쳐 3번에서 묻고, 통과를 선언한 뒤에는 질문하지 않는다.
  - **`/harness-contrarian`** — 같은 문서의 외부 엔진 루브릭이 대화형 응답으로 샜다(eval 10 WITH 3/3이 심각도 라벨, W/OUT 0/3). 이제 대화형은 채점하지 않고(A1–A4 id·BLOCKER/MAJOR/MINOR·pass/fail 판정 없음), 대안 설계는 사용자가 반론을 받아들인 뒤 4번에서 제안한다.
  - **`/harness-simplifier`** — task 템플릿에 없는 "변경 예정 파일 목록"을 1단계가 전제해 "파일 단위로는 검토하지 못했다"고 보고했다(eval 11). 이제 `plan.md`와 `spec.md`를 읽고, 바뀔 파일은 spec `## 범위 (In / Out)`의 In과 plan 단계가 지목한 것으로 본다.
  - **`/harness-inttest`** — `AGENTS.md`가 "Docker·testcontainers는 쓰지 않는다"고 정했는데도 `docker info`를 실행했다(eval 41). 이제 testcontainers가 필요할 때만 실행한다. DB가 인프로세스(`node:sqlite`·SQLite 파일·pglite 등)이거나 Docker가 필요 없는 팀 전략이 있으면 건너뛰고 그 근거를 요약에 적는다. 팀 전략이 testcontainers면 건너뛰지 않는다.

## [0.51.0] - 2026-10-17

### Fixed
- **`release`가 `.claude/worktrees`까지 플러그인 캐시로 복사하던 것** (#152, 메인테이너 전용). 캐시 복사 필터가 `.git`·`node_modules`·`tests`·`scripts`·`docs/superpowers`만 빼서, 저장소 안의 git worktree(전체 체크아웃)가 버전별 캐시에 실렸다 — 0.50.0 resync에서 캐시가 약 110MB 불었고, iCloud 저장소에서는 내려받지 않은(evicted) 파일 하나에서 읽기가 막혀 복사가 50분 넘게 멈췄다. 이제 루트 기준 `.claude/worktrees`를 제외한다(나머지 `.claude/`는 그대로). 이미 불어난 캐시는 `cp`가 지우지 않으므로 해당 버전 캐시의 `.claude/worktrees`를 손으로 지운다.
- **done 가드가 삭제된 테스트 파일을 테스트 증거로 세던 것** (task `agent-failure-hardening`). `tests: required` 검사는 판정 창의 `git log --name-only` 경로만 읽어, 소스를 고치고 실패하던 테스트 파일을 지운 커밋도 "테스트 변경"으로 통과시켰다. 이제 `--name-status -M`으로 경로별 창 끝 상태를 접어, 삭제된 경로는 증거에서 빠지고 **창 이전부터 있던 테스트 파일이 창 끝에 삭제 상태면 `기존 테스트 파일이 삭제됨: …`으로 차단**한다(다른 테스트를 추가해도 차단). 앞 커밋에서 고치고 다음 커밋에서 지운 경우도 잡는다. 이름 변경(`git mv`)과 창 안에서 만들고 지운 파일은 삭제가 아니다. 의도한 삭제는 `done --force`로 닫고 사유를 artifact에 남긴다(meta `forcedIssues`가 감사 흔적). 한계: 지운 테스트와 내용이 50% 이상 같은 새 파일은 이름 변경으로 짝지어진다 — 제자리 assert 약화와 같은 부류라 아래 루브릭 행이 맡는다. 또 판정 창은 종전처럼 `git log --since`라 창 안에 병합된 **다른 PR의 테스트 삭제도 이 task를 막는다**(종전엔 그런 경로가 증거를 늘리기만 했다) — main에서 `done`할 때 드물게 걸리며, 그때는 `--force`와 사유 기록으로 닫는다.

### Added
- **testcritic 루브릭 3종에 "기존 테스트 후퇴 없음" BLOCKER** — `T7`·`C7`·`I7`: 기존 테스트의 삭제, `.skip`·`xit`·`xdescribe`·`@Disabled`·`@Ignore` 등 비활성화, 기대값 완화·assert 제거가 diff에 없어야 pass(의도한 삭제는 spec 근거 인용). 기존 1–6행 번호는 그대로다. 커맨드 문서 미러(`/harness-unittest`·`/harness-comptest`·`/harness-inttest`)도 같다.
- **`block-dangerous-bash.sh` — git 밖 위험 셸 명령 차단 훅** (Bash PreToolUse, jq 폴백 블록 공유). Claude Code의 Bash deny 규칙은 명령 문자열 매칭이라 `Bash(rm -rf *)`가 `rm -fr`·`rm -r -f`·`/bin/rm -rf`를 막지 못했고, `curl … | sh`와 `cp .env x`에는 규칙이 없었다. 재귀+강제 `rm`의 모든 철자, `find -delete`·`-exec rm`, `curl|wget … | sh`·`bash -c "$(curl …)"`·`bash <(curl …)`, `.env`·`.env.*`를 피연산자로 받는 `cp`·`mv`·`ln`·`rsync`·`scp`·`install`을 exit 2로 막는다 — `cp .env.example .env`도 막힌다. `cat .env`는 공식 문서상 `Read(./.env)` deny가 Bash의 `cat`·`head`·`tail`·`sed`·`tee`·리다이렉트에도 적용돼 다루지 않는다. 문자열 휴리스틱이라 `bash -c '…'`·스크립트 안 파일 접근은 못 보고, 따옴표 안의 `;`도 구분자로 봐 오탐(차단)한다(git 훅과 같은 fail-closed 수용 — 경계는 sandbox). settings에는 **별도 PreToolUse group**으로 걸어 기존 설치의 `init` 병합이 기존 Bash 훅을 중복시키지 않는다. **기존 설치는 `harness-team init`으로 받는다** — `migrate`는 없는 훅을 새로 깔지 않고, doctor는 이 훅이 없어도 optional로만 표시한다.
- **AGENTS.md 핵심 원칙 2줄** — 완료 보고 4요소(바뀐 파일, 실행한 명령과 결과, 검증하지 못한 것, 묻지 않고 내린 결정)와 차단 존중(훅·권한이 막은 행위를 다른 도구로 재시도하지 않고 보고). 훅이 걸리지 않는 Codex·Cursor에는 이 문장이 유일한 장치다. 관리 절이라 **기존 프로젝트는 `migrate`가 아니라 `init --yes`로 받는다**.
- **spec 템플릿 `## 범위 (In / Out)` 절** — 목적 다음에 이번 task가 바꾸는 것과 하지 않기로 한 것(이유 한 줄)을 쓴다. 새 task부터 적용되고 `/harness-spec`이 골격으로 채운다.

### Changed
- **`/harness-loop` "진전 없음"** — 실패 집합이 줄었어도 그 Dev 턴이 기존 테스트를 지우거나 skip·assert 약화로 줄였으면 진전이 아니라 멈춘다(판정: 그 턴의 `git diff HEAD`의 삭제된 테스트 파일·추가된 skip 표지·제거된 assert 줄). 멈춤 조건은 넷 그대로이고 횟수 상한은 여전히 두지 않는다.

## [0.50.0] - 2026-10-12

### Added
- **`harness-team wiki sources --all` — 소급 위키 컴파일 후보 목록** (task `wiki-sources-all`). 기본 브랜치에는 활성 task가 없어 인수 없는 `wiki sources`가 "활성 task 없음"으로 끝났고, `list`는 done·컴파일 여부를 보이지 않아 이미 done 된 task를 소급 컴파일하려면 하나씩 지정해야 했다. `--all`은 task 전체를 라벨순으로 훑어 task마다 컴파일 가능·이미 컴파일됨(파일)·막힘(사유)을 보인다 — 판정은 단일 task 조회와 같은 함수다. 목록은 exit 0(대상 0건도), `--json`은 `tasks` 배열에 `{ task, task_status, state, compiled, blockers }`를 담는다. 읽기 전용이며 대상·`--pr`과 함께 쓰면 usage 오류다. 인수 없는 형태는 종전대로 활성 task이고 없으면 exit 1이다 — 그 오류의 `retry:`는 이제 대상 지정만 권하고(`task <name>` 활성화는 done task를 다시 열었다) `alternatives:`에 `--all`을 싣는다.

## [0.49.4] - 2026-10-11

### Fixed
- **`diff-failed` 오류의 원인 문장이 git의 실패 사유 대신 명령줄을 싣던 것** (task `followups-22-23`). `harness-team review`·`scope`·`pr-check`는 diff 계산 실패를 `Command failed: git -C <절대경로> diff --stat <base>...HEAD`로 알려 사유가 잘리고 저장소 절대경로가 envelope에 실렸다. 이제 git이 stderr에 남긴 실패 사유 줄(예: `fatal: <base>...HEAD: no merge base` — 커밋 없는 HEAD처럼 뒤에 사용법 안내가 붙어도 사유 줄)을 싣는다. 접두 `diff 계산 실패:`·retry·exit code·envelope 형태는 그대로다.
- **pre-push 훅이 기본 브랜치와 무관한 히스토리의 브랜치를 push하면 스택 트레이스로 죽던 것** (task `followups-22-23`). 관련 브랜치를 체크아웃한 채 gh-pages 같은 orphan 브랜치를 push하면 오류 패킷 없이 exit 1 했다. 그런 브랜치는 기본 브랜치로 PR을 열 수 없으므로 이제 기본 브랜치 push처럼 검사하지 않고 통과시킨다 — 같은 push의 관련 브랜치는 그대로 검사한다. 수동 `pr-check`는 바뀌지 않는다.

## [0.49.3] - 2026-10-11

### Fixed
- **scope 오류의 `retry:` 안내가 원인과 어긋나던 것** (task `review-retry-hint`). `harness-team review`·`harness-team scope`는 scope를 결정하지 못하면 원인과 무관하게 한 문장을 안내해, `--scope worktree --base <없는 ref>`에 이미 준 `--scope worktree`를 다시 권했다(따라 해도 같은 오류). 이제 원인 종류로 고른다 — 없는 `--base`는 존재하는 `--base <ref>`만, git 저장소 아님은 `--scope worktree`만, diff 계산 실패(merge-base 없음)는 HEAD와 공통 조상이 있는 `--base` 또는 `--scope worktree`를 안내하고, 기본 base 판정 실패는 종전 문장 그대로다. 원인 문자열·exit code·envelope 형태는 그대로다.
- **`scope` 오류의 `alternatives`와 `pr-check` base 오류의 `retry:`가 원인과 어긋나던 것** (task `scope-error-hints`). `harness-team scope`는 모든 오류에 기본 브랜치 설정 확인(`git remote -v`·`symbolic-ref`)을 대안으로 냈고, `harness-team pr-check`는 없는 `--base`·git 저장소 아님·merge-base 없음에도 `git remote set-head origin -a`를 권했다. 이제 둘 다 원인 종류로 고른다 — 원격 설정 확인·set-head는 기본 base 판정 실패에만 남고, `scope`의 나머지 종류는 대안 줄을 내지 않는다. `pr-check`는 없는 `--base`면 존재하는 ref를, git 저장소 아님이면 저장소 안에서(또는 `--target`) 실행을, merge-base 없음이면 HEAD와 공통 조상이 있는 `--base`를 안내한다. pre-push 훅이 무관한 히스토리(gh-pages 같은 orphan 브랜치)를 체크아웃한 채 막히면 공통 조상이 있는 브랜치를 체크아웃한 뒤 다시 push하라고 안내한다. 원인 문자열·exit code·차단 여부·envelope 형태는 그대로다.

## [0.49.2] - 2026-10-11

### Fixed
- **worktree scope 리뷰가 이미 커밋된 브랜치 변경을 보지 않던 것** (task `review-scope-committed`). 하네스 기록 파일 밖의 미커밋 편집이 하나라도 있으면
  `--scope` 없는 `harness-team review`는 worktree scope를 고르는데, 프롬프트가 "working tree changes"만 가리켜 리뷰어는 HEAD 대비 미커밋만 봤다 —
  구현을 커밋한 뒤 문서를 손보다 돌린 R2·adversarial이 커밋된 구현을 통째로 놓친 채 증거로 기록됐다. 이제 worktree는 **base와의 merge-base 대비
  작업 트리 전체**(이후 커밋 + 미커밋 + untracked)이고, CLI가 merge-base sha를 계산해 프롬프트에 넣는다. `meta.reviews[]` 항목은 git scope일 때
  `base`·`mergeBase`를 함께 남긴다(`mergeBase`..`tip`이 리뷰 범위의 사후 증명). base를 판정하지 못하면 실패하지 않고 종전 의미(미커밋만)로 내려가
  경고하고 `base: null`·`mergeBase: null`로 기록한다 — 명시 `--base`가 틀린 것만 error다. 두 키가 없는 과거 worktree 기록은 미커밋만 본 것으로 읽되
  증거 자격은 그대로다(소급 없음). `harness-team scope`도 worktree에 `base`·`mergeBase`를 보고하고, `/harness-ship`은 그 기준으로 변경을 읽고
  shipcheck에 `--base`를 넘긴다. 미커밋만 리뷰하려면 `--base HEAD`.

## [0.49.1] - 2026-10-11

### Fixed
- **커밋 직후의 리뷰가 handoff만 보던 것, 이어 돌린 리뷰가 앞 리뷰의 기록만 보던 것** (task `review-scope-handoff`). `--scope` 없는 `harness-team review`(R2 `--framing scenario`·adversarial·testcritic 포함)와
  `harness-team scope`는 트리가 dirty면 worktree scope를 고르는데, post-commit 훅이 커밋마다 활성 task의 handoff를 다시 써 트리가 늘 dirty였다 —
  그래서 구현 diff 대신 handoff 한 파일을 리뷰했다. `review` 자신도 성공마다 artifact·meta를 써서, 커밋 없이 R2 → R3를 이어 돌리면 두 번째가 다시 worktree였다.
  이제 scope 판정은 하네스가 스스로 쓴 활성 task의 기록 파일(`<name>-handoff.md`·`<user>-handoff.md`·`<name>-artifact.md`·`<name>-meta.json`)을
  dirty에서 빼고, 바뀐 것이 그것뿐이면 base 대비 diff를 리뷰한다. artifact를 손으로만 고친 상태도 diff로 간다(diff는 커밋된 코드를 본다). 그 밖의 변경이 하나라도 있으면 종전대로 worktree, 명시 `--scope`는 그대로다.
  기본 브랜치에서 handoff만 바뀐 상태는 이제 "리뷰할 것 없음"이다.

## [0.49.0] - 2026-10-10

### Changed
- **PR 없는 저장소에서도 위키 컴파일이 돈다** (task `wiki-commit-provenance`). `harness-team wiki sources`가 들여온 커밋 메시지에서 PR 번호를 못 찾으면
  `no-pr` 막힘 대신 커밋 출처 마커(`pr=` 키 없음 — `<!-- harness:wiki task=… commit=… author=… at=… -->`)를 낸다. 이때 `commit=`은 task 폴더를
  마지막으로 건드린 커밋(종결 커밋)이다 — PR 출처는 종전대로 들여온 커밋이다. 텍스트 출력에 `note:` 한 줄,
  JSON `summary`에 "PR 없음 — 커밋 출처"가 붙고 `/harness-wiki`는 보고에 그 사실을 밝힌다. 우선순위는 `--pr <N>` > 커밋 메시지 > 커밋 출처이고,
  PR 번호가 있는 경로의 마커는 바이트 그대로다. 멱등 키는 `task=`라 나중에 `--pr`로 재컴파일해도 같은 단락을 교체한다 — C2b 삭제 게이트(`compiled`)가
  PR 없는 저장소에서도 열릴 수 있다. 막힘은 `not-done`·`no-commit`·`shallow-history` 셋이 남는다.

## [0.48.0] - 2026-10-09

### Changed
- **원장이 폴더 없는 done task를 기억한다** (task `task-folder-removal`, cycle §6 C2a — 비파괴). `summary --write`는 task 디렉터리가 없는 task의
  `✅ done` 원장 행을 그대로 이어받는다(상태·⚠️·생성일·Area). 원장 행 파서는 `parseSummaryRows` 하나로 모였다. migrate는 종전대로 폴더 있는 task만 본다.
  done-on-main nudge와 `list --remote`는 원격에 task 폴더가 없으면 default ref 원장의 done 행으로 판정한다 — 폴더가 지워진 경우에만 nudge가
  "새 이름으로 이어간다"고 안내한다. 지금은 모든 done 행에 폴더가 있으므로 동작이 바뀌지 않는다. 폴더 삭제는 후속 C2b다.
- **종결된 task 이름의 재사용 거부** (task `task-folder-removal`). 원장에 `✅ done`이고 폴더가 없는 `<user>/<name>`으로 `task <name>`을 실행하면
  만들지 않고 exit 1. 폴더가 있으면 종전대로 reopen한다.

## [0.47.0] - 2026-10-07

### Added
- **R1 원천 문서 검토** (task `r1-source-review`, #132, cycle §4-1·§6 묶음 A2). spec 템플릿에 `## 원천 검토 (R1)` 절(`### 원천`·`### 발견`)이
  `## 목적 / 요구사항` 다음에 생긴다. `/harness-interview`가 채점 전에 원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·모순을
  `(unresolved)`, 누락을 `(open)`으로 기록하고, 사용자 결정(`→ 결정:`)과 재대조 뒤 `- 검토 완료: <날짜>`로 닫는다. 원천이 없으면 `- 없음 — <사유>`.
  6단계 통과 선언은 R1 기록이 없거나, R1 절에 미해결 발견이 있거나, spec 어디든 `(unresolved)` 항목이 남으면 하지 않는다 —
  `/harness-spec`이 이미 표기하던 소스 충돌 `(unresolved)`를 읽는 게이트가 처음 생긴다. 기계 차단은 없다(D11 — 강제는 PR 4문서뿐).
  `/harness-spec`은 수집한 원천 위치를 R1 절에도 적는다. 원천 위치는 프로젝트 데이터라 하네스가 정하지 않는다.
  기존 task의 spec은 그대로 두며, interview가 절이 없으면 만들어 채운다. 외부 엔진 프레이밍(`--framing sourcecheck`)은 보류했다 —
  read-only 엔진은 Confluence·Figma MCP에 닿지 않고, `meta.reviews`는 Plan 전 게이트가 되지 못한다.
- **R2 시나리오 ↔ 증거 대조** (task `r2-scenario-evidence`, #133, cycle §4-1b·§6 묶음 A1, 옵트인). spec `## Done evidence` JSON에
  `scenarios` 배열(`id`·`given`·`when`·`then`·`test`·`cmd`)을 선언해 수용 기준을 Given/When/Then으로 쓰고 시나리오마다 증거를 잇는다.
  - 1행(증거 연결): 키가 빠지거나 비었거나 id가 겹치면 선언 invalid → `done`이 막힌다.
  - 2행(exit 0): 새 하위 명령 `harness-team scenario check`가 각 `cmd`를 `/bin/sh -c`로 실행한다(같은 명령은 1회). 출력 계약은
    `boundary check`와 같다(`not-configured`·`pass (N checked)`·`failed` + `failure:` 줄, 실패 시 exit 2).
  - 3·4행(루브릭): 새 검증 프레이밍 `harness-team review <engine> --framing scenario`(kind `<engine>-scenario`) — 증거가 Then을 실제로
    검증하는가, spec 밖 동작이 없는가. exit 0은 필요조건일 뿐이라(이름 필터 0건 매치도 exit 0) 3행이 그 틈을 본다.
  - 시나리오를 선언한 task에서 `verify: required`는 `-scenario` kind만 검증 증거로 센다. `done`은 증거 명령을 실행하지 않는다.
  - **구 CLI(0.46.0 이하)는 `scenarios`를 알 수 없는 키로 보고 `done`을 막는다** — 시나리오를 쓰는 팀은 CLI를 먼저 올린다.
- **`/harness-loop` 선택형 기본 루프** (task `default-loop-skill`, #134, cycle §2 S3·§6 B). plan을 확정한 뒤 고르는 루프다 — 메인 세션이
  오케스트레이터가 되어 plan 단계마다 Dev(서브에이전트, 단일 쓰기, 커밋 금지) → QA → 로컬 커밋을 순차로 돌린다.
  - QA: 오케스트레이터가 기계 검사(`gate commit`·`boundary check`·`scenario check` + 테스트 이름이 찍힌 출력 기록)를 돌리고,
    모든 단계 뒤 read-only `review --framing scenario`, 이어 R3 리뷰.
  - 멈춤 조건 넷 — 성공·spec 공백·진전 없음(실패 집합 동일 + diff 무변화, 횟수 상한 없음)·승인 필요. push·PR은 하지 않는다.
  - 루프 전용 CLI는 없다 — 명령 문서가 기존 CLI를 엮는다. Codex 래퍼 `skills/harness-loop`, Codex가 오케스트레이터를 맡는 경로는 실험적.
  - README 설계 스코프 문구를 정정했다(서비스형 런타임 오케스트레이터는 비채택, 선택형 루프는 제공). `/harness-interview`에 포인터 한 줄.
  - 소비자 영향: 슬래시 명령 하나가 늘 뿐 기존 동작은 바뀌지 않는다.
- **`/harness-wiki` 위키 컴파일 (C1, 추가만)** (task `wiki-compile`, #135, cycle §4-4·§6 C1, 선택 단계). 머지된 task의 결정·바뀐 모듈·학습을
  최상위 `wiki/`의 기능·모듈 단위 항목으로 모은다. 머지 후 종결 절차에서 `done` 다음, `summary --write` 전에 돌리고 같은 종결 커밋에 담는다.
  - 새 하위 명령 `harness-team wiki sources [<user>/<task>] [--pr <N>]`(읽기 전용): 기본 브랜치 first-parent 이력에서 task 디렉터리를 들여온
    커밋을 찾아 PR 번호(GitHub `Merge pull request #N`·`(#N)`, GitLab `See merge request …!N`)·커밋·작성자(meta `user`)를 추론하고,
    출처 마커 `<!-- harness:wiki task=… pr=… commit=… author=… at=… -->`, 이미 컴파일된 위치(`task=` 정확 일치, 펜스 안 예시 제외),
    `wiki/90_system/` 작성 규칙 파일, 막힘(`not-done`·`no-pr`·`no-commit`·`shallow-history` — 얕은 클론은 출처를 추측하지 않고 막는다)을 낸다.
  - 분류 체계는 코드에 없다 — 프로젝트의 `wiki/90_system/` 규칙을 따르고, 규칙이 없거나 분류하지 못한 것은 `wiki/99_inbox/`로 간다.
  - 같은 task를 다시 컴파일하면 멈춘다(명시 요청 시 그 단락만 교체). push·PR은 하지 않는다. Codex 래퍼 `skills/harness-wiki`.
  - 위험(수용됨): 위키 본문은 종결 커밋으로 PR 리뷰 없이 기본 브랜치에 들어간다 — 단락마다 PR·커밋 출처가 남아 원문 대조가 가능하다.
  - 소비자 영향: 슬래시 명령·CLI 하위 명령이 하나씩 늘 뿐 기존 동작(`done`·`summary`·handoff)은 바뀌지 않는다. task 폴더 삭제는 C2다.

### Fixed
- **`wiki sources` 인용문·목록 안 펜스의 예시 마커를 컴파일 흔적으로 세던 문제** (task `wiki-fence-nested`, #136, C1 후속 P2-b). 인용문(`>`)·목록 항목 안 펜스를 컨테이너 기준(인용 깊이·목록 내용 열)으로 판정해 그 안의 `harness:wiki` 예시 마커를 세지 않는다 — 작성 규칙 문서가 예시를 그렇게 쓰면 task가 `compiled`로 잡혀 영영 컴파일되지 않았다.

## [0.46.0] - 2026-10-06

### Added
- **PR 필수 task 문서 검사와 git pre-push 훅** (task `pr-check`, #125, D11·cycle §6-4). `harness-team pr-check`는 `base...rev` diff가 건드린
  task마다 spec·plan·handoff·artifact가 커밋에 있고 템플릿 그대로가 아닌지 판정한다(실패면 exit 1, 다이어그램은 권장 안내만).
  init·sync가 pre-push 훅을 설치해 push 때 같은 검사를 돌린다 — 기존 pre-push 훅 맨 위에 넣고 ref 목록(stdin)을 되돌려 주며, 셸이 아닌 훅은
  건너뛴다. 기본 브랜치·태그·삭제·빈 원격 첫 push는 통과하고, PATH의 CLI가 없거나 구버전이면 fail-open이다. ship은 준비 완료 전에 같은 검사를 돌린다.
  **기존 설치본은 업그레이드 후 `harness-team sync`를 한 번 실행해야 pre-push 훅을 받는다** — migrate는 pre-push 훅을 설치하지 않는다.
  husky·lefthook 같은 훅 관리자를 쓰면 README `pr-check` 절의 블록을 관리자 설정 맨 위에 넣는다.
- **doctor `pre-push hook (pr-check)` 검사** (task `pre-push-hook-doctor`, #126). git이 읽는 pre-push 훅에 pr-check 블록이 없으면(훅이 없는
  기존 설치본, 또는 훅 관리자가 파일을 다시 써 블록이 지워진 경우) `warning`과 `harness-team sync` 처방을 낸다. 셸이 아닌 훅은 직접 호출을,
  `core.hooksPath`(관리자 소유)는 판정 없이 README 블록을 안내한다.
- **저장소 모양과 모노레포 커밋 게이트** (task `preset-repo-shape`, cycle §4-2b). init이 `workspaces`·`pnpm-workspace.yaml`로
  저장소 모양(앱 + 내부 패키지 / 모노레포)과 workspace 목록을 판별해 보여 주고 확인받는다 — workspace가 없는 단일 앱은 묻지도 출력하지도
  않고 종전과 같다. 거절하면(`init --shape single`) 단일로 처리하고, `/harness-init`은 `stack --json`의 `repoShape` 미리보기로 먼저 묻는다.
  workspace 저장소의 커밋 게이트는 turbo(`turbo run … --filter=...[HEAD]`, turbo.json에 정의된 task만)·nx(`nx affected -t … --base=HEAD`)가 있으면
  그 도구에 위임하고, 없으면 `.harness/gates.json`의 `commit`이 **객체** `{"<디렉터리>": [cd <디렉터리> && …], ".": 루트 앱}`가 된다 —
  `gate commit`은 HEAD 대비 바뀐 파일(스테이징·작업 트리·untracked)이 속한 키의 목록만 실행하고, `"."`는 어느 키에도 안 걸린 변경이 있을 때만,
  첫 커밋이면 전부 실행한다(파일 이동은 양쪽 workspace를 모두 센다). 배열 형식은 그대로다. 위임 명령은 예전 훅에 없던 명령이라 `--yes`에서는 추가 제안으로만 보이고,
  확인 전까지는 예전 훅이 돌리던 루트 목록(tsc·test)을 유지한다.
  doctor는 확정된 모양 기준으로 지문을 비교한다 — workspace 추가·삭제만 알리고, single로 확정한 저장소와 앱 수만 바뀐 경우는 조용하다.
  앱 판정은 프리셋 데이터(`workspace.app`)다 — `next`·`expo`·`react-native`·`react-dom`을 `dependencies`(새 조건 `runtimeDependency`)에 가진 workspace가 앱이고,
  dev·start 스크립트는 라이브러리·오케스트레이터 루트에도 있어 신호로 쓰지 않는다.
  **이미 workspace를 쓰던 기존 설치본**은 업그레이드 후 첫 doctor에서 `모양 single → …` drift가 뜬다 — `harness-team gate suggest`로 모양을 확정한다
  (init 재실행은 기존 `gates.json`을 단일로 보고 묻지 않는다).

### Changed
- **RN rules를 rules 프리셋으로** (task `preset-repo-shape`). `copyStaticAssets`의 고정 RN 게이트를 지우고
  `templates/presets/rules/react-native.json`이 대상을 정한다. 단일 앱은 종전과 같은 판정(유효 stack id)·같은 파일이고,
  workspace 저장소는 RN **앱**마다 `<앱 경로>-<이름>.md`로 `paths:`를 그 앱 경로로 스코프해 설치한다(RN을 dev 의존성으로만 가진 패키지는 제외).
  기존 설치본의 rules는 건드리지 않는다.
- **커밋 게이트를 프리셋 데이터로** (task `preset-gates`, D11). `pre-commit-check.sh`·`auto-format.sh`는 이제 얇은 래퍼다 —
  `harness-team gate commit`이 팀이 커밋하는 `.harness/gates.json`의 `commit` 목록을, `gate format <file>`이 `format`(glob → 명령)을 실행한다
  (사용자별로 gitignore되는 `.harness/config.json`이 아니다 — 한 사람이 확정·커밋하면 팀 전체가 같은 게이트를 받는다).
  훅의 PM 추론·tsc/test 분기·하드코딩 prettier는 지웠고, 언어 지식은 `templates/presets/`(node·python·generic)에만 있다.
  init이 스택 프리셋으로 목록을 **제안**하고 확인받아 기록하며(node: tsconfig → `tsc --noEmit`, `lint`·`test` 스크립트, prettier 의존성이 있으면 format;
  `--yes`에서는 예전 훅에 없던 명령 — node `lint`, python `ruff`·`pytest` — 을 빼고 "추가 제안"으로만 보여 준다),
  `gate suggest`로 다시 제안받는다. doctor는 확정 시점의 지문과 달라지면(예: `lint` 스크립트 추가) 제안만 한다.
  명령 exit 127과 깨진·형태가 틀린 `gates.json`은 설정 오류로 차단, 파일이 없으면 통과 + 화면 안내(hook `systemMessage`), CLI가 없으면 경고 후 통과,
  CLI가 `gate`를 모르는 구버전이면 차단(doctor의 hook CLI 점검도 `gate`를 본다 — CLI를 업데이트하라).
  **기존 설치본**: `migrate`가 stock 훅을 새 래퍼로 갱신하면서 `gates.json`이 없으면 같은 제안을 확인받아 기록한다(`--yes`면 이전 typecheck·test 동작만).
  만들어진 `.harness/gates.json`은 **커밋하라**. 커스터마이즈한 훅과 이미 있는 `gates.json`은 건드리지 않는다. node 프로젝트에 prettier 의존성이 없으면 format은 제안되지 않는다(이전 훅은 무조건 `npx prettier`).
- **결정 로그 분리 + D11 범위 헌장** (task `decision-log-split`). 소비자에게 배포하는 `templates/docs/decisions.md`에는
  팀 운영 결정(D2·D4·D5·D6)만 남기고, 플러그인 결정(D7–D10)과 새 **D11**(강제는 PR의 task 문서뿐, 사이클은 제공)은
  이 저장소의 `docs/decisions.md`에만 둔다. `doctor`의 결정 로그 확인 헤딩도 D2·D4·D5·D6으로 줄였다 — 확인 대상이 줄어드는
  방향이라 소비자에게 새 경고는 없다. 소비자 `AGENTS.md` 결정 규범에서 D7 줄을 뺐다(관리 절 변경이라 원할 때 `init --yes`로 받는다).
  사이클 정의·결정 전문은 `docs/harness-cycle.md`.
- `/harness-sim`·`/harness-release`와 Codex 스킬 `harness-sim`·`harness-codex-sim`·`harness-release`는 이 저장소에서만 동작하므로
  소비자 배포에서 뺐다 — 메인테이너는 `.claude/commands/`와 `scripts/maintainer-skills/`에서 쓴다.

### Removed
- **개인 도구 흔적 정리** (task `remove-personal-tool-refs`). 메인테이너 개인 도구의 문서를 팀 하네스에서 뺐다:
  `docs/ao-worker-rules.md`(AO 워커 규칙)와 `docs/harness-fleet-guide.html`(Orca·firstmate 크루 가이드), 그리고 이를 가리키던
  README·`docs/index.html`·`docs/harness-task-guide.html`·`docs/prerequisites.md`의 링크. 문서 33개의 Obsidian frontmatter
  (`tags`·`created`·`modified`, 소비자에게 가는 `templates/docs/README.md` 포함), `init`이 쓰는 gitignore의 `oh-my-openagent.json`
  (D7 잔재), `harness-ship` 보고 예시의 개인 스킬 줄, `docs/followups.md`의 개인 스킬 경로 문단도 지웠다.
- **백업 클론과 AI 파일 gitignore 옵션** (task `remove-backup-cluster`, D11). 저장소 밖 `../harness-backup/<project>/` 백업 클론
  (`clone.sh`·`symlink.sh`·`delete.sh`, `harness-team backup|clone|symlink|delete|upgrade`와 같은 이름의 슬래시 명령·Codex 스킬,
  `.harness/backup.json`)과 init의 백업 위치·"AI 설정 파일 gitignore" 질문(`--no-backup`·`--backup-dir`·`--backup-parent`·`--gitignore-ai`)을 뺐다.
  doctor는 더 이상 `backup.json`을 요구하지 않는다. 기존 백업 폴더와 `backup.json`은 건드리지 않는다. AI 설정을 gitignore한 프로젝트는
  백업이 저장소 밖 유일 사본일 수 있으니, 원할 때 gitignore를 풀고 커밋하라. migrate의 관리 절 백업(`.harness/backup/`)은 그대로다.

### Fixed
- **빈 task 문서가 pr-check·done을 통과하던 문제** (task `empty-doc-guard`, #129). pr-check와 `done`의 artifact 검사는 "템플릿 그대로인가"만, `done`의 plan 검사는 "미완 `- [ ]`가 남았는가"만 봐서 0바이트·공백뿐인 문서는 통과했다.
  이제 pr-check는 `<문서> 가 비어 있음`으로 막고(exit 1), `done`은 빈 plan·빈 artifact를 차단 사유로 낸다. plan 파일이 아예 없는 경우의 `done` 동작은 그대로다.
  실례로 미완 단계를 남긴 채 0바이트가 된 `dangerous-git-end-boundary` plan을 복원했다.
- **post-commit 훅 설치가 기존 훅 끝에 붙던 문제** (task `post-commit-prepend`, #128, followups 13). init·sync는 이제 handoff 줄을 기존 post-commit
  훅의 맨 위(shebang 다음)에 넣는다. 끝에 붙이면 앞선 `exit`·`exec` 뒤에서 handoff가 조용히 안 돌았다(git-lfs 훅은 lfs가 없으면 `exit 2`).
  python·node 같은 셸이 아닌 훅은 건드리지 않고 `harness-team handoff`를 직접 부르라고 안내한다 — 예전에는 셸 줄이 붙어 그 훅이 문법
  오류로 죽었다. 이제 handoff가 기존 훅 줄보다 먼저 돈다. 새로 만드는 훅 파일은 그대로다.
  **이미 줄이 붙은 설치본은 고치지 않는다** — 줄이 있으면 설치된 것으로 본다. `exit` 뒤에 붙은 줄은 손으로 맨 위로 옮기고, 셸이 아닌 훅에
  붙은 줄은 지운 뒤 그 훅에서 `harness-team handoff`를 부른다.
- **개행 없는 shebang 한 줄짜리 훅에 넣으면 shebang이 깨지던 문제** (같은 task). `#!/bin/sh`만 있고 개행이 없는 기존 pre-push·post-commit 훅에
  블록을 넣으면 첫 줄이 `#!/bin/sh# harness: …`가 됐다. macOS는 그래도 실행했지만(실측), shebang을 공백까지 읽는 커널(Linux)에서는
  인터프리터 `/bin/sh#`를 찾지 못할 수 있다(미실측). 이제 개행을 채우고 넣는다.

## [0.45.0] - 2026-10-03

### Added
- **프로젝트에 적용된 하네스 버전 기록·표시** (task `harness-version-stamp`). `init`이 `.harness/render-state.json`에
  실행 중인 하네스의 `package.json` version을 `harnessVersion`으로 남기고(타임스탬프 없음 — 같은 버전 재실행은 diff 없음),
  `doctor`가 `harness version: project applied X · CLI Y · plugin Z` 한 줄과 `--json` `versions` 필드로 보여 준다.
  적용 버전 < 실행 중 CLI면 `harness-team init --yes`를 처방하는 경고, 적용 버전 > CLI면 관리 절 퇴행 위험 경고를 낸다(차단 없음).
  필드가 없거나 형식이 틀린 기존 설치본은 `unknown (기록 이전 설치)`로 보고 경고하지 않는다.

## [0.44.5] - 2026-09-28

### Fixed
- **`summary --write`가 detached HEAD에서 "브랜치 조회 실패"로 거부되던 결함** (task `summary-detached-head`).
  `branch --show-current`의 빈 출력(detached)을 git 오류와 같은 `error`로 분류해, 워커 워크트리가 `origin/main`에
  detach해서 머지 후 종결할 때마다 같은 커밋의 임시 브랜치를 만들어 우회해야 했다(#114·#115 종결). 이제 detached는
  별도 상태이고 비-기본 브랜치와 같은 판정(`isSyncedWithDefault`)을 받는다 — `origin/HEAD`가 가리키는 브랜치와 정확히
  같은 커밋이면 통과, 다른 커밋·`origin/HEAD` 없음은 종전처럼 거부한다. git 실패는 계속 fail-closed이고 `done` 가드는
  브랜치를 조회하지 않아 영향이 없다.

### Docs
- **`docs/harness-workflow-simulation.html` 본문을 현행 동작에 맞추고 `docs:check` 현행 문서로 등록했다** (task `simulation-doc-refresh`).
  0.40.1~0.44.4 CHANGELOG를 시나리오별로 대조해(대조표는 task artifact) 워크스루 단계를 고쳤다 — user handoff는 gitignore된
  워크트리 로컬이고 `task` 활성화가 쓴다(구조·S2·S5·S6), handoff 갱신분은 다음 작업 커밋에 담고 단독 sweep은 푸시 직전만(S3),
  머지 후 종결은 기본 브랜치에서 체크→`done`→`summary --write`→커밋 하나(S4), `--member` 우선·거부되는 이름(S2),
  관리 절은 `init`이 렌더하고 `doctor`가 낡은 절을 경고(S1), `init --stack` 고정과 `harness-team stack`의 `pin:` 줄(S1·명령 카드),
  `list --remote`·`--area`(명령 카드). handoff 항목·user handoff 예시도 실제 렌더 형식으로 바로잡았다.
  표지 셋(hero·🆕 배너·footer)을 package.json 버전에 맞추고 `excludedCurrentDocuments`에서 `currentVersionDocuments`로 옮겼다 —
  이제 표지가 밀리면 `npm run docs:check`가 실패한다 — `MAINTAINING.md` 릴리스 5단계에 이 문서의 표지 3곳 갱신을 추가했다.
  `docs/followups.md` 10번을 지웠다.

## [0.44.4] - 2026-09-27

### Fixed
- **같은 user의 병렬 PR이 머지마다 `docs/<user>/<user>-handoff.md`에서 충돌하던 결함** (task `user-handoff-parallel-conflict`).
  이 파일의 내용은 전부 gitignore된 `.harness/active.json`과 그 워크트리의 `git log -1`에서 나오는 워크트리 로컬 렌더링인데
  추적 파일이라, post-commit 훅이 커밋마다 재작성한 값이 브랜치끼리 반드시 부딪혔다(실측 3회). 이제 추적하지 않는다.
  - 하네스 관리 `.gitignore`에 `docs/*/*-handoff.md`(깊이 2만 — task handoff는 계속 추적) 추가. 소비자 도달은 `init`·`migrate`.
  - `task <name>` 활성화(생성·재활성)가 user handoff를 곧바로 쓴다 — 새 워크트리·clone에서 첫 커밋 전 진입점 공백 해소.
  - 아직 추적 중인 저장소: `doctor`가 경고하고 `migrate`는 `.gitignore` 줄을 보장한 뒤 `git rm --cached` 명령을 **안내만** 한다(인덱스 무변경).
  - "handoff 2파일을 다음 커밋에 담는다" 규범을 task handoff 1파일로 정정(AGENTS.md 관리 절은 `init --yes`로 도달).
  - 전환기 1회: 아직 이 파일을 수정한 구 브랜치를 머지하면 modify/delete 충돌이 한 번 난다 — 삭제 쪽을 취한다.
  - 소비자 1회 조치: 플러그인 갱신 → 프로젝트마다 `harness-team init --yes`(관리 절·`.gitignore`) → 기본 브랜치에서
    `git rm --cached docs/<user>/<user>-handoff.md` 후 커밋. `.gitignore` 줄만이면 `migrate`로도 된다.

### Docs
- README: 자동 `.gitignore` 항목 목록에 user handoff 줄과 전환 절차, `init --stack` 고정 여부를 `harness-team stack`으로 확인하는 방법.

## [0.44.3] - 2026-09-27

### Added
- **`npm run docs:check`가 현행 문서의 버전 표지를 `package.json` 버전과 대조한다** — `docs/harness-overview.template.html`·
  생성본의 hero 배지·최신 🆕 배너·footer, `docs/what-changes-latest-version.html`의 footer, `docs/index.html` what-changes
  목록의 첫 항목. 지금까지는 이 표면들에 가드가 없어 overview 배지가 두 세대, 시뮬레이션 footer가 17릴리스 밀린 채 발행됐다.
  `docs/` 최상위 HTML은 결정론적으로 분류된다(스냅샷 `-<버전>.html` / "기준" 라벨 문서 / 현행 / 무버전 —
  `scripts/docs-version-drift.mjs` 머리 주석) — 현행으로 분류됐는데 등록도 명시 제외도 없는 새 문서는 검사가 실패한다.
  `docs/harness-workflow-simulation.html`은 본문 현행화가 먼저라 사유와 함께 명시 제외했다(`docs/followups.md` 10번).

### Fixed
- **`init --stack X`로 강제한 스택이 저장되지 않아 `doctor`가 `stack` 관리 절을 stale로 잘못 경고하던 결함.**
  `doctor`의 관리 절 stale 검사·`migrate`의 관리 절 백업 diff·플래그 없는 `init`이 모두 감지 스택으로 다시 렌더해,
  `doctor`의 처방(`harness-team init`)을 따르면 강제한 스택이 감지 스택으로 조용히 되돌아갔다.
  이제 감지와 다른 `--stack`은 `.harness/render-state.json`의 `stack` 필드에 고정되고 세 경로가 같은 스택으로 렌더한다.
  감지된 id를 다시 주면(`--stack node` 등) 고정이 풀린다. 필드가 없는 기존 설치본은 동작 불변이다.
- **`harness-team stack`이 render-state의 고정 스택을 보여 주지 않던 문제.** 관리 절은 고정 스택으로 렌더되는데
  `stack` 출력은 감지 스택만 말했다. 이제 고정이 있으면 text에 `pin: <고정> (detected: <감지> → effective: <고정>) — unpin: <해제 명령>`
  줄이, `--json`에 새 필드 `stackPin`(`{ pinned, detected, effective, unpin }`, 고정 없으면 `null`)이 나온다.
  해제 명령은 `harness-team init --stack <감지> --target '<조회 경로>'`다. 기존 필드는 불변이다.

## [0.44.2] - 2026-09-26

### Fixed
- **git 워크트리 안에서 백업 경로가 워크트리 부모(`.claude/worktrees/harness-backup/<워크트리 이름>` 등)를 가리키던 결함.**
  커밋된 `.harness/backup.json`의 `{parent,name}`을 targetDir 기준 `..`로 풀어, 앱 워크트리(`<repo>/.claude/worktrees/<w>`)에서는
  `doctor`가 "configured but missing on disk"로 실패하고 `backup`·`clone`·`symlink`·`delete`·`upgrade`·`migrate`가 틀린 경로를 썼다.
  자동 탐지(`../harness-backup/<이름>`)는 워크트리 이름을 썼고, `backup.json`이 없을 때 `init`은 워크트리 이름을 저장했다.
  이제 셋 모두 메인 체크아웃 기준으로 푼다 — `git rev-parse --git-common-dir`의 부모에 `--show-prefix`를 붙인 경로다.
  메인 체크아웃·비-git 디렉터리는 동작 불변, 설정 파일 형식도 그대로다.

## [0.44.1] - 2026-09-26

### Fixed
- **하네스를 저장소 하위 디렉터리(모노레포 패키지 등)에 설치하면 handoff 제외·체크박스 면제·sweep 판정이 작동하지 않던 결함.**
  git이 내는 경로(`status --porcelain`·`diff-tree`)는 저장소 루트 기준인데 비교 집합은 targetDir 기준이라 영영 일치하지 않았다 —
  `done`이 훅이 쓴 handoff만 dirty여도 막혔고, 0.44.0의 체크박스 면제가 듣지 않았고, post-commit 훅이 handoff만 담은 sweep 커밋에도
  매번 항목을 기록했다(모두 막는·기록하는 쪽이라 손실은 없었다). 이제 `git rev-parse --show-prefix`로 비교 집합을 루트 기준으로 올린다.
  가드가 보는 dirty 범위는 좁히지 않는다 — 설치 디렉터리 밖의 미커밋 변경도 종전대로 막는다. 루트 설치본은 동작 불변.

## [0.44.0] - 2026-09-26

### Changed
- **`done` 가드가 plan.md의 체크박스만 켠 변경을 미커밋 작업으로 세지 않는다 — 머지 후 종결이 커밋 하나가 된다.**
  활성 task의 `<name>-plan.md` 변경이 줄머리 `- [ ]` → `- [x]`뿐이면 clean-tree 가드가 면제한다(`isCheckboxOnlyChange`).
  HEAD의 plan을 index·작업 트리 **둘 다**와 줄 단위로 대조하고, 양쪽 mode가 `100644`로 같을 때만 면제한다 — 끄기·줄 추가·
  산문 수정·stage한 산문·chmod·symlink 교체는 종전대로 막는다. CRLF plan도 면제된다. 그래서 종결 절차는 "마지막 단계 체크 →
  `done` → `summary --write` → 커밋 하나"다(이전 관례는 커밋 셋, 정본은 `commands/harness-task.md` "머지 후 종결"). 한계: 경로 대조는
  `targetDir`가 저장소 루트라고 가정한다(handoff 제외와 같은 기존 가정) — 하위 디렉터리 설치본은 면제가 안 될 뿐 막는 쪽이다. (#108)
- **`AGENTS.md` `protocol` 관리 절을 압축했다 — 프로젝트 eager 여유 5 B → 1,075 B.** lazy 정본(명령 문서)과 겹치던 근거·상세를
  걷어 내고 규칙 문장만 남겼다(Cursor는 `commands/`를 못 읽으므로 규칙 문장은 옮기지 않았다). 다이어그램을 건너뛸 때는 손으로 닫지
  않고 `harness-team diagram record --skipped "<사유>"` 한 명령으로 plan 단계와 artifact 기록을 함께 남긴다고 바로잡았다.
  관리 절 변경이므로 **소비자는 `init --yes`로 받는다**(0.43.0부터 `doctor`가 낡은 `protocol` 절을 경고한다). (#107)

## [0.43.0] - 2026-09-26

### Added
- **`doctor`가 템플릿보다 낡은 관리 절을 경고한다.** 사용자가 편집하지 않은(현재 블록 == `render-state.json` 기록) 관리 절이
  현재 템플릿 렌더와 다르면 `관리 절 N개가 최신 템플릿보다 낡음: AGENTS.md#protocol …`을 내고 `harness-team init`을 처방한다.
  판정은 `init`의 교체 조건과 같다 — 편집된 절(init도 건너뜀)과 기록이 없는 부트스트랩 설치본은 보고하지 않는다. 읽기 전용.
  0.42.1의 `protocol` 절 변경이 소비자에게 아무 신호 없이 묻힌 것이 계기다.

### Fixed
- **`migrate`·`init` 명령 문서가 관리 절 경로를 반대로 가리켰다.** `commands/harness-migrate.md`의 description·본문이 migrate를
  "템플릿 수정이 도달하는 유일한 경로"라 적었다 — 파일 단위 설치본(훅·스킬·규칙)에만 참이다. 관리 절은 `init`만 갱신한다고 명시했다.
- **0.42.1 릴리스 노트·CHANGELOG의 소비자 안내가 틀렸다 — `AGENTS.md` 관리 절 변경은 `migrate`가 아니라 `init --yes`로 받는다.**
  `migrate`는 훅·스킬·규칙과 구조만 갱신하고 관리 절(`protocol` 등)은 렌더하지 않는다(2026-09-26 소비자 3곳 실측: `migrate`는
  "Nothing to migrate", `init --yes` 뒤에 `commit 시` 줄이 바뀌었다). overview 배너는 고쳤고, 발행된 `what-changes-0.42.1.html`
  스냅샷은 그 시점의 기록이라 고치지 않는다. 0.42.0의 D10 안내도 같은 결이다 — `docs/decisions.md`는 둘 다 쓰지 않으니 doctor
  안내대로 템플릿의 절을 손으로 덧붙인다.

## [0.42.1] - 2026-09-26

### Changed
- **post-commit 훅이 갱신한 handoff 2파일만 담는 커밋을 따로 만들지 않는다.** 다음 작업 커밋(또는 ship 문서 커밋)에
  함께 담는다 — 커밋마다 "handoff 반영" 커밋이 붙어 2026-09-20~25 이력 98커밋 중 23개를 차지했다. 단독 sweep은 푸시·
  브랜치 전환·워크트리 정리 직전에 남은 변경이 handoff뿐일 때만 만든다(보통 PR/MR당 한 번). 훅 동작은 그대로이고 규범만 바뀐다 —
  `AGENTS.md` 템플릿의 `protocol` 절이 바뀌므로 소비자는 `migrate`로 받는다.

### Fixed
- **`review`·`scope` 의 추론 base 가 같은 이름의 로컬 브랜치로 풀릴 수 있던 결함.** 기본 브랜치 후보를 짧은 `origin/main`
  으로 검증·사용해, `refs/heads/origin/main` 이 있으면 그 트리를 base 로 잡았다 — 이 base 는 프롬프트로 리뷰어에게도 넘어가
  리뷰어의 `git diff` 까지 엉뚱한 범위를 봤다. 이제 추론한 base 는 `refs/remotes/origin/<branch>` 전체 이름이다(출력에도
  그대로 나온다). `resolveDefaultRef` 의 `origin/main` 폴백 검증도 전체 ref 로 한다. 명시한 `--base` 는 그대로다.

## [0.42.0] - 2026-09-25

### Changed
- **결정 D10 — CLAUDE.md(`@AGENTS.md` import) 구조를 유지한다.** Claude Code 2.1.277 부터 AGENTS.md 를 네이티브로 읽지만
  기본은 fallback(CLAUDE.md 가 없을 때만)이고 사용자 설정·원격 플래그에 묶여 있다. `docs/decisions.md`·템플릿에 D10 을 넣고
  doctor 의 결정 절 목록(`DECISION_HEADINGS`)에 등록했다 — D10 이 없는 소비자 `docs/decisions.md` 는 doctor warn 1건,
  **`migrate` 로 해소**한다. doctor eager 계층 주석도 2.1.277 기준으로 정정(계산 불변).

### Added
- **`list --remote` — 머지되지 않은 원격 브랜치에만 있는 task 를 보여 준다.** `list` 는 체크아웃한 브랜치만 봐서
  다른 세션이 올린 브랜치의 열린 task 가 보이지 않았다(2026-09-08, 그 브랜치가 "머지됨"으로 오인돼 지워질 뻔했다).
  `--remote` 는 로컬 목록 뒤에 `branch-only (origin, 마지막 fetch 기준):` 절을 붙인다 — origin 기본 브랜치의 조상인
  브랜치는 건너뛰고, 로컬·기본 브랜치에 이미 있는 task 는 뺀다. **fetch 하지 않는다**(로컬 `refs/remotes/origin/*`).
  `--area` 는 그 브랜치의 meta 로 거른다. git·origin 이 없거나 git 오류면 건너뜀 한 줄이고 exit code 는 그대로다.
  `--remote` 없는 `list` 의 출력·비용은 종전과 같다.

### Fixed
- **손으로 고친 `.harness/active.json` 이 `docs/` 밖 경로를 가리킬 수 있던 결함.** context·boundary·review·done·doctor 는
  active 의 `user`·`task` 로 곧장 경로를 조립한다. 0.41.6 에서 `task` 는 검증된 값만 쓰게 됐지만 손으로 고친 포인터는
  그대로 통과했다. 이제 `user`·`task` 가 `docs/<user>/<task>/` 한 세그먼트가 아니면 "활성 task 없음" 으로 보고 stderr 에
  경고한다. doctor 의 active 판독 두 곳도 같은 판독을 쓴다.
- **task 이름 `.`·`..` 이 `docs/` 바로 아래에 스캐폴드하던 결함.** 두 이름은 문자 규칙(`^[\w.-]+$`)을 통과하지만
  `docs/<user>/..` = `docs/` 라, 빈 `docs/` 에서 `task ..` 이 `docs/..-spec.md` 등 6파일을 만들었다. 이제 쓰기 전에 거부한다.
- **done-on-main 판정이 같은 이름의 로컬 브랜치를 읽을 수 있던 결함.** 원격 meta 를 `git show origin/main:…` 으로 읽어,
  `refs/heads/origin/main` 이 있으면 그 트리를 봤다. 이제 `refs/remotes/origin/main` 전체 ref 로 읽는다(`list --remote` 와 같다).

## [0.41.6] - 2026-09-25

### Fixed
- **`.harness/config.json` 의 `user` 가 `docs/` 밖에 task 를 만들 수 있던 결함.** config user 는 검증 없이 경로 조립에
  쓰여 `{"user":"../../x"}` 면 `task foo` 가 프로젝트 root 밖에 task 파일 6개를 만들고 `active.json` 이 그곳을 가리켰다.
  이제 결정된 member(config·`--member`·폴백 어느 출처든)가 비어 있거나 `/`·`\`·선행 `.`·제어문자를 포함하면 `task` 가
  쓰기 전에 거부하고, `init`/`sync` 는 저장 전에 멈춘다. 한글·공백 이름은 종전대로 통과한다(문자 집합은 제한하지 않는다).

## [0.41.5] - 2026-09-25

### Fixed
- **`task <name> --member <x>` 가 `.harness/config.json` 의 `user` 에 밀리던 결함.** README 의 member 식별 규칙은
  `--member` 를 최우선으로 적었지만 `task` 는 config user 를 먼저 봤다. 그래서 config user 와 다른 member 의 task 를
  가리킬 방법이 없었고, 한 머신에 두 정체성이 있는 checkout 에서 `task <name>` 이 `docs/<config user>/<name>/` 을
  새로 만들었다(2026-09-19 실측). 이제 `--member` 가 이긴다.
- **추론한 member 로 다른 member 와 같은 이름의 task 를 만들지 않는다.** member 를 명시하지 않았고 다른 member 에
  같은 이름의 task(spec 마커)가 있으면 exit 1·무쓰기로 멈추고 `--member <그 member>` 를 안내한다. 같은 이름으로
  따로 만들려면 `--member` 를 명시한다.

## [0.41.4] - 2026-09-25

### Fixed
- **`harness-team task list` 가 "list" 라는 task 를 만들던 결함.** 하위명령 이름은 이름 규칙(`^[\w.-]+$`)을 통과해
  스캐폴드 6파일을 만들고 `.harness/active.json` 을 옮겼다. 커맨드 문서의 경고는 슬래시 명령을 거칠 때만 읽혀,
  CLI 를 직접 치는 에이전트에게서 재발했다(2026-09-25). 이제 새 task 이름이 `harness-team` 명령 이름이면
  exit 1 로 거부하고 아무것도 쓰지 않는다 — 그 이름의 task(spec 마커)가 이미 있으면 종전대로 활성화한다.

## [0.41.3] - 2026-09-25

### Fixed
- **`migrate` 가 v0.24.0~v0.40.2 의 `protect-files.sh` 설치본을 "looks customized" 로 건너뛰던 결함.** 설치 훅 refresh 는
  바이트가 과거 배포판(`KNOWN_STOCK_HOOK_SHA256`)과 같을 때만 갱신하는데, 0.40.3 이 RN·iOS 빌드 비밀 3종(`Fastfile`·
  `figma-export.y(a)ml`·`*.xcconfig`)을 추가하면서 직전 판(blob `804e3181`)의 sha 를 테이블에 넣지 않았다. 그래서 그 구간
  설치본은 `migrate --yes` 로도 새 보호 패턴을 받지 못했다. 이제 그 판을 stock 으로 인식해 갱신한다 — 손으로 고친 설치본은
  종전대로 보존된다.
- **같은 누락의 재발 방지.** 훅 sha 테이블에는 "테이블 ≡ fixture" 드리프트 가드만 있어 둘에서 함께 빠지면 통과했다.
  스킬·규칙 테이블처럼 git 이력 완전성 가드를 붙였다 — `main` 의 first-parent 이력에 있던 모든 훅 판이 테이블에 있어야
  `npm test` 가 통과한다(PR 브랜치의 중간 커밋은 배포된 적이 없어 요구하지 않는다).

## [0.41.2] - 2026-09-25

### Fixed
- **새 task 의 `<name>-artifact.md` 가 EOF 빈 줄로 끝나던 문제.** artifact 템플릿이 `## Learnings` 뒤에 빈 줄을 하나 더
  남겨, `task <name>` 직후 커밋마다 `git diff --check` 가 `new blank line at EOF` 를 냈고 `retro` 가 붙이는
  `## Learnings (<date>)` 앞에는 빈 줄이 둘 생겼다. 이제 템플릿은 개행 하나로 끝난다. 이미 만들어진 artifact 는 건드리지
  않으며, `done` 가드의 "템플릿 그대로" 판정은 앞뒤 공백을 무시하므로 구 템플릿으로 만든 artifact 도 종전대로 판정된다.

## [0.41.1] - 2026-09-24

### Fixed
- **`task <name>` 이 spec 마커 없는 디렉터리를 "기존 task"로 활성화하던 결함.** `runTask` 는 디렉터리 존재만 봤고
  `list`·`summary`·SessionStart 는 `<name>-spec.md` 마커를 봤다. 그래서 `task hslee --member web-next` 가
  `docs/web-next/hslee/`(task 가 아닌 user 디렉터리)를 `activated:` 로 잡아 `.harness/active.json` 을 썼는데 `list` 는
  `(no tasks)` 였고, 0.41.0 부터는 `--area` 채택 분기가 그 안에 `<name>-meta.json` 까지 써 넣었다
  (`docs/spec-monorepo-scope.md` §6 R1). 이제 판정 기준이 `list` 와 같다 — spec 이 있으면 종전대로 활성화하고,
  없는데 디렉터리에 내용물이 있으면 exit 1 오류 패킷으로 거부하며 아무것도 쓰지 않는다(meta·active.json·scaffold 없음).
  spec 만 잃은 task 도 거부된다 — scaffold 하면 남은 plan·handoff 를 템플릿으로 덮어쓰기 때문이며, spec 을 복원하면
  종전대로 활성화된다. 빈 디렉터리는 없는 것과 같이 보고 새로 만든다. spec 이 있는 task 의 동작은 바뀌지 않는다.

## [0.41.0] - 2026-09-24

### Added
- **`task --area <area>` · `list --area <area>` — 모노레포에서 task 를 앱·서비스 단위로 묶는다.** 앱마다 제품·담당·
  릴리스가 다른 모노레포에서 `<area>-<name>` 이름 접두만으로는 기계가 area 를 몰랐다(`web` 과 `web-next` 처럼
  접두가 겹치면 이름으로는 모호하다). `harness-team task web-next-login --area web-next` 는 `<name>-meta.json` 에
  `area` 를 기록하고, `list` 는 줄 끝에 `[area]` 를 붙이며 `--area` 로 거르고, 원장(`summary`)은 area 를 가진
  task 가 있을 때만 `Area` 열을 맨 뒤에 붙인다. **경로는 바꾸지 않는다** — `docs/<area>/<user>/<task>/` 3단 구조는
  `.harness/config.json` 이 gitignore 대상이라 클론마다 레이아웃이 갈리고 migrate 레거시 탐지가 오인하는 것을
  실측해 보류했다(`docs/spec-monorepo-scope.md`). 접두로 먼저 만든 task 는 `--area` 로 **채택**된다(meta 에 `area`
  만 추가). 이미 다른 area 인 task·접두 없는 이름·형식 위반은 exit 1 이고 아무것도 쓰지 않는다.
  `--area` 를 쓰지 않은 저장소의 파일·출력은 종전과 같다(golden e2e). 템플릿은 바뀌지 않아 `migrate` 가 필요 없다.

### Changed
- **task 경로 조립을 `src/task-paths.mjs` 한 곳으로 모았다 — 동작 변화 없음.** `docs/<user>/<task>/…`를
  `join(targetDir, 'docs', user, task)`·`` `docs/${user}/${task}` ``로 따로 만들던 곳이 13파일 약 60줄이었고,
  spec 마커로 task를 판정하는 2단 스캐너가 3벌(`list`·`summary`·SessionStart 재개 후보) 복제돼 있었다.
  모노레포 area 논의(`docs/spec-monorepo-scope.md`)에서 경로 규칙을 바꾸려면 그 전부를 같이 고쳐야 한다는 것이
  드러나 먼저 일원화했다. 파일 배치·파일 바이트·stdout은 이전과 같다 — 리팩터 **전** 코드에서 green으로 고정한
  golden e2e(`tests/e2e/task-paths-golden.test.mjs`)가 그대로 통과한다. 새 조립 지점은
  `tests/task-paths-single-source.test.mjs`가 막는다. 0.6·0.7 이관처럼 **옛 구조를 서술하는** migrate 구간과
  소비자에 복사되는 훅 템플릿 `observe-tools.mjs`는 의도적으로 옮기지 않았다.

## [0.40.3] - 2026-09-22

### Added
- **`protect-files` 훅에 RN·iOS 빌드 비밀 3종** — `Fastfile`(fastlane 서명·배포 자격증명),
  `figma-export.y(a)ml`(디자인 토큰 파이프라인), `*.xcconfig`(빌드 설정·API 키). 기존 5종에 더해 8종이 된다.
  이 셋은 `hs-style-pack`이 0.9.x까지 **자기 훅**으로 들고 있던 패턴인데, 그 훅의 파일명이 하네스 것과
  같아 **먼저 깐 쪽만 남았다** — bodoc4 실측에서는 하네스가 이겨 팩의 3종 보호가 한 번도 걸리지 않았다.
  팩 0.10.0이 훅 이름에 `style-pack-` 접두를 붙여 충돌을 끝냈고, 그러면 두 훅이 나란히 돌아 차단이
  합집합이 된다. 남는 구멍은 **팩을 안 쓰는 하네스 사용자**뿐이라 이 셋을 하네스가 갖는다.
  경계 규약은 기존 5종과 같다 — `src/FastfileGenerator.ts`·`docs/Fastfile.md`·`src/figma-export.ts`·
  `docs/xcconfig.md`는 통과해야 하며 jq·저정밀 두 모드의 회귀 테스트로 고정했다.
  **`templates/`가 바뀌었으므로 플러그인 갱신만으로는 도달하지 않는다 — `harness-migrate`가 필요하다.**

## [0.40.2] - 2026-09-21

### Fixed
- **`.git/hooks` 디렉터리가 없는 저장소에서 post-commit 훅이 조용히 설치되지 않던 것** — bodoc4 실측(2026-09-21).
  `installPostCommitHook`이 디렉터리 부재를 만나면 건너뛰기만 해서, `harness-team init`과
  `hs-style-pack install --mirror`가 **성공을 보고하는데도** 훅은 한 번도 깔리지 않았다. 그 뒤로는
  `.claude/rules`를 고쳐도 `.cursor/rules` 미러가 **영영** 갱신되지 않는다 — 실패가 조용해서 아무도 모른다.
  디렉터리 부재는 두 경우이고 처방이 다르므로 갈라서 처리한다: `core.hooksPath`가 **설정돼 있고** 그 디렉터리가
  없으면 husky/lefthook 소유이므로 종전대로 **안내만** 하고, `core.hooksPath`가 **없고** `.git/hooks`가 없으면
  git이 실제로 읽는 경로이므로 **`mkdir` 하고 설치한다.** 부재를 한 덩어리로 보면 둘 중 하나는 반드시 틀린다.

## [0.40.1] - 2026-09-19

### Fixed
- **`docs/harness-workflow-simulation.html`이 0.40.0 직후 틀린 사실을 말하던 것** — ship 단계 설명이 base 사다리를
  `--base` → `origin/main` → `main`으로 적고 있었는데, 0.40.0이 바로 그 하드코딩을 고쳤다. 새 사다리를 산문에 다시
  열거하지 않고 **판정의 소유자(`harness-team scope`)를 가리키도록** 바꿨다 — 규칙을 가드 없는 곳에 복제하면
  0.40.0이 방금 없앤 드리프트가 그대로 재발한다. 다이어그램 기록 한 줄도 `harness-team diagram record --skipped <사유>`
  소유로 고쳤다(사유 필수).
- **같은 파일의 footer가 v0.23.0(2026-08-30)에 머물러 있던 것** — 직전 현행화가 hero 배지와 🆕 배너 두 표면만 세고
  footer를 빠뜨려, 17개 릴리스 동안 밀린 채였다. 이 파일의 버전 표면은 **셋**이다.
- hero 배지를 `v0.40.0`으로 올리고 🆕 배너에 0.40.0 그룹을 추가했다. 관례대로
  `docs/harness-workflow-simulation-0.40.0.html` 스냅샷을 만들고 `docs/index.html`에 등재했다.
  `-0.39.1.html` 스냅샷은 그 시점의 사실 기록이라 수정하지 않았다.

## [0.40.0] - 2026-09-19

### Added
- **`harness-team stack [--json]`** (task `stack-detection-cli`, PR #91). 테스트 3형제 커맨드(`/harness-unittest`·`comptest`·
  `inttest`)의 0단계가 같은 의존성 조회 절차를 29/42/36줄로 세 벌 들고 있었고 이미 드리프트가 났다(단계 번호·예외 참조·
  러너 추천 문장). 판단이 없는 부분(러너·TS·coverage·프로바이더·서버/ORM·목킹 의존성 유무)을 read-only CLI로 내리고,
  판단이 남는 부분(기존 테스트 샘플링·러너 부재 분기·Docker 분기)은 산문에 남겼다. `detect-stack.mjs`의 `buildProfile`
  출력은 건드리지 않는다 — `init`/`migrate`의 AGENTS.md 렌더 변수라서다.
- **`harness-team scope [--scope …] [--base <ref>]`** (task `scope-resolve-cli`, PR #91). `/harness-ship` 2단계가 산문으로
  다시 적어 손으로 실행시키던 리뷰/ship 사다리를 CLI로 노출한다. 판정은 `review.mjs`의 `resolveScope`가 소유하고 규칙의
  정본은 `harness-review.md` 2단계 그대로다. 알 수 없는 `--scope`는 exit 2로 거부한다(조용히 diff로 흘리지 않는다).
- **`harness-team config get [<key>]` / `config set <key> <value>`** (task `config-rmw-cli`, PR #92). `/harness-spec` 4단계가
  `.harness/config.json`의 `specSources` 저장을 산문 규칙 세 개("read-modify-write" · "기존 키 보존" · "malformed면
  덮어쓰지 말고 중단")로 에이전트에게 손으로 시키던 것을 CLI가 소유한다. 키는 점 경로, 값은 항상 문자열이며
  `__proto__` 류 세그먼트와 중간 비객체 경로(`user.x`)는 거부한다. malformed JSON은 `get`에서도 exit 1로
  알린다 — 조용히 `{}`로 읽으면 "미설정"과 "깨짐"이 같은 답이 된다. `saveUsername`(init/sync)은 쓰기 바이트만
  새 `writeConfig`로 공유하고 **관대한 읽기는 그대로다** — init 재실행이 깨진 config에서 멈추는 동작 변화는
  별도 합의 항목으로 남겼다.
- **`harness-team diagram record [--skipped] [note ...]`** (task `diagram-record-cli`, PR #92). 다이어그램 옵트인의 **기록**
  단계 — artifact 한 줄 + plan 체크박스 닫기 — 를 CLI가 소유한다. `harness-diagram.md` 7번·`harness-task.md` 6번·
  `harness-ship.md` Record가 같은 한 줄을 세 가지 문구로 들고 있었고(`미실행 — 도구 없음 (날짜)` /
  `"다이어그램 미실행 — 도구 없음"` / `미실행 (… — 날짜)`), plan 닫기는 두 곳에 나뉘어 있었다. 산출물이 없으면 생성으로
  기록하지 않고(exit 1), `--skipped`는 사유가 필수이며, plan에 다이어그램 단계가 없으면 거부한다 — 옵트인은 plan 단계
  추가로 남기는 사용자 결정이라 기록 명령이 만들지 않는다. 두 번째 기록부터는 `갱신`으로 적되 파일 상태가 아니라
  artifact 기록으로 판정한다. probe(세션에 노출된 스킬)·degrade(건너뛸지)는 산문에 남는다.
  `review.mjs`의 fence 추적 삽입을 `insertBeforeHeading`으로 일반화해 공유했다 — `insertReviewBlock` 동작은 그대로다.

### Fixed
- **`harness-team review`가 base를 `origin/main`으로 하드코딩하던 것** (task `scope-resolve-cli`, PR #91). 기본 브랜치가
  `master`·`develop`인 저장소에서 그 ref가 없으면 죽고, **동명의 낡은 로컬 브랜치가 있으면 엉뚱한 diff를 조용히 리뷰**했다.
  같은 저장소의 `remote-task.mjs`는 이미 올바르게 판정하고 있었으므로 취향 차이가 아니라 불일치였다. 폴백을 두 갈래로
  갈랐다 — origin이 있으면 `origin/HEAD` → `origin/main` → `origin/master` 중 **실재하는 것만**, 하나도 없으면 로컬로
  때우지 않고 에러. 로컬 `main`은 origin이 아예 없을 때만 base다. `isSyncedWithDefault`(`summary --write` 가드)의 무폴백은
  의도적으로 통일하지 않았다 — 후보를 넓히면 낡은 `origin/master` tip에 선 브랜치까지 `--write`가 열린다.

- **슬래시 커맨드 개수를 23으로 적어 둔 문서 4곳** (`README.md` 3곳, `docs/prerequisites.md`) — 실제는 25개다.
  `/harness-observe`(0.26.0)·`/harness-promote`(0.27.0)가 들어온 뒤 11개 릴리스 동안 밀려 있었다. 이 표면에는 가드가 없다.
- **`docs/harness-workflow-simulation.html`의 전체 스킬 로스터에서 빠져 있던 커맨드 2종** — 위 두 개가 표에 없어
  "무엇이 있는지" 확인하러 온 독자가 그 존재를 알 수 없었다. 행을 추가하고 산문 개수를 맞췄으며, 절 제목의
  `(0.21.0)` 시점 표기는 지웠다 — 번호가 한 곳에만 있어야 틀릴 곳도 한 곳이다.
  (이 파일의 hero 배지·🆕 배너는 아래 항목에서 함께 현행화했다.)
- **`docs/harness-workflow-simulation.html`이 0.23.0에 머물러 있던 것** — hero 배지를 `v0.39.1`로 올리고
  🆕 배너에 `0.24.0–0.39.1` 4개 그룹을 추가했다. 배너가 새로 말하는 사실과 본문이 어긋나지 않도록 세 곳을
  함께 고쳤다: `done`의 리뷰·검증 증거는 `meta.reviews[]`가 정본이고 구 task만 마커로 판정한다(0.37.0),
  `--force`는 무시된 issue가 있으면 `forcedAt`·`forcedIssues`를 남긴다(0.34.0), 원장 `--write`는 브랜치 이름이
  아니라 HEAD 커밋이 `origin/HEAD`와 같은지로 판정한다(0.30.0). D6 검증 엔진 목록에 남아 있던 `gemini`는
  0.24.0 D7에서 제외된 것을 병기했다. 관례대로 `docs/harness-workflow-simulation-0.39.1.html` 스냅샷을 만들고
  `docs/index.html`에 등재했다. 종결 가드 7종 구성은 소스 대조 결과 0.21.0 이후 불변이라 개수는 그대로 뒀다.

### Changed
- **`origin/HEAD` 읽기 3벌을 `readOriginHead` 하나로** (`src/git-default-branch.mjs`, task `default-branch-primitive`,
  PR #91). 기존 테스트 파일 무수정으로 전원 통과 — 단, 그 "동작 변화 0"은 커버된 범위 안에서만 참이었다(비표준
  `origin/HEAD`에서 거짓, codex 리뷰가 잡아 회귀 테스트 추가).

## [0.39.1] - 2026-09-13

### Fixed
- **커밋 게이트 훅(`pre-commit-check.sh`)이 git 전역 옵션·셸 연산자로 우회되던 것.** `*"git commit"*` 부분 문자열
  검사라 `git -C . commit`·`git --no-pager commit`이 검증 없이 exit 0으로 통과했다(2026-09-13 Codex 전체 분석 P2, 재현).
  `block-dangerous-git.sh`와 같은 `GIT` 전역 옵션 정규식으로 교체하고, 토큰 경계는 **"단어 문자가 아니면 전부"**
  (`([^[:alnum:]_-]|$)`)로 정의했다 — 구분자를 열거하면 `;`→`>`처럼 빠진 글자마다 새는 것을 codex 리뷰가 두 라운드
  연속 잡았다. `git commit; echo`·`git commit>/dev/null`·`bash -c 'git commit'`까지 게이트가 돈다. `git commit-tree`는
  비대상. (task `hook-git-opts-init-cancel`, PR #89)
- **파괴적 git 차단 훅(`block-dangerous-git.sh`)이 셸 연산자로 우회되던 것.** 같은 `END` 경계가 공백·끝·`"`만 인정해
  `git push --force;echo`·`git push -f; echo`가 exit 0으로 통과했다. 위와 같은 경계로 교체 — `-`는 단어 문자라
  `--force-if-includes` 허용은 유지. **restore의 허용 판정만은 공백·끝(`SAFE_END`)으로 좁혔다** — 넓힌 경계를 허용
  방향에도 쓰면 `git restore -S'W' f`(셸이 인용 제거 후 `-SW`로 넘김)가 staged로 오판돼 워킹트리 덮어쓰기가 통과한다
  (codex 리뷰 P1). 차단 방향은 fail-closed로 넓히고 허용 방향은 좁게 두는 것이 원칙이다. (task `dangerous-git-end-boundary`, PR #90)
- **`init`의 최종 "Apply?"에 `n`을 답해도 `.harness/config.json`이 남던 것.** `ensureUsername`이 이름을 확정하는 즉시
  파일을 썼다. `resolveUsername`(결정)·`saveUsername`(저장)으로 나누고 init은 적용 단계에서만 저장한다. `sync`는 종전대로.
  (PR #89)
- 두 훅의 직전 배포 판을 `tests/fixtures/stock-hooks/pre-git-opts/`·`pre-end-boundary/`에 보존하고 `KNOWN_STOCK_HOOK_SHA256`에
  추가했다 — 설치본은 `harness-team migrate`의 refresh 경로로 갱신된다(D8).

### Added
- **팀 전달용 온보딩 키트 4종** (`docs/harness-onboarding-checklist.html`·`harness-kickoff-deck.html`·`harness-cheatsheet.html`·
  `harness-operations-playground.html`, `docs/index.html` 등재) — 진입로·체크리스트·킥오프 덱·치트시트. (PR #87)
- 인라인 스크립트가 있는 산출물 3종(킥오프 덱·온보딩 체크리스트·운영 플레이그라운드)에 DOM 스텁 테스트
  (`tests/helpers/html-script.mjs`) — 상태·문자열 회귀만 잡는다; clipboard 권한·focus·layout은 보장하지 않는다. (PR #88)

## [0.39.0] - 2026-09-12

### Changed
- **검증 프레이밍 프롬프트의 정본을 src로 옮겼다** (`src/commands/review-prompts.mjs`, task `framing-prompts-in-src`).
  0.37.0은 공용 리뷰 프롬프트만 src 상수로 두고 프레이밍 5종은 "문서를 읽어 파일에 옮겨 쓴 뒤 `--prompt-file`"로
  남겼다 — 그 옮겨 쓰기 단계가 kind와 실제로 엔진에 간 프롬프트 사이에 기록되지 않는 변형을 끼웠고,
  contrarian·simplifier·shipcheck는 리터럴 블록조차 없이 "표+산문을 조합하라"였다. 이제
  `harness-team review <engine> --framing <접미사>`만으로 실행되고, 각 커맨드 문서의
  `<!-- harness:prompt … -->` 마커 다음 text 블록이 미러로 pin 테스트에 묶인다(문서에만 있는 고아 마커도
  잡는다). contrarian·simplifier는 scope가 `task-docs`로 고정되고(다른 값은 거부) spec/plan 경로를 CLI가
  채운다. `--prompt-file`은 override로 남는다 — kind는 그대로 `--framing`에서 온다.
- **`--rubric unit|component|integration`** — testcritic은 테스트 스킬 3종이 각자 다른 루브릭(T·C·I)을 같은
  kind로 남기므로 선택자를 추가했다. kind는 `<engine>-testcritic` 그대로이고 `meta.reviews` 항목에는
  `rubric` 필드가 있을 때만 붙는다. testcritic에 `--rubric`이 없거나, 다른 프레이밍에 붙이거나, 열거 밖이면
  엔진을 돌리기 전에 거부한다. 루브릭 행의 문구는 문서 표에서 그대로 옮겼다 — 기준 개정이 아니다.

## [0.38.4] - 2026-09-12

### Fixed
- **`commands/harness-review.md`의 인증 주장이 무조건이라 틀렸던 것.** *"부모 세션의 인증을 상속한다
  (2026-08-21 실측 검증)"* 는 **환경에 따라 다르다**: 원격 컨테이너에서는 상속했지만(0.37.0 dogfood 리뷰가
  그 경로), 데스크톱 앱 세션에서는 상속하지 않는다 — 2026-09-12 실측에서 자식이
  `Failed to authenticate: OAuth session expired and could not be refreshed`를 stdout에 내고 **exit 1**로 끝났다.
  에이전트가 그 문장을 믿고 claude 엔진을 고르면 리뷰가 실패한다(① 에이전트 행동 표면, 0.16.1 선례와 같은 모양).
  두 환경의 실측을 병기하고 대안(codex 엔진 · `CLAUDE_CODE_OAUTH_TOKEN`)을 명시했다.
- **`tests/sim/agentloop.mjs`·`skilltest.mjs` 헤더의 사유가 틀렸던 것.** "credential isolation"은 결론은 맞지만
  원인이 아니다 — 자격이 아예 없는 게 아니라 **갱신하지 못하는 store**에 닿는다. 환경 의존도 함께 적었다.
  **토큰 경로는 유지한다** — 코드가 이미 `if (token) … else ambient login`으로 조건부이고, 상속되지 않는
  환경에서는 그것이 유일한 길이다(followups가 열어 둔 "토큰 경로 제거" 선택지는 실측이 기각했다).

**코드 변경 없음** — 인증 실패는 exit 1이라 "실패한 실행은 증거로 기록하지 않는다"(0.37.0)가 이미 덮는다.

## [0.38.3] - 2026-09-12

### Fixed
- **`init`이 설치하던 Codex SessionStart 훅이 아무것도 주입하지 않던 것.** 두 가지가 틀려 있었다(2026-09-12 실측,
  `docs/chad/codex-project-hooks-probe/`): ① Codex는 훅의 **평문 stdout을 주입하지 않는다** — 훅은 실행되고
  부수효과도 남지만 출력이 모델에 닿지 않는다. ② 훅이 돌려면 **신뢰 2겹**(`[projects]`의 프로젝트 신뢰 +
  `[hooks.state]`의 훅 소스 신뢰)이 모두 필요하고, 하나라도 없으면 **오류 없이 조용히** 실행되지 않는다.
  하네스는 파일 존재만 검사하고 README에 "주입합니다"라고 적었다.
  → `session-context --codex-hook`이 `hookSpecificOutput.additionalContext` 봉투를 씌운다
  (**Claude 경로는 불변** — Claude는 평문 stdout을 읽는다). `doctor`에 `Codex hook trust` 검사를 더해
  어느 신뢰가 없는지까지 말한다(codex 설정이 없으면 침묵). 설치 건강 판정도 봉투 플래그를 요구하도록 좁혔다 —
  **주입 못 하는 훅은 healthy가 아니다**. 기존 설치는 `migrate`가 옛 커맨드를 제자리 업그레이드한다
  (출하한 적 있는 형태만 — 사용자가 쓴 훅은 건드리지 않는다). README `:111` 표·문장을 사실대로 고쳤다.

### Changed
- **e2e 샌드박스가 `CODEX_HOME`을 격리한다.** 없으면 테스트가 개발 머신의 실제 `~/.codex/config.toml`을 읽어
  샌드박스마다 새 경고가 뜨고 CI에서만 초록이 된다(`CLAUDE_CONFIG_DIR`와 같은 이유).

## [0.38.2] - 2026-09-12

### Fixed
- **`git commit --amend`가 남기던 고아 handoff 항목.** amend는 post-commit 훅을 다시 돌리므로 append만 하면
  같은 논리 커밋에 항목이 둘 남고, 첫 항목의 sha는 amend가 밀어낸 **존재하지 않는 커밋**을 가리켰다
  (0.38.0 릴리스에서 실제로 발생). 이제 amend면 마지막 항목을 교체한다 — 단 **두 조건이 모두** 참일 때만:
  ① `git reflog -1 --format=%gs HEAD`가 `commit (amend)`로 시작하고(일반 커밋·병합·rebase·checkout과 구분된다),
  ② 그 항목의 sha가 `git rev-parse HEAD@{1}`(amend 직전 HEAD)과 같다. 조건 ①만으로는 부족하다 —
  훅이 직전 커밋을 건너뛰었다면(0.38.1의 sweep 침묵) 마지막 항목은 더 이전의 진짜 커밋이다.
  **"현재 이력에 없다(ancestor 실패)"로는 판정하지 않는다** — 브랜치 전환·rebase 뒤 amend에서 다른 브랜치에
  살아 있는 커밋의 항목까지 지운다(0.38.1이 기각한 휴리스틱). 판정 불가(git·reflog·형식 파싱 실패)는 append다.
  소급하지 않는다 — 이미 남은 고아 항목은 직접 지우면 된다.

## [0.38.1] - 2026-09-11

### Fixed
- **post-commit 훅의 churn 루프.** 훅(`harness-team handoff`)은 커밋 *뒤에* `<name>-handoff.md`와
  `<user>-handoff.md`를 쓰므로 커밋 직후 트리는 항상 dirty이고, 그 변경을 쓸어 담는 커밋이 **다시 훅을 돌려**
  새 항목을 만들었다 — 트리가 깨끗해지는 지점이 없었다(0.38.0 릴리스에서 훅을 세 번 비켜 놓고 커밋해야 했다).
  이제 **핸드오프 파일만** 바꾼 커밋에는 아무것도 기록하지 않는다. 판정은 보수적이다: 병합 커밋
  (`diff-tree --name-only`는 병합에 아무 경로도 내지 않으므로 부모 수를 먼저 센다) · 빈 커밋 · git 실패는
  모두 종전대로 기록하고, `submodule.<name>.ignore=all`로 gitlink 변경이 숨는 경우는
  `--ignore-submodules=none`으로 막는다. 제외 경로는 `done` 가드와 같은 함수(`handoffRelPaths`)에서 나온다.
  **`POST_COMMIT_HOOK` 스크립트 텍스트는 불변** — 기존 설치는 플러그인 갱신만으로 고쳐진다.
- **`done` 가드의 경로 파싱 2건** (훅과 제외 집합을 공유하면서 드러난 기존 결함). ① 기본 `--porcelain`이
  비-ASCII 경로를 C-style octal로 인용하는데 파서는 바깥 따옴표만 벗겨, 비-ASCII user에서 훅이 쓴 핸드오프가
  제외 집합과 영영 불일치 → "실제 dirty"로 계산돼 **종결이 영구히 막혔다**(`.harness/config.json`의
  `config.user`는 `member.sanitize`를 거치지 않는 자유 입력이다). `--porcelain -z` + NUL 파서로 고쳤다.
  ② rename에서 목적지만 남겨 `src/real.md -> docs/<u>/<u>-handoff.md` 같은 staged rename이 제외에 삼켜지고
  **원본의 삭제를 가드가 못 봤다** — 이제 rename은 두 경로를 모두 반환한다.

## [0.38.0] - 2026-09-11

### Added
- **`harness-team migrate --adopt-reviews` — 구 task를 CLI 소유 리뷰 증거로 옮기는 인가 경로.** 0.37.0은
  `reviews` 키가 없는 구 task를 종전 판정(artifact 마커)에 두고 `review`도 키를 만들지 않는다(키 생성을 부수효과로
  두면 첫 호출 순간 기존 손 마커가 증거에서 빠진다 — 적대적 리뷰 P1). 옮기는 명시적 경로가 없던 것을 채운다.
  열린(`status !== 'done'`) 구 task마다 **"채택하면 증거에서 빠지는 검증 마커 N개"**와 그 결과(`verify: required`면
  종결 전 리뷰 재실행 필요)를 보여주고 확인을 받은 뒤에만 `reviews: []`를 넣는다. **플래그 없이는 안내 한 줄만 내고
  아무것도 바꾸지 않으며, `--yes` 단독으로도 채택하지 않는다** — 다른 migrate 단계는 구조를 옮기지만 이 단계는
  증거를 잃기 때문이다. N은 가드와 **같은 함수**로 센다: 판정 창 계산(`evidenceWindowStart`)과 verify kind 대조
  (`isVerifyKind`)를 `task.mjs`에서 추출해 가드와 공유한다.
- **"main에서 이미 종결된 task" 감지 (`done-on-main-nudge`).** 활성(또는 활성화하려는) task의 meta를
  `origin/<default>`에서 fetch 없이 읽어 `status === 'done'`이면 세 지점이 nudge를 낸다 — `session-context`(SessionStart,
  breadcrumb·TCC 대신 nudge만), `doctor`(`done on main` warning), `task <name>`(출력 첫 줄, 막지 않음). 판정은 새 모듈
  `src/commands/remote-task.mjs` 한 곳. 로컬 meta가 done이거나 로컬 `reopenedAt`이 원격 `closedAt`보다 나중(고의 재개)이면
  조용하다. 배경: 2026-09-10 두 클론이 같은 task를 각자 구현해 6커밋을 폐기한 사고 — `.harness/active.json`이 gitignore라
  하네스가 구조적으로 못 잡던 실패.

### Fixed
- **`harness-team review`의 기록 품질 3건** (0.37.0 codex 실측 리뷰 P3). ① 리뷰 블록이 EOF에 붙어 `## Reviews`가
  아니라 Learnings 절 아래에 쌓이던 것 → fence 상태를 추적해 **fence 밖** 첫 줄머리 Learnings 헤딩 앞에 삽입한다
  (엔진 출력 안의 같은 문자열을 자리로 오인하지 않는다). ② exit 0이면 stdout이 0 B여도 기록돼, 아무것도 출력하지
  않는 잘못 설정된 custom reviewer가 `verify: required`를 통과시킬 수 있던 것 → 공백뿐인 stdout은 error 패킷으로
  거부하고 artifact 파일을 만들지도 않는다(패킷에 stderr 꼬리 포함). ③ custom reviewer의 상대경로 preflight가
  process cwd 기준이라 `--target`과 조합하면 실행 가능한 reviewer가 오거부되던 것 → 첫 토큰 경로와 PATH 항목
  **양쪽**을 실행 기준(`targetDir`)으로 resolve한다.

## [0.37.0] - 2026-09-10

### Added
- **`harness-team review` — 리뷰 엔진의 실행과 증거 기록을 harness가 소유합니다.** 지금까지 `done` 가드의
  리뷰·검증 증거는 에이전트가 artifact에 손으로 append한 마커 한 줄이었고, "리뷰를 돌리지 않고 마커만
  쓰기"가 절차 안의 지름길이었습니다. 새 명령은 `harness-review.md`의 엔진 runner 표(codex·claude·custom)를
  그대로 실행하고, **성공(exit 0)한 실행만** `<name>-meta.json`의 `reviews[]`와 artifact `## Reviews`
  블록(출력 + 종전 형식 마커)에 기록합니다. 실패는 아무것도 쓰지 않습니다. `--framing <접미사>`로
  검증 프레이밍 kind를 조립하고(열거 밖은 거부), `--prompt-file`·`--scope task-docs`로 페르소나 외부 엔진
  모드를 지원합니다.

### Changed
- **`verify: required` 가드가 `meta.reviews[]`를 읽습니다.** meta에 `reviews` 키가 있으면(새 task 템플릿,
  또는 CLI가 한 번이라도 기록한 task) 손으로 쓴 artifact 마커는 검증 증거로 세지 않습니다. `review: required`는
  meta 항목·artifact 마커 어느 쪽이든 종전대로 인정합니다. `reviews` 키가 없는 구 task는 종전 판정 그대로입니다
  — 소급하지 않습니다. 위협 모델(망각·실수)은 그대로이며, 바뀌는 것은 증거를 만드는 코드 경로가 에이전트의
  절차에서 harness로 옮겨진 것뿐입니다. 리뷰 **품질**은 여전히 기계가 판정하지 않습니다.
- `harness-review.md` 3·5단계와 프레이밍 커맨드 7종(adversarial·unittest/inttest/comptest testcritic·
  ship shipcheck·contrarian·simplifier)이 마커를 손으로 쓰는 대신 CLI를 호출하도록 갱신됐습니다.

## [0.36.0] - 2026-09-10

### Fixed
- `migrate`가 설치하지 않는 훅(`observe-tools`)을 `settings.json`에 배선해 SessionStart가 없는 파일을
  가리키던 문제 — 병합 대상을 `session-context` 항목으로 좁혔다. `migrate` 단독 실행이 끝난 상태도
  그 자체로 유효해야 한다는 계약을 명시했다.
- `init` 재실행이 관리 절(`stack`·`principles` 등)의 사용자 편집을 말없이 지우던 문제 — 렌더 provenance를
  도입해 마지막 렌더 결과와 다른 절은 건너뛰고 diff를 경고한다(`--yes` 포함, 종료 코드 불변).
- `doctor`가 dangling 훅 참조를 `not present, optional`로만 보고하던 문제 — 프로젝트 내부 경로를 가리키는
  배선은 파일 존재를 검사해 경고하고, 해석 못 한 `command`는 `판정 불가`로 보고한다.

- 같은 이름의 관리 절 블록이 둘 이상인 파일을 병합하던 문제 — 마지막 블록만 해시하면서 전체를 교체해
  앞 블록의 사용자 편집이 조용히 지워졌다. 이제 marker mismatch로 거부하고 사람에게 넘긴다.
- `doctor`가 판정 불가 `command`의 원문을 출력해 환경변수·헤더의 비밀값이 로그에 실릴 수 있던 문제 —
  실행 대상만 보고한다.

### Added
- `.harness/render-state.json` — 관리 절의 마지막 렌더 해시. **커밋 대상**이다.
- `migrate`가 부트스트랩 설치본의 관리 절 원본을 `.harness/backup/managed-sections-<stamp>/`에 백업하고
  템플릿 렌더와의 diff를 경고로 보여준다.
- `.gitignore`에 `.harness/backup/` 추가 — 로컬 복구용 사본이라 커밋 대상이 아니다.

## [0.35.0] - 2026-09-09

### Added
- **observe 트립와이어 판정이 `doctor`와 SessionStart에 표면화됩니다** — 지금까지 판정은 `harness-team observe`를
  직접 실행한 사람만 봤습니다(선행 task가 범위 제외로 미뤄 둔 결정). 발화 시 `doctor`는 `observe trip wires`
  경고 1건(wire id·수치·observe 안내·루프백 nudge)을, SessionStart의 `session-context`는
  `[harness] ⚠ observe 트립와이어 발화: …` 한 줄(id·창만)을 덧붙입니다. 세 호출자가 같은 판정 함수
  (`evaluateObserveVerdict`)를 쓰므로 답이 갈리지 않습니다. **임계값·창·nudge·훅·템플릿은 바꾸지 않았고**
  task 자동 생성도 없습니다 — doctor 경고는 warn 수준이라 exit code에 영향이 없고, 로그가 없거나(not-installed)
  발화가 없으면 두 표면 모두 침묵합니다. 판정 중 예외도 SessionStart 출력을 깨뜨리지 않습니다.

### Fixed
- **`doctor`의 결정 로그(D-log) 절 검사가 fenced code block 안의 `## D<n>` 줄을 절로 세지 않습니다** —
  복사용 예시나 인용으로 코드 펜스 안에 적힌 헤딩이 있으면 실제 절이 없어도 doctor가 침묵했습니다
  (2026-09-05 codex 리뷰 P2에서 "저확률"로 미뤄 둔 후속). 검사 전에 펜스 블록을 걷어내며 판정은
  CommonMark §4.5를 따릅니다 — 닫히지 않은 펜스는 문서 끝까지 코드, 백틱 펜스의 info string에
  백틱이 있는 줄은 펜스가 아니며(그 줄을 펜스로 보면 뒤 문서를 삼켜 **거짓 누락 경고**가 납니다),
  줄 끝은 LF·CRLF·단독 CR 모두 인식합니다. 펜스 뒤의 진짜 헤딩은 그대로 절로 셉니다.

## [0.34.0] - 2026-09-09

### Added
- **`done --force` 종결에 감사 흔적이 남습니다** — 가드를 무시하고 닫은 task가 종결 이후
  정상 종결과 **기계적으로 구분되지 않던** 문제를 고칩니다. 무시한 issue는 stdout에 한 번
  출력되고 휘발해서 `<name>-meta.json`·원장·`doctor`·SessionStart 재개 후보 어디에도 남지
  않았습니다. 가설이 아닙니다 — 선행 task가 이 경로를 실제로 밟았고 우회 이력을 `plan.md`에
  **손으로** 적어 유지하고 있었습니다. meta에 `forcedAt`(ISO8601)·`forcedIssues`(무시한 issue
  원문)를 더하고, 원장은 우회 종결을 `✅ done ⚠️`로, 사용자 인덱스는 `- ✅ <task> ⚠️`로 그립니다.
  **기록 조건은 `--force` 플래그가 아니라 실제로 무시된 issue가 1개 이상인 것입니다** —
  플래그만 붙고 무시한 것이 없으면 우회가 아니므로 남기지 않습니다.

### Changed
- **원장 역파싱 정규식을 렌더링과 같은 상수에서 조립합니다** — `⚠️`는 U+26A0 + U+FE0F 두
  코드포인트라 렌더와 파서 양쪽에 손으로 적으면 한쪽에서 변이 선택자가 빠져도 **에러 없이**
  그 행만 매치에 실패합니다. 원장은 meta가 사라진 구 task의 `created`·`done` 마지막 출처라
  그 손실이 영구적입니다. 정상 종결의 표기(`✅ done`)는 접두로 보존되므로 기존 원장의 판정도
  그대로 성립합니다.
- **meta가 유실된 우회 task는 원장에서 "우회가 있었다(시각 불명)"만 복구합니다** — 시각과
  issue 원문은 지어내지 않습니다. 이 복구값은 reopen 시 meta에 굳습니다: 열린 행(`🔄 open`)은
  표시를 담을 자리가 없어, 굳히지 않으면 열린 구간에 원장을 한 번만 재생성해도 유일한 출처가
  사라지고 이후 정상 종결이 우회 없음으로 잘못 표시됩니다.
- 필드가 없는 기존 task는 **"우회 아님"이 아니라 "알 수 없음"** 으로 degrade합니다.
  렌더링은 종전과 바이트 동일하므로 원장 재생성으로 diff가 생기지 않습니다.

### 바뀌지 않는 것
- **가드의 차단 판정(`collectDoneIssues`)과 `--force` 우회 경로는 그대로입니다.** 이 릴리스는
  막지 않고 **기록만** 합니다 — 그래서 "가드의 위협 모델은 망각이지 고의가 아니다"라는
  `done-guard-window`의 확립된 결정과 충돌하지 않습니다.
- 소비자가 할 일은 없습니다. 새 필드는 다음 우회 종결 때 생깁니다.

## [0.33.0] - 2026-09-08

### Added
- **템플릿 refresh가 스킬·규칙까지 도달합니다** — 적용 범위가 정적 템플릿 16개 중 **6개에서 13개**로
  늘었습니다(`.claude/skills` 3 + `.claude/rules` 4 추가). `copyStaticAssets`가 `skipExisting`으로
  복사하는 탓에 **수정된 템플릿은 기존 설치에 영영 도달하지 않았습니다**(신규 파일은 도달 —
  `copyTree` 판정이 파일 단위라 생기는 비대칭). 그래서 `new-feature` Phase 3(수직 슬라이스 규율,
  0.32.3에 들어간 내용)이 기존 프로젝트에 배달되지 않은 채였습니다. 정책은 새로 만들지 않았습니다 —
  `refreshClaudeHooks`가 이미 쓰던 provenance 규칙(배포한 적 있는 sha256만 갱신, 나머지는
  커스터마이즈로 보아 보존)을 그대로 확장했습니다. 갱신 경로는 `harness-team migrate`입니다.
- **`doctor`가 낡은 스킬·규칙 설치본을 경고합니다** (`stale skill/rule templates`) — `next_actions`에
  `harness-team migrate`를 실어 보냅니다. 갱신 경로가 있어도 발견성이 없으면 아무도 부르지 않습니다;
  이 드리프트가 오래 눈에 띄지 않은 이유가 그것입니다. 사용자가 편집한 파일에는 경고하지 않습니다 —
  `migrate`가 고치지 않을 것을 시키면 거짓 안내이기 때문입니다.
- **결정 로그 D8** — 템플릿 갱신 정책(provenance refresh, 전면 덮어쓰기 금지)과 기각한 대안 3종,
  그리고 `legacyStock` 예외를 기록했습니다.

### Changed
- **`docs/decisions.md` 절 누락 경고가 마이그레이션 방법을 알려줍니다.** `## D8`이 검사 목록에
  들어가므로 **D8 이전에 스캐폴드된 소비자는 이 경고를 새로 받습니다.** 이 경고는 `init`·`migrate`
  어느 쪽으로도 해결되지 않습니다 — 결정 로그는 설치 후 팀이 저작하는 파일이라 하네스가 덮어쓰지
  않기 때문입니다(D8: `docs/` seed는 refresh 비목표). 문구가 그 사실과 이유, 그리고 복사해 올 원본의
  **절대 경로**를 안내합니다. 경로는 백틱으로 감쌉니다 — 플러그인이 공백 있는 경로에 설치되면
  구분자 없이는 경로 끝을 알 수 없습니다.
- **규칙 유래 검사가 stock 규칙을 건너뜁니다.** 마커 도입 이전 판은 "사용자가 스탬프를 빠뜨린 것"이
  아니라 "낡은 것"이고 처방이 다릅니다(`migrate`). 억제 전에는 같은 파일에 상충하는 지시 두 개가
  나갔습니다. 유래 없는 **사용자** 규칙은 그대로 보고합니다.

### Fixed
- **규칙 refresh가 `.cursor/rules/*.mdc` 미러를 갱신하지 않던 문제.** Claude만 새 규칙을 보고 Cursor는
  옛 규칙을 계속 읽는데, `doctor`는 `.claude`만 보므로 정상으로 돌아와 **드리프트가 스스로를
  숨겼습니다.** 외부 리뷰(Codex MAJOR)가 잡았습니다.
- **판정과 쓰기 사이의 TOCTOU, 그리고 leaf symlink 타깃 덮어쓰기.** 확인 프롬프트 사이에 파일이
  바뀌거나 leaf가 symlink로 교체되면 "stock만 덮는다"는 계약이 깨집니다. 쓰기 직전 재검증 +
  leaf symlink 거부로 막습니다. **디렉터리 symlink(공식 backup 구조)는 그대로 통과합니다.**
  외부 리뷰(Codex MAJOR)가 잡았습니다.
- **CI가 이력 의존 테스트를 검사하지 못하던 문제.** `actions/checkout` 기본값이 얕은 클론이라
  `git log`가 커밋 하나만 봤습니다. `fetch-depth: 0`으로 실제 이력을 주고, 얕은 클론에서는
  실패가 아니라 skip 하도록 고쳤습니다.

## [0.32.3] - 2026-09-07

### Changed
- **매 세션 로드되는 eager 계층에서 1,955 B를 덜어냈습니다.** `AGENTS.md` 13,215 → 11,588 B,
  `CLAUDE.md` 6,112 → 5,784 B. 24 KiB 예산 여유가 275 B → 2,230 B로 늘었습니다. 삭제가 아니라
  **이전**입니다 — `meta.json` 판정 창 상세와 다이어그램 산출물 절차는 `commands/harness-task.md`로,
  D5~D7 부연은 `docs/decisions.md`로, escalation/`--json` error 패킷의 항목 차이는
  `src/observation.mjs` 주석으로 옮겼고, 항목 8건마다 도착지를 grep으로 대조했습니다.
  상황 인식형 규칙(`§5-A` 복잡도 게이트·JIT retrieval)은 트리거가 상황 자체라 남겼습니다.
  Cursor는 `commands/`를 못 읽으면서 `plan.md`는 편집하므로, plan을 닫는 규칙은 eager에 유지합니다.
- **릴리스 필수 검증이 두 명령에서 세 명령이 됐습니다.** `MAINTAINING.md`에 `doctor`가 들어갑니다 —
  eager 예산은 `npm test`가 재지 않아 0.32.2가 64 B 초과한 채 태그까지 나갔습니다. 세 명령 모두
  `node bin/harness-team.mjs`로 부릅니다(전역 CLI는 마켓플레이스 clone이라 낡을 수 있습니다).

### Added
- **eager 상한 가드 2종** (`tests/agent-files.test.mjs`). 루트 복사본과 **소비자가 `init`으로 받는
  렌더된 템플릿** 양쪽에 17,500 B 상한을 겁니다. 렌더 쪽 가드는 외부 리뷰(Codex P2)가 잡은
  결함입니다 — 루트만 재면 템플릿의 마커 **밖** 문구가 커질 때 소비자 payload만 늘고 테스트는
  통과합니다(drift 검사는 마커 안만 비교). `doctor`의 24 KiB 경고는 머신마다 다른 전역
  `CLAUDE.md`를 포함하므로 레포가 스스로 지킬 수 있는 목표가 아니고, 이 가드가 그 자리를 메웁니다.

## [0.32.2] - 2026-09-07

### Changed
- **plan 초안의 writer와 plan.md 형식 계약을 문서에 고정했습니다.** `AGENTS.md`에 `### plan.md 계약`
  절을 새로 두어 흩어져 있던 네 가지를 한곳에 모았습니다 — `## 단계`의 체크박스가 `harness-team done`
  가드와 SessionStart 재개 후보 판정의 입력이라는 것, 다이어그램 옵트인 체크박스는 그 자체가 상태라
  지우면 안 된다는 것, `## Ontology 변경 로그`, spec의 `## Boundary contracts`·`## Done evidence`
  선언이 plan 단계와 물리는 지점. `/harness-interview`의 게이트 통과 인계 문구는 plan writer로
  `superpowers:writing-plans`를 명시하고 미설치 시 직접 작성하는 폴백을 계약으로 적었습니다.
  `harness-team task`의 안내 라인도 `/harness-interview → plan.md 작성 → 구현`으로 plan 단계를
  드러냅니다. 새 명령·새 CLI 하위명령은 없습니다.

## [0.32.1] - 2026-09-06

### Changed
- **task handoff의 완료 마커가 단일 선언에서 나옵니다.** `runDone`이 쓰고 `inferLegacyMeta`가
  읽는 `## <시각> — 완료` 마커는 지금까지 두 모듈(`src/commands/task.mjs`·`src/commands/summary.mjs`)에
  손으로 복사한 리터럴로만 묶여 있었고 그 계약을 지키는 테스트가 없었습니다. 실측 — 생산자의
  em-dash를 하이픈으로 바꾸면 `meta.json`이 없는 레거시 task가 `done` 대신 `open`으로 분류되는데
  609개 테스트가 전부 통과했습니다. 새 모듈 `src/handoff-marker.mjs`가 `renderDoneMarker`·
  `hasDoneMarker`를 소유하고 두 지점이 그것을 씁니다. **append 바이트와 정규식은 그대로라
  동작·파일 형식 변경은 없습니다.**
- **드리프트를 막는 것은 모듈이 아니라 두 방향의 테스트입니다.** 왕복(`hasDoneMarker(renderDoneMarker(ts))`)과
  바이트 모양이 *생산자* 드리프트를, 렌더러에서 생성하지 않은 **동결 fixture**가 *소비자* 드리프트를
  잡습니다. 후자는 파서를 좁혀 이미 디스크에 쓰인 과거 형태(`## 2026-01-01 — 완료`처럼 날짜만 있는
  마커)를 못 읽게 만드는 변경을 차단합니다 — 파서의 느슨함은 버그가 아니라 하위 호환 계약입니다.
  동시에 커밋 항목(`## <시각> — <sha 메시지>`)이 "…완료"로 끝나도 종결로 읽히지 않는다는 경계도
  테스트로 고정했습니다.

## [0.32.0] - 2026-09-06

### Added
- **완료 task 상태 만료 (reopen 전이).** `done`된 task를 `harness-team task <name>`으로 다시
  활성화하면 그 완료가 만료됩니다 — `meta.json`의 `status`가 `open`으로 돌아가고 `closedAt`이
  풀리며, 만료 시각이 새 키 `reopenedAt`에 기록됩니다. 출력은 `activated:`가 아니라 `reopened:`
  입니다(`--json`의 summary도 동일). 지금까지는 재활성화가 `active.json.switchedAt`만 갱신해
  **작업 중인 활성 task가 원장에서 "✅ done"으로 보였습니다.** 열린 task 사이의 평범한
  재활성화는 종전대로 meta를 건드리지 않습니다 — 그쪽까지 쓰면 0.18.1이 고친 판정 창 오탐이
  되살아납니다. 만료는 시간 경과가 아니라 전이입니다: TTL·아카이브는 도입하지 않았습니다.
- **`meta.json`이 없는 구 task도 만료됩니다.** 구 task는 완료 상태가 원장·handoff에서 추론될
  뿐이라 재활성화해도 원장이 계속 `done`이었습니다. `inferLegacyMeta`의 추론값을 굳혀
  만료시킵니다 — `created`는 원장에서 복원한 값을 보존하고, 알 수 없는 `firstActivatedAt`은
  지어내지 않습니다(구 task는 종전대로 시각 가드를 건너뜁니다).

### Changed
- **`done` 가드의 판정 창이 현재 라운드에서 시작합니다.** 후보(`reopenedAt` → `firstActivatedAt`)
  중 **처음 유효한 값**이 창의 시작점입니다. 만료된 완료를 다시 닫을 때 새 라운드의 증거만 세기
  위해서입니다 — 옛 `firstActivatedAt`을 그대로 쓰면 `git log --since`가 지난 라운드까지 훑어
  "커밋 0개" 가드가 통과 전용이 됩니다. 값이 깨졌을 때는 창을 버리지 않고 **더 넓지만 유효한
  후보로 내려갑니다**: 창이 없으면 리뷰 마커 신선도·커밋 수·테스트 변경 가드가 전부 꺼지는
  fail-open이 되기 때문입니다. 유효한 후보가 하나도 없을 때만 시각 비교를 포기합니다(구 task 경로).
  `reopenedAt`은 만료가 일어날 때만 생기므로 기존 task의 meta 형태와 판정은 그대로이고,
  `firstActivatedAt`의 "생성 시 1회만 기록" 불변식도 유지됩니다.
- **SessionStart 재개 후보 판정의 정본이 `meta.status`가 됐습니다.** 지금까지는 plan의 열린
  체크박스만 봤기 때문에 `done --force`로 닫았거나 다이어그램 옵트인 규약대로 미실행 단계를
  열어 둔 채 닫은 task가 **영구히 재개 후보로 떴습니다.** meta가 없는 구 task는 종전대로
  체크박스만으로 판정합니다(하위 호환).
- **`commands/harness-task.md`의 다이어그램 옵트인 분기가 `reopened:`를 포함합니다.**
  `created:`일 때만 묻고, `activated:`와 `reopened:`에서는 묻지 않습니다 — 옵트인 상태는
  plan.md에 이미 있고, 재개는 그 계획을 이어받는 것이지 새로 세우는 것이 아닙니다.

## [0.31.0] - 2026-09-06

### Added
- **observe 루프백 nudge** — 트립와이어가 발화하면 텍스트 출력의 `next:` 줄과 `--json`의 `next_actions`
  둘째 줄에 `harness-team task observe-<id>-<day>` 제안이 붙습니다(`<day>`는 실행일이 아니라 발화 사건의 UTC
  날짜 — 창 안의 같은 사건은 재실행해도 같은 이름). 발화를 task로 이어가는 간선이 없었고
  (exit 1과 세션 로그 추적 안내로 끝남), AI-native SDLC 플레이북의 "관측 이탈 → intent 작성" 루프에
  대응합니다. **task를 자동 생성하지는 않습니다** — 임계값(20·5·2×·3회)이 실사용 보정 전이라 오탐 task를
  만들지 않기 위해서입니다.

### Changed
- **spec 인터뷰에 Problem 축** — `/harness-spec` 인터뷰 차원에 Problem(오늘 무엇이 안 되는가·누가
  영향받는가)을 추가하고, `/harness-interview` 선행 채점의 Goal pass 근거로 기대 결과 문장과 **문제 문장**을
  함께 요구합니다. 별도 체크박스·가중치는 없습니다 — Goal 차원 안에서 발사되므로 기존 task의 자가진단
  구조는 그대로입니다. spec 템플릿 목적 절에 안내문 1줄(문제 → 영향 → 기대 결과 → 제약)이 붙습니다.
- **열린 질문 규약 `(open)`** — 답을 못 받은 질문은 spec `## 참고` 절에 `- (open) …`으로 남기고, Ambiguity
  게이트 통과 전에 답이 반영되거나 `(open → <대상>)`으로 이월 대상이 적혀야 합니다. 소스 충돌의
  `(unresolved)`와 다릅니다 — 그쪽은 요구가 둘이고 선택이 남은 것, `(open)`은 답 자체가 없는 것입니다.

## [0.30.0] - 2026-09-06

### Changed
- **`summary --write` 가드가 브랜치 이름 대신 커밋을 본다** — 브랜치 이름이 기본 브랜치가
  아니어도 HEAD 커밋이 **`origin/HEAD`가 가리키는 기본 브랜치와 정확히 같으면** 원장을 씁니다.
  그런 브랜치에는 로컬 커밋이 하나도 없어 원장 커밋이 그 브랜치 바로 위에 얹히고, 기본
  브랜치에서 쓰는 것과 결과가 같습니다. git worktree 세션은 기본 브랜치를 체크아웃할 수 없어(원본 체크아웃이
  점유) 매번 `--force`로 우회해야 했고, 우회가 습관이 되면 진짜 feature 브랜치에서도 그대로
  눌려 가드가 아무것도 막지 못합니다.
  판정은 **정확한 동일성**뿐입니다 — 앞선(ahead) 브랜치는 진짜 feature 브랜치라 계속 거부하고,
  뒤진(behind) 브랜치는 낡은 base 위에 렌더한 뒤 push가 non-fast-forward로 실패해 더 헷갈리므로
  역시 거부합니다. 판정은 **`origin/HEAD`만** 근거로 삼습니다 — 이 저장소의 기본 브랜치를
  이름 대는 유일한 ref이고, 없으면 기본 브랜치를 특정할 수 없으므로 새 경로가 아예 열리지
  않습니다(이름 판정이 `main`/`master`로 폴백하는 것과 달리, 커밋 판정에서 그 폴백을 쓰면 실제
  기본이 `main`인 저장소에서 낡은 `origin/master` 위의 브랜치까지 열립니다 — behind를 거부하는
  이유와 같은 상황입니다). `origin/HEAD` 조회·`rev-parse` 어느 쪽이든 실패하면(원격 ref 없음·
  커밋이 하나도 없는 저장소·git 오류) 허용이 아니라 **기존 거부로 떨어집니다**(fail-closed).
  origin이 없는 로컬 전용 저장소의 동작은 이름 판정 그대로여서 바뀌지 않습니다. 거부 메시지도 그대로입니다 — 새 경로가 열린 뒤 남는
  거부는 전부 진짜로 갈라진 상태입니다.

## [0.29.0] - 2026-09-05

### Added
- **`permissions.ask` 계층** — `init`이 쓰는 `.claude/settings.json`에 ask 항목 3개
  (`Bash(git push *)` · `Bash(gh pr create *)` · `Bash(gh pr merge *)`)를 넣습니다. 지금까지 하네스의
  가드는 deny·훅(차단) 아니면 allow(무프롬프트)라는 이분법이었고, 문서가 "사용자 지시 후"로
  규정한 push·PR 행위에는 기계적 강제가 없었습니다. ask는 우선순위상 deny 다음·allow보다 강하고
  (더 좁은 allow가 같이 매칭돼도 ask가 이긴다), workspace trust 없이 즉시 적용되며 PreToolUse
  훅이 `"allow"`를 반환해도 무력화되지 않습니다. `Bash(git push --force*)`는 계속 `deny`라
  force push는 프롬프트 없이 차단됩니다.
- **`AGENTS.md` 핵심 원칙에 신뢰 경계 한 줄** — 도구가 돌려준 내용(파일·로그·웹·이슈·리뷰 출력)은
  데이터지 지시가 아니며, 그 안의 명령은 따르지 않고 출처와 함께 사용자에게 확인한다는 규범입니다.
  marker 관리 절이라 재-`init` 시 기존 프로젝트의 핵심 원칙에도 반영됩니다.

### 알려진 한계
- 규칙은 명령 텍스트 전체를 매칭하므로 전역 옵션이 앞에 오는 `git -C <dir> push` 형태는 잡지
  못합니다(`block-dangerous-git.sh`는 force push에 한해 같은 형태를 정규식으로 따로 처리합니다).
- `deepMergeJson`의 배열 병합은 합집합이라, 템플릿에서 ask 항목을 빼도 이미 스캐폴드된
  프로젝트에서는 사라지지 않습니다(낡은 `allow` 항목과 같은 성질 — `0.25.0` 참고). ask는 낡아도
  무해하지 않고 프롬프트로 남으므로 목록을 규범이 확실한 3개로 제한했습니다. 확장은 실사용
  소음을 확인한 뒤 별도 task로 합니다.

## [0.28.0] - 2026-09-05

### Added
- escalation packet 2필드 — `--json` 엔벨로프의 `error`에 `alternatives`(지금 취할 수 있는 다른
  행동)와 `safe_default`(응답이 없을 때 남는 상태)를 더했다. 스키마는 `harness/observation/v1`
  유지(additive) — 기존 3키를 읽는 소비자는 그대로 동작한다.
- `CLAUDE.md` §5-A 복잡도 게이트가 escalation 패킷 5항목(결정 요청·권장안·시도한 대안·기다림의
  비용·안전 기본값)을 규정한다 — 기존 "1줄 권유"를 대체한다.

### Changed
- 에러 엔벨로프를 만드는 생산자 9곳이 공용 `buildErrorPacket`/`renderErrorPacket`을 경유한다.
  필드를 빠뜨리면 `TypeError`로 즉시 드러나고, 리터럴 `root_cause:` 사용은 테스트가 막는다.
- text 출력에 `alternatives:`·`default:` 줄이 추가된다(빈 `alternatives`는 줄을 내지 않는다).
  `harness-team done` 가드의 `--force` 안내는 `stop:`에서 `alternatives:`로 옮겼다.

## [0.27.0] - 2026-09-05

### Added
- **`harness-team rules promote` / `/harness-promote` — retro → rules 승격 경로** — `harness-team retro`는 활성 task `artifact.md`의
  `## Learnings`에 append만 했고 학습을 `.claude/rules`로 올리는 코드 경로가 없었습니다(외부 6층 플레이북 비교 분석의 권고 ②).
  새 하위명령이 Learnings 항목을 번호 목록으로 보여 주고(`rules promote`, read-only), 사용자가 고른 항목을
  `rules promote <n> --name <slug> [--paths a,b]`로 `.claude/rules/<slug>.md`에 복사한 뒤 cursor 미러를 재생성합니다. 규칙 본문 첫 줄에
  유래 마커 `<!-- harness:rule origin=<user>/<task> since=<YYYY-MM-DD> -->`가 붙고, artifact 원 항목 끝에는 `(→ rules/<slug>.md, <날짜>)`가
  남아 재승격을 거부합니다. 승격 대상 판단은 사용자 승인이며 LLM 자동 승격은 없습니다. 기존 규칙 파일은 덮어쓰지 않고 artifact 항목은 지우지 않습니다. 대상 이름이
  파일·symlink로 이미 점유돼 있으면(dangling symlink 포함) 거부하고, artifact 표기 쓰기가 실패하면 방금 쓴 규칙을 되돌립니다.
  `--json`은 `harness/observation/v1` envelope입니다.
- **doctor `rule provenance` 경고** — `.claude/rules/**/*.md` 중 유래 마커가 없는 파일을 나열합니다(warning, exit code 영향 없음).

### Changed
- **규칙 템플릿 4종에 유래 마커** — `templates/.claude/rules/{navigation,state-management,styling,testing}.md` 본문 첫 줄(frontmatter 뒤)에
  `<!-- harness:rule origin=harness-aijient-team/templates since=2026-09-05 -->`가 들어갑니다. 이전에 설치된 사본은 doctor가 경고하며, 같은 줄을 직접 추가하면 됩니다.
- **CLAUDE.md 템플릿 자기개선 루프 절** — 반복되는 학습을 `/harness-promote`로 승격하라는 한 줄을 추가했습니다(`init` 재실행으로 `workflow` 관리 구획에 전파).

## [0.26.0] - 2026-09-05

### Added
- **`harness-team observe` — 관측 로그의 첫 소비자** — observe-tools 훅은 도구 호출마다 `.harness/observability/v1/<day>/*.jsonl`을
  써 왔지만 읽는 코드가 없었습니다(외부 6층 플레이북 비교 분석의 권고 ①). 새 read-only 하위명령이 창(기본 7일, `--days 1..14`) 안의
  레코드를 일별·task별·도구 분류별로 집계하고(text는 호출·완료·failed·denied·실패거부율·p95·interrupted 열, `--json`은 succeeded·p50·바이트·usage 토큰까지), 트립와이어 2종 —
  `failure-rate-2x`(오늘 완료 ≥20·실패+거부 ≥5·비율이 직전 날들 평균의 2배) · `repeat-failure-3x`(한 세션에서 같은 도구 3회 실패) —
  를 판정합니다. 발화하면 exit 1이라 훅·CI가 센서로 쓸 수 있습니다. task 참조는 로컬 `.key`와 `docs/<user>/<task>/`로만 되돌리고
  도구 이름은 복원하지 않으며, 깨진 줄·버전 불일치·심볼릭 링크는 건너뛰고 셉니다. `/harness-observe` 슬래시 명령과 Codex
  `harness-observe` 스킬이 함께 들어갑니다. (task `observability-consumer`)

## [0.25.0] - 2026-09-05

### Changed
- **`init`이 쓰는 `.claude/settings.json` 권한 목록이 감지된 패키지 매니저·스택을 따릅니다** — 템플릿에 `pnpm test`·
  `pnpm add *` 등 pnpm 전용 8개와 Expo 전용 항목(`pnpm expo start`·`npx expo install *`, `Edit(./ios/**)` deny)이 고정돼 있어
  npm·yarn·bun 프로젝트는 쓸모없는 항목을 받고 실제 명령은 허용되지 않았으며, 순수 Node·Python 프로젝트에도 Expo 항목이
  들어갔습니다(RN 전용 rules를 스택으로 게이트한 0.23.0 수정과 불일치). 이제 템플릿에는 pm·스택 무관 항목만 남고
  (`templates/.claude/settings.json`), 새 순수 함수 `stackPermissions`(`src/settings-permissions.mjs`)가 스택 프로필의
  install·add·test·lint·typecheck 명령을 허용 항목으로 만들며, RN 계열(`react-native`·`expo`)에만 Expo allow 3종과
  `ios/android` deny 2종을 더합니다. RN 판정은 `excludesRnRules`와 같은 입력(명시 `--stack` > 감지값)이고 `RN_STACK_IDS`는
  새 모듈에서 공유합니다. TypeScript인데 typecheck 스크립트가 없으면 pm별 exec 접두로 `tsc --noEmit`만 허용합니다
  (`npx`·`yarn`·`pnpm`·`bunx`). **알려진 한계**: 기존 settings와의 병합은 합집합이라 이미 스캐폴드된 프로젝트의 옛
  `pnpm …` 항목은 남습니다(무해하지만 낡음) — 필요하면 손으로 지우십시오. 자동 제거는 별도 결정으로 둡니다.
  (task `scaffold-pm-permissions`)

### Fixed
- **`doctor`의 결정 로그 검사가 D6·D7 절 누락도 경고합니다** — `docs/decisions.md`에 D6(적대적 검증)·D7(멤버 제외)이
  추가된 뒤에도 `DECISION_HEADINGS`는 D2/D4/D5에 머물러 있어, 그 이전에 스캐폴드된 프로젝트는 AGENTS.md 코어가
  가리키는 절이 없어도 doctor가 침묵했습니다(스캐폴드는 기존 파일을 덮어쓰지 않으므로 이 경고가 유일한 신호).
  부재 메시지가 나열하는 절 ID도 같은 상수에서 파생해 재드리프트를 막습니다. (task `doctor-decision-headings`)

## [0.24.0] - 2026-09-03

### Removed
- **BREAKING — `apply` 명령을 삭제했습니다** — `runInit`의 별칭이었고(`src/commands/apply.mjs`), `init`이 마커 병합·JSON
  deep-merge로 멱등이라 재실행 동사를 둘 이유가 없었습니다. `/harness-apply` 슬래시 커맨드와 Codex `harness-apply`
  스킬도 함께 사라졌습니다. 기존 프로젝트에는 `init`을 다시 실행하면 됩니다(사용자 텍스트·기존 hooks/rules 보존).
  doctor·migrate가 안내하던 `harness-team apply`는 전부 `harness-team init`으로 바뀌었습니다.
- **BREAKING — OpenCode·Gemini를 하네스 멤버에서 제외했습니다 (D7)** — `GEMINI.md`·`.opencode/opencode.json` 스캐폴드, 역할표 행,
  doctor의 외부 도구·파일 검사, `.gitignore` 항목, 백업 스크립트 ITEMS, 리뷰 엔진 목록(`codex`·`claude`·`custom`)과
  probe 폴백 체인(codex → claude)에서 모두 뺐습니다. `migrate`는 레거시 `GEMINI.md` alias를 다시 만들지 않고
  제거만 합니다. 근거와 재도입 조건은 `docs/decisions.md` D7에 있습니다.

### Fixed
- **관측 훅이 공백·비ASCII 경로에서 조용히 아무것도 기록하지 않던 결함** — `observe-tools.mjs`의 entry 게이트가
  `URL.pathname`(퍼센트 인코딩)과 `resolve(argv[1])`을 비교해 `Mobile Documents` 같은 경로에서 절대 같지 않았습니다.
  `fileURLToPath`로 비교합니다. 이 파일과 `boundary-checkpoint.sh`가 `migrate`의 stock 훅 갱신 목록에 없어 고쳐도
  기존 설치본에 도달할 경로가 없었기에, 둘을 `REFRESHABLE_HOOK_FILES`와 sha 표에 편입하고 doctor CHECKS에
  `block-dangerous-git.sh`·`observe-tools.mjs`를 추가했습니다.
- **마커가 한쪽만 남은 에이전트 파일을 두 번 `init`하면 사용자 텍스트가 지워지던 결함** — 1차는 "섹션 없음"으로
  블록을 끝에 붙이고, 2차는 옛 begin부터 새 end까지를 통째로 치환해 `harness:user` 영역까지 삼켰습니다.
  `mergeMarkdown`이 begin/end 개수 불일치를 거부하고, `init`은 그 파일을 건너뛰며 경고합니다.
- **boundary checkpoint 차단 사유가 Claude에게 보이지 않던 결함** — 실패 출력이 stdout뿐이었는데 Claude Code는 exit 2에서
  stderr만 보여줍니다. checkpoint 경로에서 stderr로도 미러합니다. 또 `Edit|Write`로 배선된 훅이 `Write`를 무시해
  plan 전체를 다시 쓰며 checkbox를 채우면 검사가 돌지 않던 것을 고쳤습니다(`- [X]` 대문자 포함).
- **`.claude/hooks/block-dangerous-git.sh` 우회·오탐** — `git push -fu`·`+refspec`·`git -C <dir> push -f`·
  `push --delete`/`:branch`·`branch --delete --force`·`restore --staged --worktree`·`stash drop|clear`를 막고,
  `--force-if-includes`(안전장치)·`restore -S`·`push -u`·`git log | grep "push -f"`는 통과시킵니다.
  `protect-files.sh`는 경로 경계를 보도록 바꿔 `.envrc`·`src/dev.env.md`·`src/android/builder.ts`·`android/build.gradle`
  편집이 더는 막히지 않습니다(`.env.*`는 settings deny와 같은 범위로 계속 보호).
- **post-commit 훅이 worktree·`core.hooksPath`(husky 등)에서 설치되지 않거나 git이 읽지 않는 곳에 쓰이던 결함** —
  `git rev-parse --git-path hooks`로 실제 hooks 디렉터리를 찾고, "harness"라는 단어만으로 설치됨으로 오판하던
  마커 판정을 `harness-team handoff` 줄로 좁혔습니다.
- **스택 감지** — package.json만 있으면 무조건 TypeScript로 판정하던 것을 tsconfig·typescript 의존성 기준으로
  고쳤고(이 저장소의 AGENTS.md도 이제 JavaScript라고 말합니다), `bun.lock`(텍스트 lockfile)을 bun으로 감지합니다.
  `--stack`은 허용 목록 밖의 값을 exit 2로 거부하고, JS 계열 override는 감지된 패키지 매니저·스크립트를 유지합니다
  (예전에는 모든 명령이 `(configure)`로 지워졌습니다). React Native 전용 rules 4종은 **감지된** stack이 RN 계열일 때만
  설치됩니다 — 예전에는 `--stack`을 명시하지 않으면 Node·Python 프로젝트에도 Expo 규칙이 들어갔습니다. 그 결과
  비-RN 프로젝트에는 `.cursor/rules` 미러가 생기지 않습니다(미러할 규칙이 없으므로).
- **`.gitignore`가 `.harness/`를 통째로 무시해 README가 커밋을 권하는 `backup.json`을 커밋할 수 없던 모순** —
  `.harness/active.json`·`.harness/config.json`·`.harness/observability/`만 무시합니다.
- **`/harness-task done`이 "done"이라는 task를 만들던 문서 결함** — 커맨드 문서의 유일한 실행 줄이 `task $ARGUMENTS`였습니다.
  첫 토큰 `list`·`done`·`handoff`는 별개 하위명령으로 분기하도록 문서를 고쳤습니다.
- **`boundary-checkpoint.sh`가 전역 CLI 부재 시 매 Edit마다 exit 127 에러를 띄우던 것** — SessionStart·post-commit 훅과 같은
  정책으로 조용히 통과하고, doctor의 hook CLI 검사가 `boundary`까지 확인합니다. 파일 모드도 실행 가능(100755)으로 고쳤습니다.
- 문서 정정 — `/harness-review` description이 YAML 주석(`#`)으로 잘리던 것, `sync`가 "symlink 재생성·양방향 동기화"라고
  세 곳에서 주장하던 것(실제는 단방향 미러 + post-commit 훅 재설치), `done`이 task_summary를 갱신한다는 README 문장,
  `init`의 gitignore 미리보기가 실제 목록과 다르던 것, `prerequisites.md`의 devDependencies 서술, `harness-retro`만
  PATH의 CLI를 부르던 것, `harness-release.md`에 MAINTAINING 문서 단계 포인터가 없던 것, `verify` 템플릿 스킬의 `pnpm`
  하드코딩(AGENTS.md `## 명령` 절을 읽도록), `styling.md`의 `Animated` 귀속, `delete.sh`/`clone.sh`의 접두 매치.

- **codex 1차 리뷰가 잡은 후속 결함 6건** — (P1) `block-dangerous-git.sh`가 값 없는 전역 옵션(`--no-pager`·`-p`)과 공백 분리
  `--work-tree <dir>` 프리픽스를 통과시키던 것(원래 패턴에서도 통과하던 사전 결함); (P2) `mergeMarkdown`이 마커 개수만 보고
  `end … begin` 순서 오류를 통과시키던 것 → 문서 순서로 교대·비중첩 검증; (P2) boundary Write 판정이 순증 비교라
  `[ ]→[x]`+`[x]→[ ]` 스왑을 놓치던 것 → 항목 단위 판정; (P2) `settingsHasBoundaryCheckpoint`가 matcher `Edit`만으로
  정상 판정하던 것 → doctor는 Edit·Write 둘 다 요구(migrate는 Edit-only 커스터마이즈를 존중); (P2) post-commit 훅 설치
  판정이 주석 줄의 `harness-team handoff`로도 성립하던 것 → 비주석 줄만; (P3) `--stack` 도움말 목록을 `KNOWN_STACK_IDS`에서 생성.

### Changed
- `--json` 도움말이 `summary`도 나열합니다. `--stack` 허용 목록은 `KNOWN_STACK_IDS`에서 렌더합니다(`expo`·`go` 포함).
- 플러그인 소스 저장소가 자기 하네스를 dogfood하지 않는 관행을 D7에 결정으로 기록했습니다.


## [0.23.1] - 2026-09-01

### Fixed
- **`doctor`의 eager 계층 측정이 실제 상시 로드량을 재도록 고쳤습니다** — 프로젝트 `AGENTS.md`+`CLAUDE.md`만
  세던 `EAGER_TIER_MAX_BYTES`(24 KiB) 검사에 **프로젝트 `.claude/CLAUDE.md`** 와 **사용자 전역 `CLAUDE.md`**
  (`CLAUDE_CONFIG_DIR ?? ~/.claude` 아래)를 더합니다. 셋 다 매 세션 무조건 로드되는 같은 계층인데
  측정에서 빠져 있었습니다.
  - **결함의 근거는 "지금 임계를 넘었다"가 아니라 "넘어도 doctor가 그것을 볼 수 없다"는 사각지대 자체입니다.**
    파일마다 임계를 따로 두면 "프로젝트 15,968(통과) + 전역 8,734(통과) = 24,702(초과)"가 두 줄 모두
    green으로 빠져나갑니다 — 그래서 **예산은 합계에 겁니다.** 컨텍스트 윈도우는 바이트의 출처를
    구분하지 않습니다. 이 변경으로 특정 머신이 바로 노랗게 변하는지는 성공의 척도가 아니며,
    검증은 `CLAUDE_CONFIG_DIR`로 fixture를 가리키는 결정론적 테스트가 담당합니다.
  - 경고 문구가 **파일별 내역**과 **전역 파일의 해결된 실제 경로**를 함께 출력합니다 —
    `CLAUDE_CONFIG_DIR`이 설정되면 `~/.claude`가 아니므로 라벨만으로는 조치 대상을 찾을 수 없습니다.
    처방도 나뉩니다: 프로젝트 파일에는 "절차를 lazy 정본으로" 안내가 붙고, **전역 파일에는 사실만
    보고합니다** — 프로젝트 밖(사용자 소유)이라 하네스는 **읽기만 하며** 조치는 사용자 판단입니다.
  - 전역 파일 **부재·읽기 불가(디렉터리 등)** 시 조용히 건너뛰고 기존 동작을 그대로 유지합니다 —
    CI·컨테이너·새 머신에서 흔한 정상 상태입니다. `CLAUDE_CONFIG_DIR`이 절대경로가 아니면
    (Claude Code 자신도 거부하는 값) 전역 항목을 건너뜁니다 — cwd 기준으로 풀려 프로젝트
    `CLAUDE.md`를 이중 계산하는 것을 막습니다.
  - 여전히 **warning이지 fail이 아닙니다** — 크기만 재고 자동 요약·삭제는 하지 않습니다(0.23.0 판단 유지).
  - `checkEagerTierSize(targetDir, env = process.env)`로 서명을 넓혀 테스트가 격리된 config home을
    주입합니다. 없으면 테스트가 **실행 머신의 진짜 `~/.claude/CLAUDE.md`** 를 읽어 머신마다 결과가 달라집니다.
    e2e·sim 샌드박스 env 빌더(`tests/e2e/sandbox.mjs`, `tests/sim/agentloop.mjs`,
    `tests/sim/codex-agentloop.mjs`)도 같은 이유로 `CLAUDE_CONFIG_DIR`를 핀합니다 — 기존
    `CLAUDE_PLUGINS_ROOT` 핀과 같은 논리입니다. 핀이 없으면 `doctor status === 'success'` 단언이
    레포 밖 파일에 물려, **CI는 green인데 로컬만 red**가 됩니다(외부 리뷰에서 발견·재현).
  - 경고의 처방은 **기여 바이트가 큰 계층부터** 말합니다 — 프로젝트가 10 B, 전역이 24 KiB인
    상황에서 "프로젝트 파일은…"으로 시작하면 초과를 만들지 않은 파일로 독자를 보냅니다.

### Changed
- **`docs/harness-task-guide` 0.23.0 현행화 + 두 가이드 footer 기준 버전 상향.**
  task 가이드의 `doctor` 서술에 0.23.0의 **eager 계층 크기 경고**(`AGENTS.md`+`CLAUDE.md` 합산 24 KiB
  초과 시 경고)를 더했습니다 — **fail이 아니라 warning이라 doctor는 계속 green**이고 대응은 지시 삭제가
  아니라 절차를 lazy 정본으로 옮기는 것이라는 점까지 적었습니다. 세션 nudge 서술에는 재개 후보가
  `plan.md` mtime 순 **최대 8개**로 잘리고 나머지는 `… 외 N개`로 접힌다는 캡을 명시했습니다 —
  **3택 자체는 바뀌지 않았다**는 점을 문장에 못박아 캡을 프롬프트 변경으로 오해하지 않게 했습니다.
  - `harness-fleet-guide`는 **내용을 바꾸지 않았습니다.** 0.23.0 대조에서 고칠 것이 없다고 확인했을
    뿐이라 footer를 `0.23.0 기준 갱신`이 아니라 **`0.23.0 기준 점검`**으로 적었습니다 — 갱신이라고
    쓰면 하지 않은 일을 기록하는 것이 됩니다. `실측 표기는 2026-08-11 확인`은 재측정하지 않았으므로
    그대로 뒀습니다.
  - `docs:check`는 `harness-overview.html`만 검사하므로 이 두 가이드의 footer에는 가드가 없습니다 —
    낡음을 잡아 주는 것은 절차뿐입니다.
  - 이 변경은 ② 소비자 문서라 **별도 릴리스를 하지 않습니다.** 다음 릴리스에 딸려 갑니다.
  - **0.23.1 발행 시점에 한 번 더 고쳤습니다.** 이 가이드의 `doctor` 절은 검사 목록을
    누적 서술하는 **현재 동작 레퍼런스**라, 위 Fixed 항목이 측정 범위를 넓힌 순간
    "`AGENTS.md`+`CLAUDE.md` 합산"이라는 서술이 틀린 사실이 됩니다. 네 파일 합계·전역 파일
    읽기 전용·부재 시 skip을 한 문단으로 더하고 footer를 `0.23.1 기준 갱신`으로 올렸습니다.
    `docs/harness-workflow-simulation`의 같은 문장은 **고치지 않았습니다** — 그쪽은
    `0.23.0` 라벨이 붙은 릴리스 이력 배너의 항목이라 "0.23.0이 무엇을 했나"로서 여전히 참입니다.
- **`docs/harness-workflow-simulation` 0.23.0 현행화 + 스냅샷 추가.**
  이 문서도 hero 배지·배너·footer가 `v0.21.0`에 멈춰 있었습니다(overview와 같은 하드코딩 패턴이지만
  이쪽은 템플릿 없이 파일을 직접 관리합니다). 본문 워크플로우 서술은 손대지 않았습니다 — 0.23.0이 캡을
  건 것은 활성 task가 **없을 때**의 nudge인데 이 시뮬레이션은 활성 task 분기만 보여주므로 서술이 여전히
  정확하기 때문입니다. 그 사실을 배너에 한 줄로 명시해 독자가 캡을 이 흐름에 잘못 적용하지 않게 했습니다.
- **`docs/harness-overview-0.23.0.html` 버전 스냅샷 추가 + `docs/index.html` 등재.**
  이 시리즈의 마지막 스냅샷은 0.21.0이었습니다. 스냅샷은 태그 시점 생성물이 아니라 **그 버전 기준으로
  현행화된 overview의 사본**입니다 — 0.21.0 스냅샷도 태그가 아니라 사후 문서 정합화 커밋에서 떴고,
  태그 시점 파일은 배지가 `v0.18.1`이었습니다. 이번 스냅샷은 배지·배너·footer가 0.23.0으로 맞춰진
  현행 overview와 바이트 동일합니다.
- **릴리스 절차 5단계에 가드 없는 문서 표면 2종의 갱신을 명시.**
  `docs/harness-overview.template.html`의 hero 배지·최신 그룹 배너 산문·footer는 생성물이 아니라
  **템플릿에 하드코딩**돼 있어 `docs:generate`가 손대지 않습니다(자동 갱신되는 것은 커맨드·파일
  인벤토리뿐). 그래서 `docs:check`가 green이어도 낡습니다. `docs/index.html`의 what-changes 목록도
  가드가 없어 빠뜨리면 새 릴리스 노트가 문서 허브에서 도달 불가가 됩니다.
  - 근거는 실제 재발입니다 — **0.22.0과 0.23.0이 연속으로** 이 템플릿을 놓쳐 배지가 두 세대
    (`v0.21.0`) 밀린 채 발행됐고, 0.23.0 릴리스 직후 점검에서야 잡혔습니다. 두 릴리스 모두
    `docs:check`는 green이었습니다.
  - 절차에 **결합 강도 순서**를 함께 적었습니다: `what-changes-*`(3방향 강제) >
    `harness-overview`(생성+pin, 산문은 무방비) > `prerequisites.md`(doctor 양방향) >
    `index.html`·simulation·guide류(가드 0). 가드가 약한 표면일수록 절차가 유일한 방어선입니다.
  - 이 변경 자체는 ③ 메인테이너 전용이라 **릴리스하지 않습니다.** 다음 릴리스에 딸려 갑니다.
- **워크플로우 다이어그램 문서 2종 추가 + `docs/index.html`·README 문서 표 등재.**
  `docs/harness-workflow-diagrams.html`(mermaid 5관점 — 플로우차트·역할 스윔레인·시퀀스·상태·
  gitGraph)과 같은 워크플로우를 정적 inline SVG 5단면으로 그린 `docs/harness-workflow-schematics.html`
  입니다. **두 벌인 이유는 렌더 환경이 갈리기 때문입니다** — mermaid 판은 렌더에 JS가 필요해
  브라우저에서만 보이고, Obsidian 볼트는 script를 제거하므로 볼트에서 읽는 독자에게는 SVG 판이
  유일하게 렌더되는 사본입니다.
  - 이 변경은 ② 소비자 문서라 **별도 릴리스를 하지 않았습니다.** 이 릴리스에 딸려 갑니다.
- **`docs/harness-overview-0.23.1.html` 스냅샷은 뜨지 않았습니다 — 근거를 남깁니다.**
  스냅샷의 정의는 "그 버전 기준으로 현행화된 overview의 사본"인데, 재생성한
  `harness-overview.html`과 `harness-overview-0.23.0.html`의 차이는 hero 배지·배너 제목·
  배너 한 줄·footer **4곳뿐**이고 커맨드·파일 인벤토리는 바이트 동일합니다(슬래시 커맨드 24개 그대로).
  이 시리즈는 릴리스마다가 아니라 **내용이 실제로 갈릴 때만** 떠 왔으므로
  (0.7.0·0.8.0·0.9.2·0.9.5·0.12.0·0.14.0·0.18.1·0.21.0·0.23.0), 사실상 중복 사본을 더하면
  시리즈의 신호가 흐려집니다. 같은 이유로 `docs/index.html`의 overview 스냅샷 목록도 손대지
  않았습니다 — 이번에 등재한 것은 what-changes 목록뿐입니다.

## [0.23.0] - 2026-08-30

### Added
- **`doctor`에 eager 계층 크기 경고 신설.** 매 세션 무조건 로드되는 지시 계층
  (`AGENTS.md` + `CLAUDE.md`)의 UTF-8 합산이 24 KiB(`EAGER_TIER_MAX_BYTES`)를 넘으면 경고합니다.
  TCC에는 6 KiB 예산이 있었지만 정작 always-on 계층에는 예산도 검사도 없었습니다.
  **차단이 아니라 경고입니다** — 문서가 커지는 데에는 정당한 이유가 있을 수 있어 판단은 사람 몫이고,
  검사는 자동 요약·삭제 없이 크기만 결정론적으로 잽니다(TCC 예산과 같은 철학). 임계값 24 KiB는
  이 저장소 도그푸딩 실측(~16 KB)의 1.5배입니다. `MAINTAINING.md`에 "절차는 lazy 정본(커맨드
  문서·스킬)으로 옮긴다"는 지침을 함께 실었습니다.

### Changed
- **`templates/CLAUDE.md.hbs`에 auto-memory와 `artifact.md`의 저장 경계를 명시.**
  Claude 5 세대가 학습을 개인 메모리에 자동 저장하면서, **팀이 공유해야 할 학습이 한 사람의
  로컬로 새어 SSOT에서 사라지는 경로**가 생겼습니다(개인 메모리는 다른 팀원·리뷰 엔진에게
  보이지 않습니다). 팀·프로젝트 학습은 활성 task의 `artifact.md`에, 개인 선호·머신 환경만
  auto-memory에 두고 **겹치면 `artifact.md`가 우선**임을 자기개선 루프(§3)에 못박았습니다.
- **`templates/CLAUDE.md.hbs` §4·§5·§6을 판단 기반으로 압축(72 → 69줄).**
  완료 전 검증·우아함 추구·자율 버그 수정의 서술형 불릿을 줄이고, 무엇을 어디까지 할지는
  모델 판단에 맡겼습니다. 페르소나 호출 순서 같은 **레버와 예외("작은 버그·문서 수정에는 생략")는
  그대로 유지**했습니다 — 줄인 것은 서술이지 장치가 아닙니다. 근거는 두 가지입니다: Anthropic의
  Claude 5 컨텍스트 엔지니어링 지침(시스템 프롬프트 80% 삭제에도 코딩 평가 손실 없음)과, 이
  저장소의 0.8.0 도그푸딩 기록(선언 레버 9개 중 실제 가동 1개). **`AGENTS.md`는 건드리지
  않았습니다** — Codex·Gemini·Cursor·OpenCode가 공유하는 규범이라 준수가 서술의 명시성에
  의존하므로, 판단 기반 전환은 Claude 전용 파일에만 적용했습니다.
- **`session-context`의 유일한 무상한 출력 경로에 상한.** 활성 task가 없을 때 띄우는 nudge가
  미완 task를 한 줄씩 **전부** 나열해, task를 닫지 않는 프로젝트에서 SessionStart 주입이 선형으로
  커졌습니다(이 저장소 기준 71개 task 디렉터리). 최근 활동순(`plan.md` mtime 내림차순, 동률이면
  user → name 오름차순)으로 최대 8개(`SESSION_CONTEXT_MAX_TASKS`)만 나열하고 나머지는
  `… 외 N개 (harness-team list로 전체 확인)` 한 줄로 요약합니다. 스캔 도중 task가 이동·삭제돼도
  그 항목만 건너뛰고 주입 전체가 실패하지 않습니다.
- **`MAINTAINING.md`에 "릴리스 크기 판단 — 특히 문서 전용 변경" 절 신설.**
  0.22.0이 **첫 문서 전용 릴리스**였는데 기준이 없어 minor/patch 판단이 즉석에서 이뤄졌다.
  기준을 새로 발명하지 않고 이력에서 도출했다 — 판단축은 semver 문자가 아니라 **blast radius**다.
  - 표면을 3계층으로 갈랐다: ① 에이전트 행동 표면(`templates/**`는 `apply`가 소비자 프로젝트에
    복사, `commands/`·`skills/`·`src/`는 플러그인 채널로 배포 — `templates/`에 없다),
    ② 소비자가 읽는 문서(`docs/*.html`·`README.md` — 캐시에는 복사되지만 프로젝트엔 안 쓴다),
    ③ 메인테이너 전용(`MAINTAINING.md` — 어디에도 배포되지 않아 **릴리스 레인이 없다**).
    ①의 근거는 0.16.1이다 — `commands/*.md`의 한 줄(`< /dev/null` 누락)이 이 하네스를 쓰는
    모든 프로젝트에서 재발했고, 문서 수정이지만 patch로 발행됐다.
  - "깔끔한 semver를 기대하지 말라"를 명시했다 — `0.18.1`은 patch인데 `### Added`를 담고 있다.
    이 절이 자기 저장소에 대해 거짓이 되지 않게 하려는 것이다.
  - 크기와 무관하게 **모든 릴리스가 what-changes 문서를 요구한다**는 사실을 못박았다
    (`tests/what-changes-latest-version.test.mjs`가 3방향 강제 — 빠뜨리면 태그 push에서 빨개진다).
  - 파괴적 변경 표기가 갈려 있던 것을 규범으로 통일했다 — 0.19.0은 CHANGELOG에 `BREAKING:`을
    적었지만 0.21.0은 커밋 마커와 what-changes에만 적어 **CHANGELOG 절에는 그 단어가 없다.**
    소비자가 먼저 보는 곳(CHANGELOG = GitHub Release 본문)에 적는 것을 정본으로 삼았다.
  - `0.22.0`은 이 기준 이전에 발행됐고 이 기준이면 ②에 해당해 patch였다는 사실을 기록했다.
    선례로 인용되지 않게 하려는 것이다.
  - 이 변경 자체가 ③이라 **릴리스하지 않는다.** 다음 릴리스에 딸려 간다.
- **위 절의 사실 오류 정정 — ③계층의 "도달 경로".** 초판이 `MAINTAINING.md`를 "어디에도
  배포되지 않음"이라고 적었는데 **틀렸다.** 버전별 캐시는 `tests`·`scripts`·`docs/superpowers`만
  빼고 트리 전체를 복사하므로 `MAINTAINING.md`도 들어간다(0.22.0 캐시에서 실측 확인).
  계층을 가르는 진짜 기준은 "배포되느냐"가 아니라 **누가 읽고 무엇이 그대로 동작하느냐**이며,
  그 문장을 표 아래에 명시했다. 문서가 틀린 사실을 말하는 것을 고치자고 만든 절이 스스로
  틀린 사실을 담고 있었다.
- **task spec 템플릿 `## 참고` 섹션에 코드 기반 참조 우선 안내를 내장.**
  산문 설계보다 테스트 스위트·Boundary contract(JSON Schema)·다이어그램·기존 코드 경로가
  더 정밀한 참조라는 안내를 템플릿에 직접 실었다 — 새 task부터 spec 작성 시 산문 대신
  코드 기반 참조를 먼저 찾도록 유도한다(Claude 5 컨텍스트 엔지니어링 검토 후속).

### Fixed
- **`copyStaticAssets`가 React Native 전용 rules 4종을 모든 stack에 무조건 복사하던 결함.**
  `navigation.md`·`state-management.md`·`styling.md`·`testing.md`(Expo Router 등 RN 전용
  가이드)가 `--stack python|node|generic` 같은 비-RN 프로젝트에도 그대로 복사됐다. 명시적
  비-RN `--stack`에는 이 4종을 제외하고, RN 계열(`react-native`)과 `--stack` 미지정(자동감지
  경로, 하위 호환)에는 기존 동작을 그대로 유지하도록 게이트했다.

## [0.22.0] - 2026-08-29

### Changed
- **소비자 문서 5종 0.21.0 현행화** — 벤더링되지 않은 스킬 목록 + 전체 스킬 로스터 +
  overview·fleet·task 가이드의 버전 정합. 세 HTML 가이드가 모두 0.18.1 세대에 멈춰 있어
  0.19.0–0.20.0이 인도한 것(Node 24 · 판정 창 `firstActivatedAt` · D6 검증자 · `verify` 증거 키)이
  **문서 어디에도 없었다** — 특히 done 가드는 세 문서가 입을 모아 "6종"이라고 말하고 있었다.
  - `docs/prerequisites.md` §5: "벤더링되지 않은 스킬 — 미리 설치해야 켜지는 것" 절 신설.
    번들 여부의 전체 인벤토리를 명시했다 — `/harness-*` 커맨드·스킬 24종(+Codex 전용 스킬 2종)은
    전부 플러그인 번들이라 별도 설치가 없고, 비번들은 `diagram-design` 하나뿐이다. 설치 명령과
    없을 때의 degrade 동작(probe → degrade → record, doctor 미검사 사유)을 표로 정리.
    핀 갱신 절차·번들하지 않는 이유는 README 동반 플러그인 절이 계속 정본이다.
  - `docs/harness-workflow-simulation.html`: 0.18.1에 멈춰 있던 것을 0.21.0 기준으로 갱신.
    0.19.0–0.21.0 배너(Node ≥ 24 · D6 적대적 검증 · 옛 리뷰 이름 제거), done 종결 가드
    6종 → **7종**(`verify` 증거 키)·선언 기본값·판정 창 `firstActivatedAt`, S7에 정합
    검증(shipcheck) 단계 추가, 다이어그램 옵트인의 실행 주체가 `/harness-diagram` 어댑터임을
    본문에 명시(그동안 옵트인을 설명하면서 실행 커맨드를 한 번도 이름으로 부르지 않았다),
    그리고 **전체 스킬 로스터 표**(24 커맨드 + 커맨드 없는 스킬 2종, 옵트인 여부 배지) 신설.
    스냅샷 `harness-workflow-simulation-0.21.0.html`을 남기고 `docs/index.html` 버전 목록에 등재.
  - `docs/harness-overview.template.html` → `docs/harness-overview.html` 재생성: hero·footer의
    v0.18.1 표기를 v0.21.0으로 올리고, 0.19.0에서 이미 출시된 내용(Node 24·`firstActivatedAt`)을
    아직 미래형으로 예고하던 **"⚠️ 다음 릴리스 예고" 블록을 출시 사실로 전환** —
    0.19.0–0.21.0 배너 그룹으로 대체(문서에 미래 릴리스 번호를 남기지 않는 원칙).
    생성 인벤토리(커맨드 표 등)는 이미 0.21.0 기준이었고 산문·버전 라벨만 낡아 있었다.
    스냅샷 `harness-overview-0.21.0.html`을 남기고 `docs/index.html` 버전 목록에 등재.
  - `docs/harness-task-guide.html`: 버전 라벨(title·nav·eyebrow·tag·footer)과 라이프사이클
    SVG의 게이트 문구를 0.21.0/**가드 7종**으로. `## Done evidence` 절에 `verify` 키 설명
    (검증 프레이밍 kind만 증거로 세며, 검증 마커는 review를 겸하지만 역은 성립하지 않는다)과
    "가드는 마커의 존재·kind·시각만 읽는다"는 D6 경계를 추가. §8에 판정 창 `firstActivatedAt`
    문단과 검증 마커 가드 행, 페르소나 절에 contrarian·simplifier의 외부 엔진 모드와 interview
    선행 채점, 리뷰 절에 kind 접미사 규약을 추가.
  - `docs/harness-fleet-guide.html`: 같은 버전 라벨 갱신 + 완료 판정 증거를 가드 7종으로,
    체크시트의 `# 6종:` 주석과 §7 종결 단계 주석을 7종으로. D6 콜아웃 신설(검증자는 반박만
    하고 고치지 않으며 반영은 작성 세션이 단일 스레드로 — 크루 운용에서 워커 보고서의
    "다 됐습니다"를 대체하는 증거가 된다), 재활성화가 판정 창을 밀지 않는다는 항목,
    "리뷰를 돌렸는데도 검증 마커 없음으로 막힌다" 함정 행 추가.
  - 두 가이드는 버전 스냅샷을 두지 않는 관례(0.19.0도 제자리 갱신)라 그대로 갱신했다.
    남아 있는 `0.18.1` 표기는 전부 **기능이 도입된 릴리스**를 가리키는 역사적 귀속이라 유지.
  - `docs/what-changes-latest-version.html`을 0.22.0 내용으로 갱신하고 동일 내용을
    `docs/what-changes-0.22.0.html` 스냅샷으로 남겼다(`docs/index.html` 목록에 등재).
    이 세트에 없던 표 스타일(`.table-wrap`)을 이 문서에 추가했다 — 문서×생성×가드×낡은 정도의
    4열 대조는 카드보다 표가 정확하다.

## [0.21.0] - 2026-08-29

### Added
- **`docs/harness-rubric-guide.html` — 루브릭 평가(D6) 가이드** (task `root-docs-0200-rubric`).
  finding 스키마(id·항목·심각도·판정·근거), 검증 프레이밍 5종(adversarial·testcritic·
  shipcheck·contrarian·simplifier) + interview 선행 채점, 엔진 층(probe 폴백 체인·claude
  엔진의 컨텍스트 분리 한계), 마커 계약과 `verify` 증거 게이트를 한 문서로 묶었다.
  0.20.0이 D6를 4단계로 완성했는데 규범(decisions.md)·절차(커맨드 5곳)·구현(src)에 흩어져
  있어 전체 그림을 보여 주는 문서가 없었다. 기존 가이드와 같은 디자인 토큰의 **자립형
  inline SVG**(script를 제거하는 뷰어에서도 렌더)로 작성, `docs/index.html` Guides와
  README 문서 표에 등재.

### Changed
- **루트 문서 0.20.0 정합화** (task `root-docs-0200-rubric`).
  - `README.md`: D6 언급이 0곳이었다 — 설계 스코프 문단에 검증자 계층 1문단, 명령어
    레퍼런스에 `/harness-review`·`/harness-adversarial-review` 절, task 관리에
    **Done evidence** 절(`tests`·`review`·`verify` 키와 기본값)을 추가. v0.6.2에서 멈춰
    있던 "변경 이력" 절은 CHANGELOG.md·what-changes 포인터로 교체(정본 중복 제거).
    문서(HTML) 표에 index·task guide·fleet guide·rubric guide 등재.
  - `MAINTAINING.md`: "필수 검증"의 `node --test tests/`를 `npm test`로 정정 — 디렉터리
    글롭은 perf 스위트의 `--test-concurrency=1` 격리를 건너뛰어 0.19.0에서 잡은 부하성
    flake를 되살린다. 작업 규칙에 verify kind 접미사의 양방향 동기화 표면
    (`commands/harness-review.md` 5단계 ↔ `src/commands/task.mjs` `VERIFY_KIND_SUFFIXES`)
    을 추가.
  - `docs/prerequisites.md`: §2·§7이 여전히 옛 리뷰 커맨드 이름(`/harness-codex-review` 등)
    을 안내하고 있었다 — 0.19.0 엔진 중립 재편 이후 이름으로 정정(포워딩은 남아 있지만
    문서가 옛 이름을 권하지는 않는다는 0.19.0 Notes의 원칙 적용).
- **옛 이름을 안내하던 문서 정정** — 위 제거의 동반 갱신 (task `deprecated-review-carryover`).
  포워딩만 지우면 "0.19.0에서 제거됩니다"라고 적힌 안내가 그대로 남아, 이미 제거된 것을
  미래형으로 예고하는 문서가 된다.
  - `README.md` 3곳 — 슬래시 커맨드 개수 26 → 24
  - `docs/harness-fleet-guide.html`·`docs/harness-task-guide.html` 각 2곳,
    `docs/harness-workflow-simulation.html` 2곳 — "0.19.0에서 제거" 예고를 제거 완료 사실로 정정.
    릴리스 번호를 새로 박지 않고 완료 시제로 쓴다 — 번호를 박으면 이월 때마다 또 틀린다.
  - `commands/harness-diagram.md` — 어댑터 역할 유추 대상을 `harness-review`로 교체
  - `docs/harness-overview.html` 재생성. 버전 스냅샷(`docs/harness-overview-*.html`·
    `what-changes-*.html`·`harness-workflow-simulation-0.18.1.html`)은 발행된 기록이라 손대지 않는다.

### Removed
- **옛 리뷰 이름 4개 제거 — 3릴리스 이월 끝** (task `deprecated-review-carryover`).
  0.17.0에서 엔진 중립으로 재편(`/harness-review`·`/harness-adversarial-review`)하며
  1개 마이너 수명으로 남긴 deprecated 포워딩이 0.18.0·0.19.0·0.20.0 세 릴리스를 살아남았다.
  제거의 선행 조건이던 **팀원 머신 전역 `~/.claude/CLAUDE.md`의 새 이름 전환**이 2026-08-28
  홈 머신(hsonpro) 확인으로 두 머신 모두 충족돼 게이트가 닫혔고, 이번에 실제로 지운다.
  - `commands/harness-codex-review.md`·`commands/harness-codex-adversarial-review.md`
  - `skills/harness-codex-review/`·`skills/harness-codex-adversarial-review/` (디렉터리째)
  - `.claude-plugin/plugin.json` commands 배열의 위 커맨드 2개 항목 — 슬래시 커맨드 26개 → **24개**
  - `skills/harness-codex-sim`은 **별개 스킬**이며 제거 대상이 아니다(이름이 비슷해 grep 오탐을 부른다).
  - 대체 경로: `/harness-review codex`·`/harness-adversarial-review codex`. 엔진 인자를 생략하면
    probe 폴백 체인(codex → gemini → claude)이 첫 가용 엔진을 쓴다.

### Notes
- **0.20.0 이월 기록 누락 정정** (task `deprecated-review-carryover`). 0.19.0 Notes는
  옛 리뷰 이름 4개(`/harness-codex-review`·`/harness-codex-adversarial-review`의 커맨드·스킬,
  포워딩 4개) 제거를 0.20.0으로 다시 이월하며 **"다시 이월한다면 그 사실을 그 릴리스의
  이 절에 적는다"**는 규칙을 스스로 정했다. 0.20.0은 제거를 수행하지 않았는데 그 절에
  이월 언급이 없다 — 자기 규칙 위반이다. 발행된 0.20.0 절은 소급 수정하지 않고
  여기 정정 기록으로 남긴다.
  - 사실 관계: 포워딩 4개(`commands/harness-codex-review.md`·
    `commands/harness-codex-adversarial-review.md`와 동명의 스킬 2개)는 0.20.0 트리에
    **그대로 남아 있다.** 이는 실수로 남은 것이 아니라 **의도된 하위 호환**이다 —
    제거의 선행 조건인 팀원 머신 전역 `CLAUDE.md`의 새 이름(`/harness-review codex` 계열)
    전환이 릴리스 시점에 확인되지 않았다(회사 머신은 전환 확인, 홈 머신은 미확인).
    옛 이름을 부르는 안내가 살아 있는 동안 포워딩을 지우면 그 안내가 그대로 실패한다는
    0.19.0의 이월 사유가 그대로 유효했다.
  - 제거는 **홈 머신 전역 `CLAUDE.md` 전환 확인 후 0.21.0 목표**로 이월했다.
    그 확인이 2026-08-28에 완료돼 게이트가 닫혔고, 제거는 이 릴리스에서 수행했다 —
    위 `### Removed` 참조. 이월은 여기서 끝난다.

## [0.20.0] - 2026-08-28

### Added
- **D6 — 적대적 검증(작업 단위 read-only 검증자 + 루브릭) 규범** (task `adversarial-verify-rubric`).
  결정론적 가드는 "기록했는가"만 강제하고 품질 판단은 작업자 자신에게 남아 있었다 —
  0.19.0 조사에서 비평 목적의 서브에이전트·외부 엔진 사용이 review·sim 계열 밖에는 0곳으로
  확인됐다. D6는 이를 D2(작성자·리뷰어 분리)의 작업 단위 적용으로 규범화한다.
  - `docs/decisions.md`·`templates/docs/decisions.md`(byte-identical)에 D6 전문 —
    finding 스키마(id·항목·심각도 BLOCKER/MAJOR/MINOR·판정·근거), 정직성 규칙(산문은 신호가
    아니다), 검증자→작업자 자동 수정 루프 금지. `AGENTS.md`·`templates/AGENTS.md.hbs` 결정
    규범에 요약 1줄 짝수정.
  - `commands/harness-review.md` 마커 계약에 `kind=<engine>-<프레이밍>` 접미사 규약 명문화
    (`-adversarial`·`-testcritic`·`-shipcheck`) — done 가드가 kind를 목록 대조하지 않아
    코드 변경 없이 오늘 동작하는 확장점임을 문서화.
  - 테스트 3형제(`harness-unittest`·`harness-comptest`·`harness-inttest`) 6단계에
    **검증자 인계(옵트인)** + testcritic 루브릭 — 기존 자가점검(뮤테이션 사고실험·mock 반향·
    tautological)을 finding 표로 승격하고, 중요한 변경이면 별도 컨텍스트 검증자가 채점한다.
  - `commands/harness-ship.md`에 7번 **정합 검증** 단계 + shipcheck 루브릭 — PR 직전 문서↔diff
    정합(spec 대응 구현·plan 체크 실재·스코프 밖 변경·리뷰 기록·증거 인용)을 별도 검증자가
    반박한다. 준비 완료 보고는 8번으로 재번호, 보고 항목에 정합 검증 상태 추가.
  - 회귀 고정: `tests/agent-files.test.mjs`에 D6 전문/요약 보존과 kind 접미사 소비 표면
    4곳 일치 테스트 추가.
  - 범위 제외(후속): contrarian/simplifier external 엔진 옵션, interview 채점 선행,
    done 가드 `verify` evidence 키·kind allowlist(src 변경), AO 워커 §8 검증 슬롯.
- **D6 3단계 — 페르소나 층 외부 검증** (task `persona-external-verify`). 1–2단계가 코드·ship
  층에 검증자를 붙였다면, 이번에는 spec/plan **문서 층**이다 — 반론자·제거자가 문서를 쓴
  세션 자신이면 sunk-cost 편향이 비평을 무디게 한다.
  - `commands/harness-contrarian.md`·`commands/harness-simplifier.md`에 **외부 엔진 모드**
    (옵트인): 첫 토큰이 엔진(`codex`·`claude`·`gemini`·`custom`)이면 4각도 반론(A1–A4)·
    4체크 제거 후보(R1–R4)를 별도 컨텍스트의 read-only 검증자가 D6 finding 스키마로 채점한다.
    절차·엔진 표는 `/harness-review` 재사용, scope 결정만 제외(대상이 diff가 아니라 task
    문서) — 마커는 `kind=<engine>-contrarian|-simplifier scope=task-docs`. 반영은 대화형과
    동일하게 driver가 사용자와 판별 후 수행한다(자동 수정 루프 금지).
  - `commands/harness-interview.md`에 **선행 채점** 단계: 질문 전에 spec 텍스트 증거만으로
    4차원을 pass/fail/na로 채점하고, fail/na 차원만 질문하며, Ambiguity 체크박스는 채점표에서
    pass가 된 항목만 갱신한다(증거 없는 pass는 na — D6 정직성 규칙). 외부 엔진은 쓰지 않는다 —
    문답은 여전히 사용자와의 대화다.
  - `commands/harness-review.md` kind 접미사 열거에 `-contrarian`·`-simplifier` 추가,
    `tests/agent-files.test.mjs` 소비 표면 pin 4→6곳 확장 + interview 선행 채점 pin.
  - 범위 제외(후속 = 4단계): done 가드 `verify` evidence 키·kind allowlist 등 src 변경,
    sim 순수 채점 함수 rule 층 승격, AO 워커 §8 검증 슬롯.
- **D6 4단계(최종) — 검증 증거의 결정론적 게이트 연결** (task `verify-evidence-gate`).
  1–3단계가 문서 층에 심은 검증 마커 계약을 src + 유닛테스트로 닫는다.
  - done 가드에 **`verify` evidence 키** (`src/commands/task.mjs`): Done evidence 선언에
    `verify: required|optional`(기본 optional — review와 같은 근거) 추가. required면 판정 창
    안에 **검증 프레이밍 kind** 마커가 artifact에 있어야 done을 통과한다.
  - **verify kind allowlist**: `VERIFY_KIND_SUFFIXES`(`-adversarial`·`-testcritic`·
    `-shipcheck`·`-contrarian`·`-simplifier`) 접미사로 끝나는 마커만 verify 증거로 센다 —
    일반 `review` 증거는 현행대로 kind 비대조. 검증 마커는 review 증거를 겸하지만 역은
    성립하지 않는다. 열거의 정본은 `commands/harness-review.md` 5단계이며 src 상수와의
    양방향 동기화를 pin 테스트로 고정. 가드는 마커 존재·kind·시각만 읽는다(D6: finding 내용
    판정은 결정론 게이트 밖). spec 템플릿 주석에 `verify` 키 문서화.
  - **sim 순수 채점 함수 rule 층 승격**: `tests/sim/rules.mjs` 신설 — `agentloop.mjs`의
    순수 채점 함수(sig·na·manual·scoreSpecArtifacts·aggregateTrials·renderSignals 등)를
    이동해 하네스(I/O)와 규칙(순수)을 층으로 분리, 동작 불변.
    `codex-agentloop.mjs`·`skilltest.mjs`의 유사 헬퍼는 구현이 달라(절단 한도·ico 폴백·
    sanitize 유무) 통일하지 않고 차이만 기록.
  - **AO 워커 §8 검증 슬롯** (`docs/ao-worker-rules.md`): 보고 계약에 외부 검증 항목
    (kind·요약 또는 미실행 사유) 최소 추가.
  - 회귀 고정: `tests/done-guard.test.mjs`에 verify 케이스 6종(일반 마커 차단·allowlist 전
    접미사 통과·review 겸용·창 밖 무효·기본 optional·선언 검증) + allowlist↔문서 동기화 pin.

### Fixed
- **`done` 이후 사용자 handoff 가 영구 동결되던 결함** (task `done-user-handoff-freeze`).
  `docs/<user>/<user>-handoff.md`는 `AGENTS.md`가 규정한 **세션 진입점**인데, `runDone`은
  task handoff만 갱신하고 활성을 `null`로 비웠고, 이 파일을 쓰는 **유일한** 경로인
  `runHandoffAuto`(post-commit 훅)는 활성이 null이면 즉시 반환했다. 맞물린 결과 종결 직후
  파일이 마지막 활성 커밋 상태로 얼어붙어, 다음 세션이 **이미 끝난 task를 활성으로 안내**했다.
  특정 task의 문제가 아니라 구조적이다.
  - `runDone`이 종결 시점에 **1회** 종결 형태로 쓴다. 훅의 early return은 그대로 둔다 —
    없애면 활성 없는 기간의 모든 커밋이 이 파일을 재작성해 diff 소음이 되고, 활성이 null이면
    가리킬 task를 몰라 포인터를 만들 재료도 없다.
  - 쓰기 지점은 가드 **뒤**의 공유 tail이다. 차단된 `done`은 파일을 건드리지 않는다 —
    active.json은 task를 가리키는데 진입점만 "활성 없음"이 되면 같은 종류의 거짓말이 된다.
  - 종결 형태에는 커밋 sha를 담지 않는다. 종결 후 훅이 더는 갱신하지 않으므로 박아 둔 sha는
    다음 커밋 즉시 낡는다 — 계속 갱신되는 task handoff를 가리킨다(형식 기준: `bbbc885`).
  - 두 형태(활성·종결)를 순수 렌더러 `renderUserHandoff` 하나로 모아 형식 드리프트를 차단.
  - 회귀 고정: `tests/user-handoff.test.mjs` 12케이스(종결 후 활성 미선언·Last Completed 분리·
    sha 부재·파일 부재 시 생성·차단 시 바이트 무변경·`--force` 갱신·활성 없음 무변경·렌더러 3종).

- **`node:test` 역직렬화 flake 해소 — 확인됨** (task `node-test-runner-flake`).
  0.19.0 Notes는 "`node-version: 24`가 최신 24.x로 해석되므로 24.20.0이 나오면 자동으로
  해소된다"고 적었다. **그 전제가 틀렸다.** 24.20.0이 게시된(2026-08-27) 뒤에도 rerun과
  새 `pull_request` 런을 포함해 모든 런이 `runtime v24.19.0`을 기록했다 —
  `actions/setup-node`는 `check-latest`가 꺼져 있으면 dist 매니페스트를 **조회조차 하지 않고**
  `tc.find('node','24')`로 러너 이미지 toolcache를 먼저 보기 때문이다
  (v5 `base-distribution.ts`, `setupNodeJs` → `findVersionInHostedToolCacheDirectory`).
  당시 `ubuntu-latest` 이미지(`ubuntu24/20260823.283`)의 toolcache는 22.23.2/24.19.0이었고
  24.19.0이 `24`를 만족했다. **이미지가 캐시한 패치 릴리스가 실질적인 pin이었다.**
  - `.github/workflows/test.yml`의 setup-node 스텝에 **`check-latest: true`** 추가 —
    해석을 이미지가 아니라 매니페스트에 묻게 한다. 같은 파일 matrix 주석의 거짓 주장
    ("this job picks it up automatically once released")을 실제 메커니즘·근거·관측값으로 교체.
  - **검증: `runtime v24.20.0`에서 5회 연속 green** (run 33147199419 attempt 1~5, 커밋
    `30d1273`). 확률적 flake라 1회 통과는 증거가 되지 않으므로 반복으로 확인했다.
    setup-node 단계는 toolcache 히트일 때 0~1초에서 매니페스트 경로로 바뀌며 5~13초가 됐다 —
    다운로드 실패로 깨진 런은 없었고, 따라서 green streak는 네트워크 운이 아니라
    패치된 런타임에 귀속된다.
  - matrix `[24]`·`engines ">=24"`는 그대로다. 정확한 패치 버전 pin·자동 재시도·`22` 추가는
    채택하지 않았다.

### Changed
- **문서 내비게이션 허브 신설과 릴리스 노트 가독성 정리** (커밋 `fc9f586`).
  `docs/`가 버전별 스냅샷으로 늘어나면서 어디서부터 읽어야 하는지가 사라졌다.
  - `docs/index.html` 신설 — 버전별 overview·simulation, what-changes 릴리스 노트,
    다이어그램 소스, task 원장으로 가는 로컬 내비게이션 허브. **손으로 관리하는 정적
    페이지이며 빌드 산출물이 아니다**(`npm run docs:generate` 대상 아님).
  - 릴리스 노트 콜아웃의 버전 항목 구분자를 `·`에서 `<br>`로 바꿔 버전마다 한 줄씩 읽히게
    했다 — overview·simulation의 현행본·template·버전 스냅샷 전체에 동일 적용.
  - `.tree` 블록에 `white-space: pre-wrap` — 긴 트리 라인이 잘리지 않고 접힌다.
  - 현행 simulation 문서의 예시를 실제 산출물과 맞췄다 — `.harness/active.json`은
    user·task·path·switchedAt 전체 형태로, `<name>-meta.json` 주석에 `firstActivatedAt` 포함.
  - 이번 릴리스에서 허브의 what-changes 목록에 `0.19.0`(누락분)과 `0.20.0`을 등재했다.

## [0.19.0] - 2026-08-26

### Added
- **`harness-sim` SC7 — `/harness-spec` 산출물 검증 시나리오** (task `sim-spec-coverage`).
  0.18.0이 인도한 `/harness-spec`은 시뮬레이션 커버리지가 **0건**이었다 — 커맨드가 실제로
  spec 초안을 쓰는지, `.harness/config.json`의 `specSources`를 read-modify-write 하는지
  아무도 굴려본 적이 없었다. SC5를 일반화하는 대신 전용 시나리오를 둔 이유는 두 가지다 —
  SC5는 `canon.dir`를 SC3·SC4와 공유하는데 `harness-spec`은 **writer**라 그 자리에 spec과
  config를 쓰고, SC4가 `active.json`을 null로 만든 뒤라 그대로 돌리면 "활성 task 없음"으로
  조기 종료해 아무것도 검증하지 못한다. `runHeadless`가 단발 `claude -p`라 멀티턴이 없으므로
  사람이 할 답변을 프롬프트에 심어 한 턴으로 접고 **결정적 산출물만 채점**한다(트리거 해석·
  `(interview)` 출처 태그·자가진단 절·`specSources` read-modify-write·merge 시 알 수 없는 절
  보존). 접히지 않는 것(라이브 MCP fetch·대화 UX·replace/cancel)은 PASS로 위조하지 않고
  **N/A + 사유**로 리포트에 남긴다. 채점을 순수 함수로 분리해 export했으므로 토큰 없이 CI에서
  검증된다 — `tests/agentloop-spec-signals.test.mjs`.

### Fixed
- **`done`의 테스트 증거 가드를 실제로 동작하게 했다** (task `testpath-extension-gate`).
  `isTestPath()`가 **문서를 테스트 파일로 오분류**해 "소스는 바뀌었는데 테스트 파일 변경이
  없음" 검사가 사실상 죽어 있었다. 두 경로였다 — ① basename 규칙(`(^|[._-])(test|spec)s?\.`)에
  `<name>-spec.md`의 `-spec.md`가 걸렸고, **모든 task가 자기 spec을 커밋하므로 소스만 바꾸고
  테스트를 한 줄도 안 써도 가드가 통과했다.** ② 디렉터리 규칙(`specs?/`)에 `docs/**/specs/*.md`가
  걸렸다(이 리포에도 2개 있다). 이제 두 규칙이 **신호의 세기에 맞는 확장자 조건**을 각각 쓴다 —
  디렉터리 규칙(경로가 스스로 "테스트"라고 말하는 **강한** 신호)은 산문 문서(`md`·`rst`·`org` 등)와
  dotfile만 걷어내고(`json`·`yml`·`txt`는 golden·fixture일 수 있어 남긴다), basename 규칙(이름의 우연한 일치라 **약한** 신호)은 코드 확장자(`SOURCE_EXTENSIONS`)만
  인정한다. 두 규칙에 같은 화이트리스트를 걸면 `tests/foo.test.mts`·`tests/run-e2e`처럼 목록 밖
  확장자·무확장자 테스트가 증거에서 빠져 **정직한 작업이 차단**된다(codex 리뷰 P2에서 반증).
  `SOURCE_EXTENSIONS`에 `mts`·`cts`를 추가했다.
  기존 언어별 관례 판정(`foo.test.ts`·`foo_test.go`·`FooTests.swift`·`tests/` 하위 코드)은 그대로다.
  ⚠️ 이 수정으로 가드가 **처음으로 실제 발동**한다. 소스를 바꾸고 테스트를 쓰지 않은 task는
  이제 `done`에서 막힌다 — 불필요한 경우 spec에 `"tests": "skip"`을 선언한다(`--force` 상습화 금지).
- **`done` 가드의 판정 창 오탐 제거** (task `done-guard-window`). 가드가 증거를 찾는 창의
  시작점이 `active.json`의 `switchedAt`이었는데, 이 값은 "**마지막 활성화 시각**"이지
  "이 task의 작업 구간"이 아니다. `done`은 활성 task만 대상이라 끝난 task를 닫으려면
  재활성화해야 하고, 그 재활성화가 창을 초기화해 **이미 만족된 리뷰 마커·커밋을 창 밖으로
  밀어냈다** — 종결 시 항상 재현됐고, task를 전환했다 되돌아오기만 해도 났다.
  이제 창의 시작은 `<name>-meta.json`의 새 필드 **`firstActivatedAt`**(생성 시 1회만 기록,
  재활성화가 건드리지 않음)이며 `switchedAt`은 판정에서 빠진다.
  기존 의도는 그대로다 — 창보다 **앞선** 리뷰 마커는 여전히 무효다.
- 필드가 없는 기존 task는 **시각 비교를 포기**해 degrade한다(구 `active.json`에 `switchedAt`이
  없을 때와 같은 원칙): 리뷰 마커는 존재만 확인하고, 커밋 0개·테스트 미작성 가드는 건너뛴다.
  다른 시각으로 대체하지 않는 이유는 `git log --since`가 **리포지터리 전체**를 스캔하기 때문이다 —
  창을 넓히면 *다른* task의 커밋·테스트가 이 task의 가드를 만족시켜, 가드가 "이 task를 했는가"가
  아니라 "리포가 활발했는가"를 재게 된다.
- 커밋 0개 가드의 메시지를 "task 활성화 이후" → "task 시작 이후"로 바꿨다(판정 기준과 일치).
- **`harness-sim` SC7의 false-PASS 경로 7건 차단** (task `sim-spec-coverage`, codex 리뷰 +
  오케스트레이터 지적). 형태는 전부 하나였다 — **신호는 PASS인데 정작 검증하려던 일은
  일어나지 않았을 수 있다.** ① 기존 `user` 값 보존을 "비어 있지 않음"으로 봤고 ② merge 보존을
  우리가 심은 sentinel의 잔존만으로 봤으며 ③ `specSources`는 저장 여부만, ④ `(interview)` 출처
  태그는 문서 어디든 있으면, ⑤ 자가진단은 문자열이 있으면 PASS였고 ⑥ trial들이 샌드박스를
  공유해 앞 trial의 산출물이 뒤 trial을 통과시켰다. 이제 원래 값과의 동등성·merge가 spec을
  실제로 갱신했다는 증거·프롬프트로 준 `baseUrl`/`spaceKey` 값 대조·요구사항 절의 목록 항목
  한정·실제 heading + 체크박스 존재·trial마다 독립 샌드박스로 판정하며, 트리거·인계 판정에
  `a.ok`를 더해 **타임아웃·spawn 실패가 PASS로 집계**되던 경로도 닫았다.
  ⑦번째가 가장 미묘했다 — "보존했다"와 "**쓰기가 아예 없었다**"를 구분하지 못했다. 기대값을
  실행 직전 파일에서 읽으므로 커맨드가 config를 아예 건드리지 않아도 비교가 참이 되는데,
  유닛 테스트가 그 false-PASS를 의도된 동작으로 못박고 있어 회귀 방지가 아니라 **회귀 고정**
  이었다. 이제 실행 전 원문과 대조해 쓰기가 없으면 PASS가 아니라 N/A로 접고, N/A를 FAIL로
  접던 `aggregateTrials`도 함께 고쳤다(전부 N/A → N/A, 일부 N/A → N/A, FAIL이 섞이면 FAIL).
- **boundary perf 가드가 CI에서 무작위로 빨개지던 문제** (task `boundary-perf-invariant`).
  예산이 bare `node -e ''` 스폰을 분모로 삼은 **차(ms)** 였는데, 그 분모는 스폰 비용 변동만
  상쇄한다. 부하에서는 CLI 본체 작업(20 × 10KiB 스키마 read+parse + ~20개 모듈 그래프)도 함께
  느려지고 그 작업량 비례 지연은 분모가 흡수하지 못한다. wall time ≈ 작업량 × 감속계수이므로
  차는 감속계수를 남기지만 **비(배수)는 소거한다** — 이제 분모는 `boundary check`가 읽는 것과
  같은 21개 파일을 같은 방식으로 읽고 파싱하되 `src/`를 import 하지 않는 **동일 작업량
  baseline**이고, 예산은 cold 3배·checkpoint 5배다. 절대 상한 500/800ms는 값 그대로 두되 모든
  스폰 shape에 untimed warmup을 붙였다 — 부하 중 첫 cold 샘플이 453~541ms(정상 60~90ms)로 튀어
  **상한 자체가 flake 발생원**이었다. matrix 경합설은 기각했다: `gh api .../jobs`로 확인한 결과
  두 job은 서로 다른 hosted 러너 VM에서 돌아 `max-parallel: 1`이 no-op이고, 실제 부하원은 제거할
  수 없는 호스트의 noisy neighbour다. 탐지력은 낮추지 않았다 — CPU burn 주입 mutation test에서
  신규 가드가 잡는 회귀 임계는 +58ms → **+35ms**로 오히려 좁아졌다.
- **CI annotation이 실패 없이 조용히 비어 있던 문제.** 계측 패턴이 `^# spawn floor`처럼 **TAP
  접두사에 앵커**돼 있었는데, node ≤20은 기본 리포터가 TAP이고 ≥22는 spec(`ℹ`·`✖`·
  `AssertionError`)이다. matrix를 `[24]`로 옮긴 첫 실행은 green이었지만 annotation은 한 줄도
  나오지 않았다 — raw 로그를 못 읽는 머신에게는 가장 나쁜 형태의 침묵이다. 이제 접두사가 아니라
  **내용으로** 매칭하고 실패 패턴에 두 리포터를 모두 넣었다. 이번에는 추정하지 않고 네
  조합(node 20·24 × 통과·실패)의 실제 출력을 캡처해 패턴을 검증했다.

### Changed
- **BREAKING: 최소 Node 버전을 18 → 24로 올렸다** (`engines.node: ">=24"`, task
  `node-test-runner-flake`). 두 가지가 겹친 결과다. ① Node 18(2025-04-30)·20(2026-04-30)이
  **둘 다 지원 종료**라 CI가 EOL 런타임만 시험하고 있었고, 릴리스 발행 job도 node 20에서
  돌고 있었다. ② `node:test` 러너의 결과 payload 길이를 **부호 있는 정수로 읽는 버그**
  (nodejs/node#64061)가 CI를 간헐적으로 빨갛게 만들었는데, 수정(nodejs/node#64706)은
  26.7.0에 들어간 뒤 **v24 라인에만 백포트**됐다 — v22는 활성 LTS인데도 받지 못했다.
  그래서 "활성 LTS 두 개(22·24)"가 아니라 **24 단독**이다. 22를 넣으면 flake가 되돌아온다.
- CI 테스트 matrix를 `[18, 20]` → `[24]`로, 릴리스 발행 런타임을 20 → 24로 옮겼다.
  README·`docs/prerequisites.md`의 "Node.js ≥ 18" 서술도 함께 갱신했다.
- **`MAINTAINING.md`의 "Node.js 18+"도 24+로 정정하고, CI가 실제 런타임을 기록하게 했다.**
  위 항목의 1차 grep 범위가 README·templates·skills·commands로 좁아 이 파일을 놓쳤다(저장소
  전체로 재확인했고, 남은 히트는 종결 task SSOT와 과거 plan 문서라 historical record로 두었다).
  함께 워크플로우가 매 실행마다 `::notice::runtime vX.Y.Z`를 남긴다 — 아래 Notes의 "24.20.0
  이후에야 flake가 사라진다"를 **추정이 아니라 사후 확인**으로 만들기 위해서다. 24.20.0 pin은
  그 시점(2026-08-25)에 불가능했다(릴리스 PR open·태그 404 → `setup-node` 해석 실패로 CI 즉사).
  26.7.0 이동도 택하지 않았다 — 26은 Current라 그쪽으로 옮기면 `engines`가 선언한 **최소 지원
  런타임을 더 이상 시험하지 않게** 된다.
- **소비자용 HTML 문서 4종을 0.18.1 기준으로 갱신하고 0.18.1 스냅샷 2종을 남겼다**
  (task `docs-refresh-0181`). `harness-fleet-guide`·`harness-task-guide`는 0.14, `harness-workflow-simulation`은
  0.13.0에 멈춰 있어 **문서가 틀린 말을 하고 있었다** — task-guide §8의 "task가 닫히면
  `<user>-task.md`와 `task_summary.md`가 갱신된다"는 0.16.0의 원장 생성물화 이후 명시적으로
  거짓이고, fleet guide는 0.15.1에서 고쳐진 `release --help` 사고를 아직 경고로 띄우고 있었으며,
  "훅은 Claude Code 전용"은 0.15.0의 `.codex/hooks.json`으로 틀렸다. 갱신 범위는 원장 생성물화,
  `<name>-meta.json`(+`firstActivatedAt`), done 가드 4종 → 6종 + 선언 유효성, 리뷰 커맨드 엔진
  중립 재편, ship 단계 삽입(§1 흐름 SVG 9 → 10단계), `## Done evidence` 절, Node 배지 ≥24다.
  본문만 고치고 **그림을 놓치면 같은 문서 안에서 글과 그림이 서로 반박**하므로 다이어그램
  원본(`task-files.mmd`·`task-lifecycle.mmd`)도 다시 쓰고 재생성했으며, 재작성이 어려운 사전 렌더
  SVG는 캡션에 "참조이지 쓰기 방향이 아니다"를 명시했다. 이 세트에 전례 없는 mermaid 구문
  (`-.->|라벨|`)은 걷어냈다 — 문법 오류가 `docs:check`를 초록으로 통과하고 **렌더 시점에만**
  드러나기 때문이다.

### Notes
- 이 수정이 실제로 flake를 없애는 것은 **Node 24.20.0(2026-08-26) 이후**다. `node-version: 24`는
  최신 24.x로 해석되는데, 그 이전 최신인 24.19.0에는 아직 백포트가 반영돼 있지 않다.
- CI 워크플로우가 테스트 출력을 **annotation으로 되돌린다** — 이 저장소를 유지보수하는
  머신은 raw CI 로그를 받을 수 없어(blob storage 403) `gh run view --log-failed`가 실패한다.
  `gh api repos/<owner>/<repo>/check-runs/<job_id>/annotations`로 읽는다.
- 0.18.0이 0.19.0으로 이월한 **옛 리뷰 이름 4개**(`/harness-codex-review`·
  `/harness-codex-adversarial-review`의 커맨드·스킬) 제거는 이 릴리스에서도 **수행하지 않고
  0.20.0으로 다시 이월한다.** 제거 대상은 `commands/harness-codex-review.md`·
  `commands/harness-codex-adversarial-review.md`와 동명의 스킬 2개(포워딩 4개)이며, 이월 사유는
  선행 조건인 **팀원 머신 전역 `CLAUDE.md`의 새 이름 전환이 아직 확인되지 않았기 때문**이다 —
  릴리스 시점에도 이 머신의 전역 `CLAUDE.md`가 여전히 `/harness-codex-review`를 안내하고 있었다.
  아직 옛 이름을 부르는 안내가 살아 있는 동안 포워딩을 지우면 **그 안내가 그대로 실패**한다.
  포워딩 4개는 0.19.0 트리에 그대로 남으며, 전환이 확인되는 시점에 0.20.0에서 제거한다.
  다시 이월한다면 그 사실을 그 릴리스의 이 절에 적는다.
- 이번 릴리스에서 `README.md`의 전제 조건 표가 안내하던 **옛 리뷰 이름을 새 이름으로 고쳤다**
  (`/harness-codex-review`·`/harness-codex-adversarial-review` → `/harness-review codex`·
  `/harness-adversarial-review codex`). 포워딩은 남기되 **문서가 옛 이름을 권하지는 않는다** —
  이월된 것은 하위 호환이지 권장 경로가 아니다.

## [0.18.1] - 2026-08-22

### Added
- **`harness-team done` 증거 기반 종결 가드 2종** (PR #38, task `done-guard-evidence`).
  ① **테스트 작성 체크(기본 ON)** — `git log --since=<switchedAt> --name-only`로 task 기간
  변경을 분류해, 소스 변경이 있는데 테스트 파일 변경이 없으면 차단한다. 문서·설정만 바뀐
  task는 발동하지 않으며, `core.quotepath=false` + C-quote 해제로 non-ASCII 경로도 정확히
  분류한다. ② **리뷰 마커 체크(spec opt-in)** — spec이 `review: required`를 선언한 task는
  artifact의 `<!-- harness:review kind=... at=... -->` 마커(`at >= switchedAt`, ISO8601 형태만
  인정) 존재를 요구한다. 검증 강도는 정직하게 선언한다: 이 가드가 막는 것은 악의가 아니라
  **망각**이며, 기존 4개 가드와 같은 등급이다.
- **spec `## Done evidence` JSON 선언** — `{ "version": 1, "tests": "required|skip",
  "review": "required|optional" }`. 미선언은 기본값(`tests: required` / `review: optional`)으로
  동작하고, 깨진 선언·미종결 fence·미지 키는 **invalid로 차단 사유**가 된다(조용한 폴백 금지,
  `boundary check`의 `not-configured` 전례). spec 템플릿에 주석 형태의 선언 자리를 추가했다.
- **리뷰 마커 기록 계약** — `/harness-review` 5단계 기록에 기계 판독용 마커 한 줄을 append
  하는 계약을 추가했다 (`/harness-adversarial-review`는 `kind=<engine>-adversarial`).
  artifact 템플릿 `## Reviews` 안내문에도 마커 형식을 명시했다.

### Fixed
- codex 외부 리뷰(P1 1건·P2 4건) 전건 조치 — staged index 오염, 미종결 fence fail-open,
  미지 키 미거부, C-quoted 경로 오분류, `Date.parse` 관대 파싱. 상세는
  `docs/chad/done-guard-evidence/done-guard-evidence-artifact.md` `## Reviews`.

### Notes
- 이 릴리스는 0.18.0이 선언한 전환 창(0.18.x) 안의 patch다 — 옛 리뷰 이름 4개의 포워딩은
  유지되며, 제거는 예정대로 **0.19.0**에서 수행한다(선행 조건: 팀원 머신 전역 CLAUDE.md 전환).

## [0.18.0] - 2026-08-22

### Added
- **`/harness-spec` — spec 초안 생성 커맨드/스킬 (writer).** 활성 task의 `<name>-spec.md` 초안을
  3소스에서 생성한다: ① Confluence(PRD·spec·policy) ② Figma(wireframe·design-spec) ③ task 이름 기반
  생성형 인터뷰(Goal/Constraint/Success/Ontology, 한 번에 질문 하나). 소스 접근은 MCP 우선 +
  수동 붙여넣기 폴백이며, 프로젝트별 소스 기본 위치는 첫 실행 시 lazy로 입력받아
  `.harness/config.json`의 `specSources`에 저장한다(task별 구체 URL은 실행 시 입력). 초안은
  기존 taskSpecTemplate 골격을 유지하고 요구사항별 출처를 표기하며, 원문 덤프 대신 요약+링크만
  남긴다. 자가진단은 근거 있는 항목만 체크하고 미달 항목은 `/harness-interview`(validator)로
  인계한다 — writer/validator 역할 분리. 리서치 근거: OpenSpec(config context 주입, explore 톤),
  GSD Core(`--auto @prd.md` 문서 추출, spec-phase ambiguity 스코어링). Codex 래퍼
  `skills/harness-spec/` 동봉, `harness-task` 생성 안내와 CLAUDE.md Ambiguity 자가진단 게이트에 연결.

### Deprecated
- **옛 리뷰 이름 4개(`/harness-codex-review`·`/harness-codex-adversarial-review` 커맨드·스킬) 제거를
  0.19.0으로 이월.** 0.17.0은 "다음 마이너 버전에서 제거"를 예고했으나, 이번 마이너는 `/harness-spec`
  인도가 목적이고 제거의 선행 조건(팀원 머신 전역 CLAUDE.md의 새 이름 전환)이 아직 완료되지 않았다.
  참조가 남은 채 제거하면 실패가 아니라 무반응으로 조용히 깨진다 — 포워딩은 0.18.x 동안 유지되며
  제거는 0.19.0에서 수행한다.

### Fixed
- **post-commit handoff 생성기의 EOF 빈 줄 재발 근절.** `runHandoffAuto`의 append 포맷이 항목 끝에
  빈 줄을 남겨 매 커밋 `git diff --check`에 걸렸다. 파일만 고치면 다음 커밋에서 재발하므로 생성기
  포맷 자체에서 여분 개행을 제거하고 기존 handoff 꼬리를 정리했다 — 항목 구분은 다음 항목의 선행
  개행이 담당한다. 설치본에는 이 릴리스의 캐시 동기화부터 반영된다(그 전까지는 수동 꼬리 트림 필요).

## [0.17.0] - 2026-08-22

### Added
- **`/harness-review`·`/harness-adversarial-review` — 리뷰 커맨드의 엔진 중립 재편.** 엔진(codex·
  claude·gemini·custom)과 프레이밍(통상/적대적)은 직교하는데 기존 이름은 엔진을 커맨드명에 박아
  claude-only 팀원이 쓸 리뷰 경로가 없었고, 엔진이 늘 때마다 커맨드가 프레이밍 수만큼 곱으로
  늘어날 구조였다. 절차(scope → 실행 → 발견 검증 → artifact 기록 → 보고)는 `harness-review.md`가
  한 번만 소유하고 엔진 차이는 runner 표 한 줄이다. 엔진 인자 생략 시 **probe 폴백 체인**
  (codex → gemini → claude)으로 첫 가용 엔진을 쓴다 — claude는 Claude Code 환경에 항상 존재하므로
  어느 머신에서든 리뷰어가 보장된다. claude 엔진은 `claude -p --permission-mode plan`(쓰기 차단·
  read-only git 허용·인증 상속, 2026-08-21 실측)이며 **컨텍스트 분리만 제공**(vendor 분리 없음)
  한다는 한계를 문서에 명시했다 — 폴백 체인에서 마지막인 이유다. custom 엔진은 커밋 가능한 팀
  공유 설정 `.harness/reviewers.json`의 `{"custom": {"command": "... {prompt} ..."}}` 템플릿을
  치환해 실행하고, 미설정이면 실패시키지 않고 스키마 안내 후 종료한다. Codex 표면도 같은 체계로
  재편했다(`skills/harness-review/`·`skills/harness-adversarial-review/`, command 문서를 SSOT로 읽음).

- **spec/plan 단계 다이어그램 옵트인.** 신규 task를 만든 직후 다이어그램을 함께 만들지 **1회만**
  묻고, "예"면 `<name>-plan.md` 단계에 체크박스를 추가하고 "아니오"면 아무것도 추가하지 않는다.
  기존 task 재활성화 시에는 묻지 않는다 — 계획에 없는 단계를 다시 묻는 것은 계획을 무시하는 것이다.
  **전용 설정 키(`.harness/config.json`)·doctor 체크·상태 파일을 만들지 않았다**: 두 상태를 모두
  plan.md가 표현한다 — 그 단계가 있으면 옵트인, 없으면 옵트아웃이다. plan.md는 이미 SSOT이자 세션
  시작 프로토콜이 반드시 읽는 파일이다 — **plan.md가 곧 상태다.** 실행 여부(만들었는지, 도구가 없어
  건너뛰었는지)는 체크박스 사유와 artifact 기록이 말하며, 건너뛴 단계는 지우지 않고 닫는다.
- **산출물 `docs/<user>/<name>/<name>-diagram.html`을 명시적 SSOT 제외 생성물로 선언.**
  `AGENTS.md` 작업 프로토콜에서 `<name>-meta.json`·`<name>-context.md`와 같은 급으로 못 박아
  다섯 번째 SSOT로 오해되지 않게 했다. 형식은 **자립형 inline SVG** — `docs/`는 Obsidian 볼트에서
  열리고 Obsidian은 script를 제거하므로 mermaid 같은 런타임 JS 다이어그램은 렌더되지 않는다.
- **문서 계층 분리와 하드 의존 금지.** `AGENTS.md`는 Codex·Cursor·OpenCode도 네이티브로 읽는
  멀티에이전트 SSOT이므로 도구 중립적으로만 기술했고(특정 스킬 이름 없음), Claude 전용 호출은
  `CLAUDE.md` §1-B와 `commands/harness-task.md`에만 뒀다. 실행 계약은
  `commands/harness-codex-review.md`와 동일한 **probe → degrade → record** — 다이어그램 도구가
  없는 머신에서는 실패시키지 않고 건너뛴 뒤 artifact에 "미실행"을 한 줄 남긴다.
  `tests/agent-files.test.mjs`가 core에 Claude 전용 스킬 이름이 새는 회귀를 차단한다.
- CLI(`src/`)는 변경하지 않았다 — Codex 표면(`skills/harness-task/SKILL.md`)도
  `commands/harness-task.md`를 SSOT로 읽으므로 두 에이전트 경로가 한 문서로 커버된다.
- **`/harness-ship` — PR/MR 직전 최종 갱신 커맨드.** 라이프사이클이 `harness-team done`에서 끝나
  문서와 실제 머지 사이가 비어 있었다. 리뷰어가 문서를 읽는 시점은 PR인데 그때 spec·plan·artifact가
  최신이라는 보장이 없었다. ship은 활성 task를 확인해 세 문서를 코드 현실과 맞춘 뒤 **"PR/MR 준비
  완료" 상태를 보고하는 데서 멈춘다** — PR/MR 생성·푸시는 하지 않는다. `harness-team done`은 손대지
  않았다(이 저장소의 릴리스 플로우는 PR 없이 main 직접 범프 커밋 → 태그 푸시이므로 done에 PR 단계를
  끼우면 깨진다). 다이어그램 갱신·생성은 실행 시점에 한 번 묻는 **옵트인**이며 응답을 저장하지
  않는다(설정 스키마·전용 doctor 체크 없음). `diagram-design`은 별도로 설치되는 외부 플러그인이라
  머신마다 있을 수도 없을 수도 있어 **하드 의존하지 않는다** — probe → degrade → record: 없으면 실패시키지
  않고 건너뛴 뒤 artifact에 '미실행' 한 줄을 남긴다. 산출물
  `docs/<user>/<name>/<name>-diagram.html`은 SSOT 4파일이 아닌 **생성물**이고, task 문서는 Obsidian
  처럼 script를 제거하는 뷰어에서 열리는 경우가 많아 자립형 inline SVG HTML이 기본값이다. Claude 전용 스킬 호출은 배포되는 계약 문서 중
  `commands/harness-ship.md`에만 두고 `AGENTS.md`에는 도구 중립 한 줄만 추가했다(Codex·Cursor·
  OpenCode도 읽는 SSOT). 새 CLI 서브커맨드는 만들지 않았다 — ship은 에이전트 판단 작업이고,
  `tests/manifest-sync.test.mjs`가 command 문서의 모든 `harness-team <sub>` 표기를 router case와
  대조하므로 CLI 없는 서브커맨드는 애초에 문서화할 수 없다. Codex에서는
  `skills/harness-ship/SKILL.md` 래퍼가 같은 command 계약을 SSOT로 읽는다.
- **`tests/ship-command.test.mjs` — ship 계약 회귀 가드.** manifest-sync는 등록·router 구조만 보므로
  ship을 안전하게 만드는 두 가지(PR을 스스로 열지 않는다 / 다이어그램 도구에 하드 의존하지 않는다)와
  `AGENTS.md` 쌍의 도구 중립성은 아무도 지키지 않았다. 5개 테스트로 고정한다.
- **`diagram-design`을 커밋 sha로 핀을 건 동반 플러그인으로 마켓플레이스에 등재.** 복사(vendoring)
  하지 않는다 — 업스트림이 활발히 갱신되고, 스킬이 `SKILL.md` + `references/` + `assets/`로 구성돼
  references가 assets를 다수 참조하며, 브랜드 토큰이 스킬 디렉터리 안 `references/style-guide.md`에
  쓰이기 때문이다. 사본을 들면 리싱크가 영구히 이 저장소의 일이 되고 사용자의 브랜드 색이 릴리스에
  실려 나간다. 이미 `doctor`의 `EXTERNAL_TOOLS`가 codex·gemini를 **번들하지 않고 탐지만** 하는 것과
  같은 철학이다. 형식은 Anthropic 공식 카탈로그를 그대로 따랐다 —
  `{"source": "url", "url": "...git", "sha": "<40hex>"}`. 공식 카탈로그의 `url` source 150개 중
  146개가 정확히 이 세 키만 쓰고 `ref`를 쓰는 항목은 0개라 `ref`도 넣지 않았다(브랜치 출처는
  `MAINTAINING.md` 표에 남긴다). 핀은 `0ab077f`(1.0.0)다. 업스트림 main(`5538b35`, 2.6.1)의 트리도
  실제로 받아 확인했고 구조는 온전했지만, 저장소 루트에 `commands/`가 추가돼 `/doctor`·`/profile`
  같은 **범용 이름의 슬래시 커맨드를 사용자 세션에 주입**하게 되고 major 2개 분량의 동작 변화가
  미검증이라 이 머신에서 실제로 동작이 확인된 커밋을 핀했다. "구조가 온전함"은 "검증됨"이 아니다.
  **doctor 체크는 넣지 않았다** — 스킬은 `command -v`로 잡히지 않고, 유일한 탐지 후보였던
  `~/.claude/plugins/known_marketplaces.json`은 스키마도 `$schema`도 없는 Claude Code 내부 상태
  파일이라 공개 계약으로 볼 근거가 없으며, 다이어그램은 옵트인이라 미설치를 결함으로 보고하면
  오탐이다. 못 만들 체크를 약속하지 않는 편이 정직하다.
- **`/harness-diagram` — 다이어그램 실행 어댑터.** 별칭이 아니라 **어댑터**다. 상류 스킬을 직접
  부르면 산출물 경로(`docs/<user>/<name>/<name>-diagram.html`)도, 자립형 inline SVG 제약도, SSOT
  4파일이 아닌 **생성물** 지위도, artifact 기록 의무도 하나도 적용되지 않는다 — 이 커맨드가 그
  규약을 상류 호출에 실어 준다. `harness-codex-review`가 `codex exec`에 대해 하는 일과 같다.
  계약을 네 번째로 복붙하지 않았다: **옵트인 계약의 정본은 `commands/harness-task.md`**(질문 시점,
  plan.md가 곧 상태, 건너뛴 단계를 지우지 않고 닫는 형식)이고 이 문서는 그것을 참조하며 **실행**만
  다룬다. `commands/harness-task.md`·`commands/harness-ship.md`·`CLAUDE.md` §1-B에는 실행 정본을
  가리키는 한 줄씩만 더했다. `AGENTS.md`는 건드리지 않았다 — 도구 중립 SSOT이고
  `tests/ship-command.test.mjs`가 그 중립성을 강제한다. Codex 표면은
  `skills/harness-diagram/SKILL.md` 래퍼가 같은 command 계약을 SSOT로 읽으며, description은
  상류 스킬과 트리거가 경합하지 않도록 **활성 harness task 문맥으로 한정**했다.
- **동반 항목 계약 회귀 가드.** `tests/release.test.mjs`에 4건(동반 항목이 있어도 자기 항목만 범프되고
  동반 항목은 그대로 / 자기 항목이 배열 첫 번째가 아니어도 이름으로 찾음 / 자기 항목 중복은 throw /
  동반 항목이 `version`을 들면 `manifest-format`으로 throw)을 추가하고, `tests/manifest-sync.test.mjs`의
  `plugins[0]` 인덱스 접근을 이름 조회로 강화한 뒤 "동반 항목은 40hex `source.sha`로 핀되고 `version`을
  갖지 않으며 저작자를 표기한다"는 저장소 불변식을 새로 고정했다.
- **`docs/prerequisites.md` — 사전 준비 문서.** README에 `## 설치`와 `## 빠른 시작`만 있고
  "무엇이 없으면 무엇이 안 되는가"를 말하는 절이 없었다. 평평한 설치 목록이 아니라 **능력
  매트릭스**로 썼다 — 하드 요구사항은 **Node ≥18 하나뿐**이고(`engines.node`, 런타임 의존성 0개)
  나머지는 전부 degrade 대상이다. `git`조차 하드 요구사항이 아니다: `detectMember`는 `$USER` →
  `unknown`으로 폴백하고 `handoff`는 git 실패를 catch하며 `installPostCommitHook`은 `.git/hooks`가
  없으면 조용히 return한다 — 없으면 "아무것도 안 되는" 게 아니라 post-commit handoff·summary
  브랜치 감지·task 전환 diff가 no-op이 된다. `gh`는 하네스 코드가 한 번도 호출하지 않고
  (`/harness-ship`은 PR을 만들지 않고 멈춘다) `gemini`·`opencode`도 마찬가지다 — 셋 다 **사용자가
  직접 쓰는** 도구지 하네스가 의존하는 도구가 아니다. 에이전트별 연동·확인 방법·호환성 주의
  포함. `README.md`에는 요약표 한 절만 넣고 상세는 이 문서로 링크한다(기존 `### 요구사항`은
  새 절과 모순되므로 포인터 한 줄로 축약).
- **`tests/prerequisites-doc.test.mjs` — 문서↔doctor 드리프트 가드.** `harness-team doctor`가 이미
  런타임 체커이므로 문서가 `EXTERNAL_TOOLS`와 어긋나는 순간 문서가 거짓말이 된다. `EXTERNAL_TOOLS`를
  export하고 **양방향**으로 검사한다: doctor가 검사하는 도구가 문서에 없으면 실패하고, 문서가
  나열한 도구를 doctor가 검사하지 않아도 실패한다. 한 방향만으로는 영원히 통과하므로 역방향이
  실제로 잡아 주는 쪽이다. 표는 한국어 제목이 아니라 `<!-- prerequisites:external-tools -->` 주석
  마커로 찾아 문구를 다듬어도 테스트가 깨지지 않는다.

### Deprecated
- **`/harness-codex-review`·`/harness-codex-adversarial-review` — 1개 마이너 버전 유지 후 제거.**
  두 커맨드와 동명 스킬은 새 커맨드를 엔진 `codex`로 수행하는 얇은 포워딩 문서로 교체했고
  plugin.json 등재는 유지한다. 전역 CLAUDE.md·팀원 워크플로우의 옛 이름 참조가 조용히 깨지는 것을
  막기 위한 전환 창이며, 다음 마이너 버전에서 제거한다.

### Changed
- **AGENTS.md에 D5(2026-08-20) 결정 노트 추가 — 단일 스레드 쓰기 규칙의 범위 정정.** D4(2026-07-28)는
  "Claude·OpenCode는 동시에 병렬로 쓰지 않는다"고만 말하고 금지 범위를 적지 않아, 같은 파일의 작업
  프로토콜 절("집계 파일은 생성물이므로 브랜치를 병렬로 둬도 충돌하지 않는다")과 긴장을 만들었다.
  D5는 그 범위를 **같은 워킹트리·브랜치 안에서의 동시 쓰기 금지**로 명시하고, 격리된 브랜치 또는 git
  worktree에서 작업해 **PR/MR로 병합하는 경로는 허용·권장**임을 못 박는다. D4를 뒤집지 않는다 —
  D4의 "OpenCode는 순차 전환 세션" 규정은 같은 워킹트리를 공유할 때의 기준으로 유지되며, D4 원문도
  그대로 보존된다(D2를 지우지 않은 D4와 같은 append-only 방식). task SSOT 4파일은 각 task 디렉터리에
  격리되고 `docs/task_summary.md`·`docs/<user>/<user>-task.md`는 기본 브랜치에서
  `summary --write`로만 갱신한다는 기존 제약은 그대로다.
- **`CLAUDE.md` §2 서브에이전트 전략 불릿의 범위 명시.** "병렬 작성·결정 에이전트는 두지 않는다"가
  격리 브랜치 병렬까지 금지하는 것으로 읽히지 않도록 "같은 워킹트리·브랜치 안에서"라는 한정을 넣고,
  격리 병렬(브랜치·worktree + PR/MR 병합)이 허용됨을 별도 불릿으로 덧붙였다.
- **`README.md` 설계 스코프 절에 D5 포인터 추가.** "단일 스레드 실행 + 얇은 제어흐름" 문단이 격리
  브랜치 병렬까지 부정하는 것으로 읽히지 않도록, 금지 대상이 같은 워킹트리 동시 쓰기임을 한 문장으로
  명시했다.
- 위 변경은 루트 파일과 `templates/*.hbs` 양쪽에 동일하게 반영되어 새로 scaffold 되는 프로젝트도
  같은 문서를 받는다(`README.md`는 이 저장소 전용이라 짝이 없다).
- **`block-dangerous-git.sh`에 상류 출처 표기 추가 — 동작 변경 없음.** 이 훅은 Matt Pocock의
  [mattpocock/skills](https://github.com/mattpocock/skills)(MIT) `skills/misc/git-guardrails-claude-code`에서
  출발한 **파생물**이며 사본이 아니다. 훅 주석과 `docs/chad/pocock-merge/pocock-merge-artifact.md`에 상류
  경로·대조 커밋(`885e2ca`)·정책 분기(상류는 `git push`를 전부 차단하지만 여기서는 force push만 차단하고
  `checkout -- <file>`·워킹트리 `restore`를 추가로 막는다)를 기록했다. 상류를 핀 참조로 대체하려던 시도는
  성립하지 않는다 — 상류 `plugin.json`이 노출하는 스킬 25개에 이 스크립트가 없고, 이 파일은 `copyTree`가
  소비자 프로젝트의 `.claude/hooks/`로 배달하는 하네스 소유 코드다. 정규식·패턴·exit 코드는 그대로다.
- **`release`의 marketplace 가드를 "배열 길이 1"에서 "이름으로 찾은 자기 항목이 정확히 1개"로 일반화.**
  `marketplace.json.plugins`가 이제 **자기 항목 1개 + 동반 항목 N개**이므로 길이 가드는 동반 항목을
  넣는 순간 릴리스를 깨뜨렸다. 버전 동기화 대상도 `plugins[0]`이 아니라 이름으로 찾은 자기 항목으로
  바꿨다 — 배열 순서에 의존하지 않는다. **가드는 약해지지 않았다**: 자기 항목이 0개(빈 배열·이름
  불일치)거나 2개 이상(중복 등재)이면 여전히 `schema`로 throw 하며, 등재된 이름 목록을 메시지에 싣는다.
  동반 항목 개수를 하드코딩하지 않았으므로 항목이 더 늘어도 코드는 그대로다.
  **동반 항목에는 `version` 필드를 넣지 않는다** — `surgicalVersionReplace`가 매니페스트당
  `"version": "<현재버전>"` 문자열의 **1회 출현**을 가정하므로, 값이 겹치는 날 릴리스가
  `manifest-format`으로 멈춘다. 핀은 `source.sha`로만 표현한다.
- **`MAINTAINING.md`에 "동반 플러그인 — 핀을 올리는 절차" 절 추가.** 핀은 걸어놓고 올리는 법을 안 적으면
  방치된 의존성이 된다. 언제 올리는가("최신이니까"는 이유가 아니다), 올리기 전에 확인할 것(임시
  디렉터리에서 실제로 받아 스킬 표면 확인 / 저장소 루트에 `commands/`가 생겼는지 / major 점프면 동작
  직접 확인), 형식 규칙(`ref`·`version` 금지), 그리고 **옛 clone으로 release를 돌리지 말 것**을 적었다 —
  PATH의 `harness-team`은 보통 marketplace clone 심볼릭 링크라, 옛 길이 가드를 가진 clone은 정상적인
  `marketplace.json`을 읽고도 `schema` 오류로 멈춘다.
- **`README.md`에 "동반 플러그인 (선택)" 절 추가.** 없어도 하네스가 정상 동작한다는 사실, 설치 명령,
  MIT 저작자 표기(Cathryn Lavery), 핀이 자동으로 따라가지 않는다는 사실, vendoring 하지 않는 이유,
  하네스 안에서는 `/harness-diagram`으로 부른다는 사실을 함께 적었다.
- **jq 부재 시의 저정밀 모드를 문서에 명시.** `templates/.claude/hooks/`의 훅 넷은 stdin JSON을
  파싱해 판단하는데, jq가 없으면 grep 폴백으로 `"key": "value"` 문자열만 잘라내 **같은 검사에**
  넘긴다 — **차단은 유지되고 정밀도만 떨어진다.** 한계(JSON 이스케이프 미디코드, 같은 키의 첫
  매치만 읽음, 값을 못 뽑으면 payload 전체 검사)와 "왜 무조건 차단이 아닌가"(훅은 매 도구
  호출마다 돌기 때문에 파싱 실패를 전부 차단하면 어떤 bash 명령도 못 쓴다)를 `docs/prerequisites.md`
  §3과 README 요약표에 적었다. 이 변경은 **훅 코드를 건드리지 않는다** — 동작 수정은 별도 작업이며
  여기서는 사실만 기술한다. `doctor`가 jq만 `optional`이 아닌 `warning`으로 보고한다는 점도 함께
  명시했다(다른 넷은 없으면 기능이 꺼질 뿐이지만 jq는 판정 정확도를 좌우한다).
- **호환성 주의 — `mattpocock-skills`의 `writing-for-agents`.** 그 스킬의 description이
  *"Use when … modifying AGENTS.md or CLAUDE.md"* 라 이 저장소에서 자동 발동하는데, 여기의
  `AGENTS.md`·`CLAUDE.md`·`GEMINI.md`는 `templates/*.hbs`에서 생성되고 `harness:section` 마커 블록이
  루트와 템플릿 쌍으로 같아야 `tests/agent-files.test.mjs`·`tests/e2e/ssot-consistency.test.mjs`가
  통과한다. 루트만 고치면 CI가 깨지고 원인을 찾기 어렵다. 나머지 중복(`diagnosing-bugs`↔`fix-bug`,
  `tdd`↔`harness-unittest` 계열, `code-review`↔`harness-codex-review`, `grilling`↔`harness-interview`,
  `domain-modeling`↔spec의 Ontology)은 **무해한 중복**이라 어느 쪽을 쓸지만 정하면 된다.


### Fixed
- **`MAINTAINING.md`의 "새 커맨드 추가" 표 정정.** 모든 커맨드에 `bin/harness-team.mjs` 서브커맨드
  등록을 요구했지만 실제로는 **CLI를 감싸는 커맨드만** 해당한다(`harness-interview`·`harness-ship`처럼
  절차가 전부 에이전트 판단인 커맨드는 CLI가 없다). 반대로 `manifest-sync`가 실제로 강제하는
  `skills/<name>/SKILL.md` 래퍼와 `docs/harness-overview.html` 재생성은 표에서 빠져 있었다 —
  재생성은 `git ls-files` 기반이라 **새 파일을 `git add` 한 뒤** 돌려야 한다는 함정까지 함께 적었다.
- **`README.md`의 슬래시 커맨드 수 3곳 동기화** (21 → 22).
- **`diagram-design`을 "Claude Code 전용"이라고 단정한 서술 정정.** 그 저장소에는
  `.codex-plugin/plugin.json`이 있고 `"skills": "./skills/"`를 선언한다 — Codex도 이 스킬에 접근할
  수 있다. `CLAUDE.md` §1-B(및 템플릿 쌍), `commands/harness-task.md`, `commands/harness-ship.md`,
  `skills/harness-ship/SKILL.md`의 표현을 "별도로 설치되는 외부 플러그인이며 머신마다 있을 수도
  없을 수도 있다"로 바꿨다. 핵심(하드 의존 금지·probe → degrade → record)은 그대로다.
- **`README.md`의 슬래시 커맨드 수 3곳 동기화** (22 → 23, `/harness-diagram` 추가).
- **`plugins[0]`을 가리키던 문서 2곳 정정.** `commands/harness-release.md`의 스키마 오류 대응 절과
  `README.md`의 버전 확인 팁이 인덱스 0을 "우리 항목"으로 단정하고 있었다. 이름으로 찾는 **자기 항목**
  기준으로 바꾸고, 동반 항목은 버전 동기화 대상이 아니므로 지우지 말라는 사실을 함께 적었다.
- **`doctor`의 거짓 CLI-drift 경고 차단.** `installedHarnessVersion`이 installed record를
  `<plugin>@<marketplace>` 키의 **marketplace 반쪽만으로** 찾고 있었다 — "하네스는 이 마켓플레이스에
  플러그인 하나만 소유한다"는 전제였고, 동반 항목을 등재하는 순간 그 전제가 깨진다. 동반 플러그인
  레코드가 먼저 열거되면 그 버전을 하네스 버전으로 읽어 실제로는 없는 drift를 경고한다. 키의 양쪽
  반을 대조하도록 고치고 `HOOK_CLI_PLUGIN_NAME`을 노출했다.
- **surgical 치환이 의도한 대상에 적중했는지 검증.** needle은 raw 문자열이라 "정확히 1회 출현"이
  "우리 필드에 적중"을 뜻하지 않는다. 자기 항목이 `"version":"x"`(공백 없음)이고 동반 항목이
  `"version": "x"`면 count는 1이고 **동반 항목이 범프되며 하네스 버전은 조용히 남는다.** 치환 후
  파싱해 매니페스트 4개 각각의 의도한 필드가 실제로 새 버전이 됐는지 확인하고, 아니면
  `manifest-format`으로 멈춘다.
- **marketplace 카탈로그 유효성 검사 강화.** 자기 항목 개수만 세면 중복된 **동반** 이름이나
  `null`/이름 없는 항목을 통과시킨 채 잘못된 카탈로그를 clone으로 복사한다. 모든 항목이 문자열
  `name`을 가진 객체이고 이름이 유일해야 한다는 검사를 추가했다 — release는 그 복사 전 마지막 게이트다.
- **`--dry-run`을 진짜 preflight로 만듦.** 형식 검증(surgical 치환 계산) 전에 반환하고 있어서,
  실제 실행이 `manifest-format`으로 멈추는 트리에서도 dry-run은 성공을 보고했다. 계산·검증을 반환
  앞으로 옮겼다. dry-run이 byte 무변경이라는 성질은 그대로다(테스트로 확인).
- **jq가 없으면 Claude 훅 4개가 조용히 무력화되던 fail-open 수정.**
  `auto-format.sh`·`block-dangerous-git.sh`·`pre-commit-check.sh`·`protect-files.sh`는 stdin
  payload를 `jq -r`로 파싱했다. jq가 PATH에 없으면 `TOOL_NAME`/`FILE_PATH`가 빈 문자열이 되어
  `!= "Bash"` 분기로 빠지고 **exit 0(허용)** 했다 — 통제된 PATH 실측: `git push --force`가
  jq 있으면 exit 2, 없으면 exit 0. `.env` 편집도 마찬가지. 이제 jq 부재를 `command -v`로 감지해
  `"key": "value"` 문자열만 잘라내 **같은 패턴·같은 판정**으로 검사한다(저정밀 모드).
  "jq 없으면 무조건 차단"은 하지 않는다 — 훅은 매 도구 호출마다 돌기 때문에 그건 어떤 bash 명령도
  못 쓰는 상태를 만든다. payload 전체 스캔도 채택하지 않았다: 모델이 쓴 `description` 문구가
  정규식을 완성시켜 `git checkout -b feat/x`(설명에 ` -- ` 포함) 같은 **안전한 명령이 차단**된다.
  차단 시 메시지와 `doctor`가 저정밀 모드임을 알린다. 잔여 한계: JSON 이스케이프를 디코드하지
  않으므로 `git push\t--force`처럼 구분자가 인코딩된 명령은 폴백에서 통과한다.
- **`doctor`의 jq 표시를 optional → warning으로 승격.** 나머지 4개(gh·codex·gemini·opencode)는
  없으면 기능이 꺼질 뿐이지만 jq는 없으면 훅의 판정 정밀도가 떨어진다. `fail++`는 하지 않으므로
  exit code 계약은 그대로다.
- **훅 차단/허용 매트릭스 자동화 테스트 신규**(`tests/hooks-jq-fallback.test.mjs`). 2026-07-02
  병합 당시 수동으로만 돌리던 매트릭스를 **jq 있는 PATH와 없는 PATH 양쪽**에서 돌린다 —
  차단 10종·허용 12종 + description 오탐 가드 + 알려진 잔여 리스크(커밋 메시지 오탐, `git -C`
  프리픽스 우회) 현재 동작 고정 + 4개 훅 공통 폴백 블록 동일성(복붙 드리프트) 가드.
- **jq-fallback 보안 수정이 기존 설치에 도달하지 못하던 배달 갭 수정 (PR #29 후속 P1-1).**
  훅 수정은 템플릿에만 실렸고 `copyStaticAssets`는 훅을 `skipExisting`으로 복사한다 — init/apply
  어느 쪽도 설치본을 갱신하지 않아, 실측으로 구버전 설치본은 여전히 fail-open이었다.
  `migrate`의 `refreshClaudeHooks`를 훅 4개로 확장했다: 설치본이 **과거에 배포된 버전과 바이트
  동일**(sha256 테이블, 출처는 git blob 이력·`tests/fixtures/stock-hooks`)할 때만 confirm/`--yes`
  후 최신 템플릿으로 갱신하고, 목록 밖(커스터마이즈)은 절대 덮지 않고 안내만 한다.
  기존 pnpm-hardcoded 시그니처 분기는 바이트 드리프트한 초기 설치본용 그물로 보존.
- **폴백 블록 없는 설치본에 "차단은 유지"라고 말하던 `doctor` 거짓 안내 수정 (P1-2).**
  jq 부재 경고가 설치본 훅의 `harness:jq-fallback` 마커를 확인해 분기한다 — 마커 없는 훅이
  있으면 "조용히 무력화(fail-open), `harness-team migrate` 필요"로, 전부 마커가 있으면 현행
  저정밀 문구로. 어느 쪽이든 warning이며 `fail++`하지 않는다(exit code 계약 유지).
- **jq 경고에 remedy 없던 `next_actions` 공백 수정 (P2-3).** jq 부재 시 플랫폼별 설치
  명령(`jqInstallAction`)을, 마커 없는 훅이 있으면 `harness-team migrate`를 함께 push한다 —
  "remedy 없는 경고는 노이즈" 원칙 준수. 중복 action은 Set으로 정리.
- **extraction-failure 경로 행위 커버리지 추가 (P2-2).** 기존 32개 테스트는 정상 payload만
  덮어서, tool_name 게이트의 `&&` 가드를 `;`로 바꾸거나 `|| COMMAND="$INPUT"` 폴백을
  `|| COMMAND=""`로 무력화해도(원래의 fail-open 재현) 0 fail이었다. tool_name 추출 실패
  payload 차단·command 추출 실패 시 전체 스캔 차단을 nojq 모드에서 고정 — mutation 2종
  각각이 신규 테스트를 fail시키는 것을 실측 확인.
- **폴백 한계 서술 일반화 + `\uXXXX` 우회 핀 (P2-1).** 우회는 `\t` 한 종류가 아니라 일반적이다
  — 값 속 문자 하나만 `\uXXXX`로 인코딩해도 저정밀 매칭이 뚫린다(`--force` 실측).
  블록 주석을 "이스케이프를 일절 디코드하지 않는다"로 고치고, nojq exit 0 / jq exit 2를
  잔여 리스크 핀 테스트로 고정했다. bash 이스케이프 디코더는 구현하지 않는다(해법: jq 설치).
- **폴백 추출을 `tool_input` 이후로 스코프 (P3-1).** 공유 블록에 `json_input_field()`를 추가해
  command/file_path 추출을 `"tool_input"` 마커 뒤로 좁혔다 — 최상위 동명 키를 먼저 잡는
  오인을 차단하고, 마커가 없으면 `${...#...}`가 원문을 그대로 돌려줘 전체 스캔이 유지된다
  (fail-closed). tool_name은 tool_input 밖이므로 종전 그대로.

## [0.16.1] - 2026-08-19

### Fixed
- **`codex exec` 리뷰가 무한 blocking 되던 문제** — `codex exec`는 프롬프트를 인자로 받고도 stdin이 열려
  있으면 추가 입력을 기다린다. 출력에 `Reading additional input from stdin...` 한 줄만 남고 CPU 0.01~0.04s로
  멈춘 채 끝나지 않는다. `commands/harness-codex-review.md`와 `harness-codex-adversarial-review.md`가
  `< /dev/null` 없는 호출을 문서화하고 있었고, 에이전트가 그대로 복사하므로 이 하네스를 쓰는 **모든
  프로젝트에서 재발**했다. 실제로 리뷰 2건이 각각 38분·63분을 멈춘 채 소모했다. 두 명령 문서의 모든
  호출 예시에 `< /dev/null`을 넣고 생략하지 말라는 경고를 달았다.
  (`tests/sim/codex-agentloop.mjs`는 이미 `stdio: ['ignore', …]`라 영향 없음.)
- **`summary --write` 가드가 fail-open이던 문제** — git 조회가 실패하면 `branch === null`이 되어 가드를
  통째로 건너뛰고 원장을 썼다. git이 없거나 저장소를 읽을 수 없는 상황을 "브랜치가 없다"로 오해하는
  것인데, 그때가 바로 어디에 있는지 모르는 상황이다. 이제 "저장소가 아님"(안전 — 충돌할 브랜치가 없다),
  "브랜치 확인 실패"(거부), "브랜치 확인됨"을 구분한다. 저장소 여부는 두 번째 git 호출이 아니라
  파일시스템에서 `.git`을 찾아 판정하므로, 깨진 git 바이너리가 "저장소 아님"으로 위장할 수 없다.
  브랜치 조회도 `rev-parse --abbrev-ref HEAD` 대신 `branch --show-current`를 쓴다 — 전자는 커밋이 없는
  새 저장소(unborn HEAD)에서 실패하는데, 그곳은 원장을 렌더링하기에 아무 문제 없는 자리다.
- **`release`의 self-copy 판정이 심볼릭 링크를 놓치던 문제** — `path.resolve()` 문자열 비교라, source를
  clone의 심볼릭 링크 경로로 열면 물리적으로 같은 디렉터리인데도 다르다고 봤다. `realpath`로 비교한다.
- **`src/commands/summary.mjs`가 git에서 binary로 취급되던 문제** — Map 키 구분자로 리터럴 NUL 바이트가
  들어가 있었다. 동작에는 문제가 없지만 `git diff`·`git show --stat`이 내용을 보여주지 못했고,
  **이 파일을 대상으로 한 리뷰에서 정작 파일이 통째로 안 보였다.** 구분자를 `/`로 바꾸고
  NUL 부재를 회귀 테스트로 고정했다.

## [0.16.0] - 2026-08-19

### Changed
- **원장(`docs/task_summary.md`, `docs/<user>/<user>-task.md`)이 생성물이 되었다 — 병렬 브랜치 충돌 제거.**
  이전에는 `task`가 요약표 끝에 행을 append하고 사용자 인덱스의 `## Open` 헤더 바로 아래에 항목을
  insert했으며, `done`이 두 파일을 다시 고쳤다. 새 항목이 **항상 같은 위치**에 들어가므로 내용이 서로
  겹치지 않는 브랜치끼리도 반드시 머지 충돌이 났다. 실제로 소비 프로젝트에서 MR 두 건이 이 두 파일
  때문에 충돌해 수동 rebase와 force-push가 필요했고, 정작 각 MR의 실제 변경 파일은 겹치지 않았다.
  이제 `task`/`done`은 자기 task 디렉터리의 `<name>-meta.json`만 쓰고 원장은 건드리지 않는다.
  브랜치가 공유 파일을 수정하지 않으므로 충돌이 **구조적으로 불가능**하다.

### Added
- **`harness-team summary`** — task 디렉터리를 스캔해 원장을 렌더링한다. 인자 없이 실행하면 stdout으로
  출력하고(읽기 전용), `--write`는 파일을 갱신하며, `--check`는 원장이 낡았으면 exit 1(mutation 없음, CI용).
  `--write`는 **기본 브랜치에서만** 동작한다 — 이 가드가 없으면 누군가 feature 브랜치에서 실행해 방금
  없앤 충돌을 되살린다(`--force`로 우회 가능). 렌더는 결정론적이라(요약표 created 오름차순, 인덱스 최신순)
  재생성해도 diff가 튀지 않는다.
- **`<name>-meta.json`** — task별 기계 소유 상태(`created`/`status`/`closedAt`). SSOT 4파일이 아니며 손으로
  고치지 않는다. spec.md는 에이전트가 통째로 덮어쓰고 handoff.md는 post-commit hook이 다시 쓰므로
  둘 다 harness가 읽어야 하는 상태를 담을 수 없다.
- **`migrate`의 원장 → meta.json 백필** — 과거 task는 상태와 created가 디렉터리에서 파생되지 **않는다**.
  실측: 한 저장소에서 원장의 `✅ done`은 6개인데 handoff의 `— 완료` 마커는 4개뿐이었고, `done`이 인덱스의
  `- <name> (created …)`를 `- ✅ <name>`으로 덮어쓰기 때문에 완료된 task는 원장이 created의 유일한 출처였다.
  백필 없이 전환하면 과거 task가 전부 open으로, 날짜 없이 표시된다.

### Fixed
- **`release`가 개발 저장소와 marketplace clone이 같은 디렉터리일 때 중단되던 문제** — 메인테이너는 보통
  marketplace clone 안에서 개발하므로 `root === marketplaceDir`이 된다. 8단계의 marketplace 동기화가
  `marketplace.json`을 자기 자신에게 복사하려 해 `cp`가 `EINVAL (src and dest cannot be the same)`로
  던졌고, 매니페스트 4개와 cache는 이미 새 버전으로 올라간 **반쯤 적용된 트리**가 남았다. 실제로 0.16.0
  릴리스에서 발생했다. 이제 두 경로가 같으면 동기화를 건너뛴다(clone이 곧 source이므로 옮길 것이 없다).
  같은 경우 stale clone 경고도 내지 않는다 — 자기 자신을 뒤처졌다고 경고하는 셈이었다.
- **`summary --write`가 `master` 기본 브랜치 저장소를 오거부하던 문제** — `origin/HEAD`가 없으면 기본
  브랜치를 `main`으로 단정했다. 이제 `origin/HEAD`가 없을 때 `main`/`master` 둘 다 인정한다.
  `init.defaultBranch`는 조회하지 않는다 — 대개 전역 설정이라 "새 repo를 만들 때의 선호"일 뿐이고,
  `main` 선호를 가진 사용자가 `master` 저장소에서 작업하면 같은 오거부가 발생한다.

## [0.15.2] - 2026-08-13

### Fixed
- **전역 CLI가 조용히 구버전으로 남던 문제** — 릴리스 뒤 이 플러그인은 세 곳에 존재한다: 버전별 cache(설치본), marketplace clone(카탈로그), 그리고 PATH의 `harness-team`(훅과 터미널이 실제로 실행하는 바이너리). 세 번째는 보통 clone을 가리키는 심볼릭 링크인데 `release`는 clone의 `marketplace.json`·`commands/`만 덮어쓴다. 그래서 clone이 옛 커밋에 멈춘 채 버전만 새 값이 되는 **자기모순 트리**가 되고, `installed_plugins.json`은 새 버전을 가리키는데 훅은 옛 코드로 돈다. 실제로 0.15.1 직후 이 상태에서 전역 CLI가 0.14.0이었고, 0.15.1이 고친 `--help` 가드가 없어 `harness-team release --help`가 또 진짜 릴리스를 수행했다. 이제 `release`가 clone이 뒤처졌음을 `⚠️`와 `next:` 힌트로 알리고, `doctor`에 `global CLI version drift` 검사가 추가돼 PATH CLI 버전과 설치 버전이 다르면 경고한다. 이 검사는 **plugin-dev 저장소에서도 실행된다** — 다른 소비자 전용 검사와 달리, 전역 CLI와 소스 트리가 가장 크게 벌어지는 곳이 메인테이너 머신이고 이번 사고도 거기서 났다. `release`가 clone을 대신 git pull 하지는 않는다(남의 checkout을 건드리는 것은 이 명령의 일이 아니다). MAINTAINING.md에 세 위치와 갱신 주체를 표로 명시했다.
- **doctor가 warning 뒤에도 `All checks passed`를 출력하던 문제** — 텍스트 모드의 경고 집계가 JSON 모드에서만 채워지는 `checks` 배열을 읽어 항상 0이었다. `⚠️` 줄을 출력한 직후 초록 결론을 내는 셈이라, 같은 실행의 JSON(`status: "warning"`)과도 어긋났다. 이제 두 모드가 같은 카운터를 공유한다. 드리프트 검사와 무관한 선행 결함이지만 새 경고가 이 모순을 눈에 띄게 만들었다.

## [0.15.1] - 2026-08-13

### Fixed
- **`--help`가 명령을 실제로 실행하던 문제** — CLI는 `--help`를 **command 자리에 있을 때만** 인식했다. `harness-team release --help`는 `help`를 평범한 boolean 플래그로 파싱한 뒤 라우터로 내려가 **진짜 patch 릴리스를 수행**했다(매니페스트 4개 범프 + `~/.claude` 캐시·마켓플레이스·`installed_plugins.json` 쓰기). 처음 보는 CLI를 `--help`로 탐색하는 건 사람과 에이전트 모두의 기본 동작이라, 이 구멍은 우연이 아니라 반복해서 밟힌다. 같은 원인으로 **모르는 플래그가 조용히 `true`로 수용**돼 오탈자(`--dryrun`)도 기본값 릴리스가 됐고, 값이 빠진 `--target`은 boolean이 경로 해석에 도달해 무관한 TypeError로 죽었다. 이제 `src/cli-args.mjs`의 `resolveInvocation`이 argv 전체를 먼저 해석해 help/version 응답·미지 플래그 거부(exit 2)·값 누락 거부를 **라우터에 닿기 전에** 끝낸다. 명령 테이블이 help 문구와 허용 플래그의 단일 소스라 "허용되는 플래그"와 "문서화된 플래그"가 구조적으로 같아진다.
- **`--no-symlinks` 죽은 문서** — `3ebbbc2`에서 구현이 사라졌는데 help 문구에만 남아 있었다. 엄격 검증이 들어오면서 실제로 거부되므로 help에서 제거했다.
- **수용되지만 무시되던 backup 플래그** — 1차 수정이 `--backup-dir`/`--backup-parent`를 backup 계열 명령 전체에 허용했는데, `backup`·`migrate`는 `loadBackupDir`만 호출해 둘 다 읽지 않고 `--backup-parent`는 init/apply만 읽는다. `harness-team backup --backup-dir B`가 조용히 기존 설정 A에 대해 파일을 옮기는, 고치려던 것과 같은 종류의 실패다(Codex 외부 리뷰 지적). 이제 각 명령은 자기 구현이 실제로 읽는 플래그만 선언하고, 선언한 플래그가 해당 모듈에서 읽히지 않으면 테스트가 실패한다.
- **`--` 종료자와 값 위치의 help 토큰** — `--`가 빈 이름 플래그로 파싱돼 `retro -- --help` 같은 자유 텍스트가 거부됐고, argv 전체를 훑는 help 스캔 탓에 `doctor --target -h`처럼 `-h`가 값인 경우도 help로 새어 나갔다. 이제 `--` 뒤는 전부 positional이고, 플래그로 소비된 help 토큰만 usage 요청으로 센다. `relase --help`처럼 모르는 명령은 `--help` 유무와 무관하게 exit 1로 통일했다.

### Added
- **`harness-team --version`** — 없던 명령이라 `Unknown command`로 떨어졌다. CLI를 안전하게 탐색하려는 호출이 에러가 되면, 다음 시도는 부작용 있는 명령이 된다.

## [0.15.0] - 2026-08-13

### Added
- **Codex SessionStart 훅 템플릿** — `templates/.codex/hooks.json`을 신설해 `apply`/`init`이 대상 프로젝트에 설치한다. Claude 쪽 `.claude/settings.json`과 동일하게 `harness-team session-context`를 호출하므로 Codex 세션도 활성 task의 Context Card를 주입받는다. 훅은 Codex 세션의 cwd에서 실행되므로 `--target "$(git rev-parse --show-toplevel || pwd)"`로 저장소 루트를 직접 해석한다 — 하위 디렉터리에서 Codex를 띄워도 "활성 task 없음"으로 오보하지 않는다. `.claude/settings.json`·`.opencode/opencode.json`과 같은 JSON deep-merge 레인을 쓰므로 이미 자기 Codex 훅을 작성한 프로젝트도 harness 그룹을 추가로 얻는다(사용자 훅 보존, 재적용 멱등). `doctor`는 파일 존재·JSON 유효성만이 아니라 **harness SessionStart 훅이 실제로 들어 있는지**까지 확인한다 — 손으로 편집해 harness 그룹이 빠진 파일은 유효한 JSON이라 파싱 검사만으로는 healthy로 보이지만, 그 상태가 곧 Codex 세션이 조용히 task context를 잃는 드리프트다. apply 스모크가 3개 스택 전부에서 생성을 어써션한다.
- **`.codex`를 백업 아키텍처 관리 대상에 포함** — `backup`/`clone`/`symlink`/`delete`/`upgrade`의 item 목록(JS 5곳 + shell 템플릿 3곳)과 AI gitignore 항목에 `.codex`가 빠져 있었다. 그대로면 `backup` 시 `.codex`만 프로젝트에 실물로 남고 `delete` 시 잔재가 남는다.

### Changed
- **규칙 표면의 비대칭 명시** — README 강제력 표에 `경로 스코프 규칙` 열을 추가하고, `.claude/rules`가 팀 전체 규칙이 아니라는 경고를 넣었다. 경로 스코프 규칙을 읽는 건 Claude Code(+미러를 받는 Cursor)뿐이고 Codex·Gemini·OpenCode는 `.claude/`를 보지 않는다 — 리뷰어(Codex)가 모르는 기준으로 리뷰하는 상황을 막으려면 리뷰 기준은 `AGENTS.md`에 있어야 한다.
- **강제력 비대칭 표 정정** — README의 `Codex | hooks 0`은 0.11.0 probe 기준이라 낡았다. Codex CLI 0.147.0은 프로젝트 로컬 `.codex/hooks.json`을 지원한다(`~/.codex/config.toml` `[hooks.state]`에 신뢰 등록 확인). 훅이 Claude Code 전용 메커니즘이라는 설명을 걷어내고, 훅 표면과 커맨드 표면을 분리해 기술했다 — 슬래시 커맨드는 여전히 Claude Code 전용이고 Codex 스킬은 `.codex-plugin` 별도 설치가 필요하다.

### Fixed
- **Cursor 규칙 미러가 경로 스코프를 파괴하던 문제** — `.claude/rules/*.md`의 `paths:` frontmatter는 Claude Code가 매칭 파일을 읽을 때만 로드하라는 선언인데, 미러는 이를 무시하고 `alwaysApply: true`를 붙인 뒤 원본 frontmatter를 본문에 그대로 남겼다. 결과적으로 Cursor에서는 좁혀 둔 규칙이 항상 로드되고 죽은 frontmatter가 리터럴 텍스트로 남았다. 이제 `paths:` → Cursor `globs:`(auto-attach, `alwaysApply: false`)로 번역하고 원본 frontmatter는 소비한다. `paths:`가 없는 규칙만 `alwaysApply: true`로 유지한다.
- **원본이 사라진 Cursor 미러가 영구히 남던 문제** — 미러가 쓰기만 하고 지우지 않아, 규칙 이름을 바꾸거나 하위 폴더로 옮기면 옛 `.mdc`가 그대로 남고 Cursor는 그것을 계속 로드했다. 규칙 하나가 옛 스코프와 새 스코프로 두 번 적용되는 셈이다(재귀 미러링이 들어가면서 "규칙을 폴더로 정리"가 실제 시나리오가 됐다). 이제 `.harness/cursor-mirror.json`에 **직전 실행이 쓴 경로를 기록**하고, 그 기록에 있으면서 이번에 다시 쓰이지 않은 산출물만 제거한다. 삭제 권한을 파일 내용이 아니라 기록에서 가져오는 이유는, 생성 `.mdc`에 찍는 `<!-- harness:mirror -->` 스탬프가 공개 문자열이라 생성물을 복사해 만든 사용자 규칙도 그 스탬프를 갖기 때문이다 — 그런 사본과 구버전 하네스 산출물은 기록에 없으므로 안전하다. 스탬프는 2차 게이트로 남아, 사용자가 스탬프를 지우면 인수한 것으로 보고 건드리지 않는다. `.claude/rules`가 통째로 삭제된 경우도 prune 대상이며, 비게 된 디렉터리를 정리하고 `sync`가 prune 건수를 보고한다.
- **`globs:` 값이 YAML로 파싱되지 않던 경우** — `**/*.ts`·`[id].tsx`처럼 YAML indicator로 시작하는 glob이 첫 항목이면 생성된 Cursor frontmatter가 통째로 파싱 불가였다(`**`는 alias, `[`는 flow sequence로 읽힌다). 현 템플릿 4개는 전부 `src/`·`app/` 선행이라 우연히 통과하고 있었다. 이제 indicator로 시작할 때만 작은따옴표로 감싼다 — 일반 케이스는 Cursor 문서의 평문 형태를 그대로 유지한다.
- **하위 디렉터리 규칙이 Cursor에 누락되던 문제** — 미러가 최상위 `readdir` 하나만 돌아 `.claude/rules/frontend/styling.md` 같은 규칙을 건너뛰었다. Claude Code는 `.claude/rules/**/*.md`를 재귀 탐색하므로, 규칙을 폴더로 정리한 프로젝트는 Claude에는 있고 Cursor에는 없는 규칙이 조용히 생긴다. 이제 재귀 탐색으로 구조를 보존해 미러하고(`frontend/styling.md` → `.cursor/rules/frontend/styling.mdc`), 공유 규칙 심볼릭 링크도 따라가되 realpath 집합으로 순환을 차단한다.
- **Codex 스킬 커맨드 안내 공백** — `skills/harness-team/SKILL.md`의 커맨드 목록에 에이전트가 직접 호출해야 하는 `context init|check`(0.13)와 `release`(0.12)가 빠져 있었다. Codex는 이 스킬이 유일한 진입점이라 안내 공백이 곧 기능 공백이다. 훅·하네스가 호출하는 `session-context`·`boundary check`는 직접 호출 금지로 명시했다.

## [0.14.0] - 2026-08-08

### Added
- **Codex 외부 리뷰 커맨드** — `/harness-codex-review`와 적대적 변형 `/harness-codex-adversarial-review`를 추가했다. 두 커맨드는 `codex exec --sandbox read-only`를 직접 실행하고 인수(`--base <ref>`·focus)를 해석하며, base가 없으면 `origin/main` → `main`으로 물러난다. 커맨드가 절차 SSOT이고 동명의 스킬이 Codex 표면 래퍼다. openai-codex 플러그인의 `/codex:review`류는 `disable-model-invocation`이라 모델이 호출할 수 없어, 타 플러그인 내부가 아닌 CLI 계약에만 의존하도록 하네스가 절차를 소유한다. (#19)
- **복구 명령 회귀 테스트** — npm 공개 저장소를 가리키는 설치 형태(`npm i`/`install`, `-g`/`--global`, 따옴표 유무)가 `doctor` 출력과 README 어디에도 없음을 어써션한다. plugin-dev 저장소의 n/a skip 분기와 실제 bin `--help` 검증도 함께 고정했다. mutation 4건이 전부 실패로 잡히는 것을 확인했다. (#18)

### Fixed
- **`checkHookCli` 타임아웃 정합** — 같은 작업(node spawn)을 하는 `checkSelfCli`와 동일하게 5초로 맞췄다. 짧은 예산은 느린 머신의 spawn을 "훅이 실행되지 않음"으로 오보할 수 있다. (#18)

## [0.13.0] - 2026-08-07

### Added
- **task 활성화 평문 다음 단계 안내** — `harness-team task <name>`으로 task를 새로 만들거나 재활성화할 때, 평문 출력이 spec 작성부터 done까지 이어지는 다음 단계를 안내한다. 재활성화 시에는 plan의 현재 단계 힌트도 함께 보여준다. `--json` 스키마는 변경하지 않는다.
- **doctor 훅 CLI 실행 가능성 검사** — `harness-team doctor`가 PATH의 `harness-team`이 실제로 실행되며 `session-context`/`handoff`를 지원하는지 확인하고, 실패하면 전역 CLI를 다시 링크하라는 복구 안내를 낸다. 플러그인 소스 저장소 자신은 이 검사를 n/a로 skip한다(소비자 전용 검사이므로).

### Changed
- **README 온보딩 3채널 문서화** — `apply` / Claude Code 플러그인 설치 / 전역 CLI 링크가 서로 독립된 채널임을 표로 명시하고, 이미 하네스가 적용된 저장소를 clone한 팀원이 밟아야 할 복구 절차(플러그인 설치 → 전역 CLI 링크 → `doctor`)를 추가했다.
- **에이전트별 강제력 비대칭 표** — Claude Code(hooks 4종 + 커맨드 19개)와 그 외 에이전트(OpenCode/Gemini/Cursor/Codex, hooks 0)가 받는 강제력 차이를 README에 표로 명시했다. 훅이 Claude Code 전용 메커니즘이라는 구조적 이유를 함께 설명한다.

### Fixed
- **설치 안내 결함** — `npm i -g harness-aijient-team`은 이 패키지가 npm 공개 저장소에 배포되지 않아 404로 실패하던 안내였다. README·`doctor`의 경고 detail·JSON `nextActions`를 모두 `/plugin install`이 만드는 로컬 마켓플레이스 클론 경로(`npm i -g ~/.claude/plugins/marketplaces/harness-aijient-team-marketplace`)를 링크하는 실제 동작 절차로 일치시켰다. npm 공개 배포는 하지 않기로 확정했다.

## [0.12.0] - 2026-08-03

### Added
- **최신 변경 설명 드리프트 가드** — 릴리스 도구가 매니페스트 버전을 bump한 뒤 사람이 최신 변경 설명을 갱신하고 같은 버전의 스냅샷을 남긴다. Node 내장 테스트가 패키지 버전·문서 제목·요약·스냅샷·두 파일의 완전한 일치를 확인해 오래된 최신 문서를 차단한다.
- **Task Context Card 생명주기** — task를 만들 때 현재 작업에 필요한 작은 비-SSOT 카드를 함께 만들고, 세션 시작 시 유효한 카드만 breadcrumb 뒤에 주입한다. 긴 task를 재개할 때 전체 문서를 다시 읽지 않고도 현재 단계와 다음 검색 단서를 복원할 수 있다.
- **컴포넌트·통합 테스트 워크플로우** — `/harness-comptest`와 `/harness-inttest`가 테스트 경계에 맞는 전략, 목킹 규칙, 실패 경로 검증을 안내한다. 단위 테스트가 맡지 않아야 할 UI·프로세스 경계 테스트를 명확히 분리한다.
- **L5 skilltest 하네스** — 에이전트 워크플로우 스킬을 fixture 프로젝트에서 실제로 실행하고, 생성된 테스트와 production source 비파괴 여부까지 채점할 수 있다. CLI·scaffold 테스트가 닿지 못하던 스킬 동작을 검증한다.
- **경계 계약 검증** — task가 선언한 생산자·소비자 JSON Schema를 plan 단계 완료 전에 결정론적으로 대조한다. 응답 래핑, 이름, 케이스 변환처럼 한쪽 명세만 봐서는 놓치는 불일치를 조기에 차단한다.
- **비공개 도구 호출 관측 기록** — Claude 도구 호출의 빈도·시간·결과 크기를 원문 없이 허용목록 메타데이터로 기록한다. 안전한 키를 확보하지 못하면 기록하지 않아 프롬프트·경로·자격증명이 로그로 새지 않는다.
- **agent 파일 드리프트 검사** — 실제 apply 대상 목록을 정본으로 사용해 템플릿의 managed section과 저장소 루트 적용본이 같은지 CI에서 확인한다.

### Changed
- 프로젝트 설명을 런타임 오케스트레이터가 아닌 **설정·상태 하네스**로 정정하고, 쓰기 작업은 단일 스레드로 수행하도록 역할 문서를 일치시켰다. 탐색용 서브에이전트와 순차 드라이버 전환은 그대로 지원한다.
- 아키텍처 개요를 Mermaid 원본·manifest·추적 소스에서 생성하도록 전환했다. 명령과 파일 인벤토리는 각 정본을 가리키므로 문서를 손으로 중복 갱신하지 않는다.
- README와 개요에 복제돼 있던 목록은 최신화하지 않고 정본 포인터로 축소했다. 같은 사실의 사본이 서로 다른 상태로 남는 문제를 제거했다.

### Fixed
- skilltest 채점이 문자열·템플릿·주석 속 가짜 GWT 표식을 코드 구조로 오인하지 않도록 구문 기반으로 바꾸고, 닫히지 않은 문자열이 다음 줄까지 가짜 인용 구간을 만들던 근본 원인을 수정했다. 정상 테스트가 조용히 실패하던 오탐과 이를 위한 우회 계층이 사라졌다.
- failure capsule의 범위를 CommonMark 제목 문법에 맞췄다. 하위 제목은 capsule 안에 남되 제목 자체는 내용 예산으로 세지 않고, fenced code와 들여쓴 코드의 heading 유사 줄은 올바르게 구분한다.

### Removed
- 아무 코드나 문서도 참조하지 않고 실제 시뮬레이션 출력과도 맞지 않던 `harness-sim` 리포트 템플릿을 제거했다.

---

## [0.11.0] - 2026-07-11

### Added
- **`/harness-unittest` 커맨드** (`commands/harness-unittest.md` + `skills/harness-unittest/SKILL.md`) — JS/TS/React/React Native 프로젝트에 Vladimir Khorikov 원칙 기반 단위테스트를 작성하는 에이전트 워크플로우. 기술스택 자동 감지(Vitest/Jest·web/RN·TS·Testing Library·msw) → 스코프 파싱(file/session/feature/folder/project) → Khorikov 4대 기둥(리팩토링 내성 최우선)을 금지/허용 규칙으로 강제 → GWT 구조 → React/RN 특화 규칙 → 위험 기반 커버리지 → 뮤테이션 자가점검 검증. `plugin.json` `commands` + README 커맨드 표 + Codex 래퍼 스킬에 등록.
- Codex 플러그인 어댑터 추가: `.codex-plugin/plugin.json`과 `skills/harness-team`을 통해 같은 레포를 Codex 플러그인으로도 사용할 수 있게 함. Claude Code 플러그인 구조는 유지하고 공통 코어(`bin/`, `src/`, `templates/`, `AGENTS.md`)를 공유.

### Changed
- `harness-team release`와 manifest-sync 테스트가 `.codex-plugin/plugin.json`까지 포함해 4개 매니페스트 버전 일치를 강제하도록 확장.

---

## [0.9.5] - 2026-06-30

### Fixed
- **done-guard: post-commit 훅 handoff 마찰 제거** (`task.mjs`) — `done`의 "커밋되지 않은 변경" 가드가 post-commit 훅이 자동 재생성하는 handoff 2개(`<task>-handoff.md`·`<user>-handoff.md`)를 제외하도록 좁힘. 커밋 직후 훅이 handoff를 더럽혀 `done`이 항상 `--force`를 요구하던 마찰을 해소 — 이제 handoff만 dirty면 통과하고, handoff 외 실제 미커밋 작업이 있을 때만 차단. `parsePorcelainPaths` 헬퍼 추출(상태접두/rename/quotepath 파싱). 훅 amend·재커밋(SHA 변형·무한루프 위험)은 배제하고 가드 측에서 해결. (harness-sim 리포트 2건이 실증한 발견 → playground `done` --force 없이 통과 재확인.)

---

## [0.9.4] - 2026-06-29

### Added
- **harness-sim 커맨드 래퍼** (`commands/harness-sim.md`) — `harness-sim` 스킬의 얇은 슬래시 래퍼. 스킬은 메뉴에 bare name(`harness-sim`)으로 뜨지만, 커맨드는 다른 harness-*와 동일하게 `harness-aijient-team:harness-sim` 프리픽스로 표시된다. 절차 SSOT는 스킬 본문(`skills/harness-sim/SKILL.md`)이며 래퍼는 위임만 한다(복제 없음). `plugin.json` `commands`에 등록.

---

## [0.9.3] - 2026-06-29

### Added
- **harness-sim 시뮬레이션 스킬** (`skills/harness-sim/`) — 영속 playground(`../harness-playground`)의 3개 프로젝트(bare-node/next/rn)에서 *설치된* 하네스 설정을 에이전트가 실제로 굴려 L4(살아있는 세션)를 시뮬레이션하고 날짜 박힌 리포트(`harness-playground/sim-reports/`)를 남긴다. e2e의 휘발성 tmpdir L1·L2·L3 재구현이 아니라 설치된 설정 + 리포트. 격리 브랜치(`harness-sim/<ts>`)·잔재 reclaim·더미 변경(`.sim-scratch`)·사후 무오염 검증(git clean + doctor green). 트리거류(slash/skill/SessionStart nudge)는 시뮬 중 관찰 불가라 `⚠️수동확인`으로 분류(위조 금지). 판정은 기존 `--json` 출력 호출로 요약. bare-node에서 전체 사이클 실검증 — done-guard 3조건(미완 박스·미커밋·artifact 템플릿)과 post-commit 훅이 handoff를 더럽혀 `done`이 항상 미커밋 가드를 발동하는 마찰을 확인.
- **E2E 검증 하네스** (`tests/e2e/`) — 실제 `bin/harness-team.mjs`를 child_process로 spawn해 ephemeral sandbox에 하네스를 적용하고 L1(apply 스모크 + `doctor` green)·L2(task 라이프사이클 + post-commit 훅 handoff 갱신)·L3(AGENTS.md SSOT + CLAUDE/GEMINI `@AGENTS.md` import 일관성)을 bare-node/next/react-native 3스택 매트릭스로 검증. `npm test`에 통합, `test:unit`/`test:e2e` 분리 스크립트 추가. (배포 산출물에는 미포함 — `files`에 `tests` 없음)

---

## [0.9.2] - 2026-06-18

### Added
- **doctor: SessionStart task-gate 점검** (`checkSessionStartHook`) — `.claude/settings.json`에 task-gate hook이 없으면 ⚠️ 경고 + `harness-team apply` 유도(JSON `next_actions` 포함). 소프트 경고라 `fail`/exit code에 가산하지 않음(구버전 프로젝트 CI 비파괴). hook 감지식은 `settingsHasSessionGate`로 추출해 migrate·doctor가 공유. → enforcement 삼각 완성(apply/migrate 추가, doctor 감지).

---

## [0.9.1] - 2026-06-17

### Added
- **migrate: SessionStart task-gate 보강** (`migrateSessionStartHook`) — `migrate`가 `.claude/settings.json`에 SessionStart task-gate hook이 없으면 템플릿(`templates/.claude/settings.json`)을 단일 소스로 읽어 `deepMergeJson`으로 추가. 0.9 이전 프로젝트가 구조 변경 없이 hook만 보강받는 경로(`apply`의 전체 deep-merge 대안). 멱등 — 이미 있으면 `up to date`. (배경: "migrate가 0.8→0.9 갱신하나?" 질문에서 갭 발견.)

---

## [0.9.0] - 2026-06-17

> **세션 시작 task-gate** — "task로 시작" 규율을 강제가 아닌 nudge로 상기. (0.8.0 "선언→강제" 라인의 연장: 활성 task 없이 프롬프트로 작업을 시작하는 우회를 세션 시작 시점에 잡는다.)

### Added
- **SessionStart task-gate:** 세션 시작 시 `harness-team session-context`를 호출하는 `SessionStart` 훅 추가(`templates/.claude/settings.json`). 활성 task가 있으면 plan 확인 breadcrumb을, 없으면 미완 task를 나열해 `AskUserQuestion`(재개 / 새 task / task 없이 진행)을 유도하는 nudge를 context로 주입. block이 아닌 inject — 판단은 Claude. apply의 deep-merge로 기존 harness 프로젝트에도 비파괴 배포.
- **`harness-team session-context` 서브커맨드:** 활성 task 유무에 따라 breadcrumb 또는 nudge를 stdout으로 출력(SessionStart 훅 전용). 재개 후보 = `<name>-plan.md`에 미완 체크박스(`- [ ]`)가 남은 task.

### Changed
- **`planHasOpenBoxes` 공유 헬퍼 추출:** done-guard와 task-gate가 "미완"의 단일 정의(줄 시작 `- [ ]`)를 공유하도록 `task.mjs`에서 추출하고 `readActive`를 export.

### Notes
- 한계(의도됨): nudge는 inject(non-block)라 최종적으로 Claude가 따라야 동작 — hard gate 아님. 첫 작업 프롬프트를 실제로 놓치면 `UserPromptSubmit` per-prompt 게이트(B안)로 승격 예정. doctor의 SessionStart 훅 점검은 후속.

---

## [0.8.0] - 2026-06-15

> 세 축: **P0 — 선언→강제 전환** · **P1 — SSOT 역전(AGENTS.md 오픈 표준)** · **P2 — CLI `--json` 계약**. (배경: 2026-06-10 dogfooding 실증 — 강제되는 scaffold는 100%, 권장되는 process는 채택 ~0%. 0.8.0은 "선언을 강제로 옮긴다".)

### Added
- **P1 — `AGENTS.md` 공유 코어:** 단일 진실의 원천(SSOT)을 `CLAUDE.md`(벤더 master)에서 `AGENTS.md`(Linux Foundation 오픈 표준 · 공유 코어 *실파일*)로 역전. `templates/AGENTS.md.hbs`(코어: principles·stack·roles·protocol) 신설, `CLAUDE.md`/`GEMINI.md`는 `@AGENTS.md`를 import하는 thin 파일로 분리(코어 복제 0). Cursor·OpenCode는 `AGENTS.md`를 네이티브 소비.
- **P0 — `task done` 종결 가드** (`collectDoneIssues`): plan 미완(`- [ ]`)·`artifact.md` 미작성 또는 템플릿 그대로·task 활성화 이후 커밋 0개·미커밋 변경을 감지하면 done을 차단. ("결과를 증명하지 않은 done"을 코드가 거부.)
- **P0 — `doctor` spec-gate:** Ambiguity 자가진단 섹션이 없는 "포인터 껍데기" spec을 감지·경고.
- **P0 — 리뷰 산출물 규약:** task `artifact.md`에 `## Reviews` 섹션 — 기록 없는 리뷰는 "안 한 것"으로 간주. spec 경로 단일화(task 4파일 SSOT·포인터 껍데기 금지)를 protocol에 명문화.
- **P2 — CLI `--json` observation 계약:** drive 4커맨드(`task`/`retro`/`release`/`doctor`)에 opt-in `--json` 통합 엔벨로프(`harness/observation/v1`: `{schema, command, status, summary, next_actions, artifacts, error}`). `doctor`는 per-check `checks:[{label, status, detail}]` 추가. 불변식 `status === 'error' ⟺ error !== null` 전 커맨드 공통. 신규 `src/observation.mjs`(`buildEnvelope`·`emitObservation`). 사람용 출력은 바이트 동일하게 보존(기본). 테스트 71 → 84.
- HTML 문서(`harness-overview`·`harness-workflow-simulation`)를 0.8.0(세 축)으로 갱신.

### Changed
- **결정 기록 (2026-06-11 brainstorming):** **D1** = (C) 단일 소스 → 렌더(`AGENTS.md` 코어 + thin `@import`). **D2** = drive 주체는 Claude·OpenCode, Codex·Gemini는 리뷰어 유지(role 표 명문화). **D3** = 실험 기능(Ambiguity 게이트·페르소나) enforced 승격은 2026-08-말 측정 후 재평가(연기).
- `migrate`에 `migrateToAgentsMd` 경로 추가 — 레거시(`CLAUDE.md` master + alias symlink) → `AGENTS.md` 코어 구조 원스텝 마이그레이션. `CLAUDE.md.bak` 백업, 마커 기반 사용자 텍스트 보존, 멱등.
- `doctor`를 reporter 패턴으로 리팩토링 — 사람용 출력은 바이트 동일하게 유지하며 `checks[]` 누적. `@AGENTS.md` import 마커 검증 + 레거시 alias symlink 감지.
- 플러그인 레포 자기 dogfooding 적용 — `harness-team task` 워크플로우를 실제 운용(강제 갭 상시 노출).

### Fixed
- `harness` write-through 손상 가드 — 레거시 alias symlink 환경에서 `apply`/`init`이 symlink를 따라가 사용자 `CLAUDE.md`를 무경고 덮어쓰던 위험 차단 (리뷰 발견).
- `task done` 종결 가드의 체크박스 탐지 false positive — 산문 속 인라인 `- [ ]` 리터럴을 줄 시작 앵커 regex로 수정 (dogfooding 발견, 회귀 테스트 추가).
- `list`가 `docs/<user>/`가 아닌 디렉토리(`superpowers/` 등)를 task로 오인하던 버그 수정.

### Removed
- alias symlink(`AGENTS.md`/`GEMINI.md`/`.cursorrules` → `CLAUDE.md`) 폐기, orphan이 된 `src/symlink.mjs`(setupSymlinks 제거에 따른 dead code) 제거.

---

## [0.7.3] - 2026-06-02

### Added
- `harness-team migrate`에 **0.6.0 → 0.7.x task 구조 업그레이드** 경로 추가 — 기존 task의 `handoff.md`에 접혀 있던 `## Artifact` 섹션을 별도 `<name>-artifact.md`(4번째 파일)로 분리한다. Artifact 섹션이 없으면 빈 scaffold를 생성. 멱등(이미 artifact.md가 있으면 skip). **spec.md / plan.md는 건드리지 않는다** — Ambiguity·Ontology 섹션을 사후 주입하지 않는다(이미 진입 시점이 지난 task에는 죽은 게이트일 뿐이고, 손으로 쓴 문서를 훼손할 위험이 있음). 신규 task는 생성 시점부터 두 섹션을 포함한다.

---

## [0.7.2] - 2026-06-02

### Changed
- `templates/CLAUDE.md.hbs`: 복잡도 게이트(§5-A) 추가 — 어려운 작업(아키텍처/대규모 리팩토링/보안/동시성, 영향 파일 5개 이상)을 감지하면 멈추고 사용자에게 상위 모델/effort/`/advisor` 사용을 **권유**한다. 모델·effort·advisor 전환은 Claude 권한 밖(사용자/harness 소관)이라 자기실행 지시 대신 "권유"로 설계하고, 기존 레버(플랜 모드·서브에이전트·페르소나)로 라우팅하도록 명시.

---

## [0.7.1] - 2026-06-02

### Fixed
- `harness-team release`가 마켓플레이스 `marketplace.json`을 마켓플레이스 **루트**에 잘못 기록하던 버그 수정 — Claude Code가 실제로 읽는 권위 경로인 `.claude-plugin/marketplace.json`에 동기화하도록 변경 (다른 모든 설치 마켓플레이스와 동일). 0.7.0에서는 루트에 stray 파일이 생기고 `.claude-plugin/marketplace.json`이 stale 상태로 남았음. 회귀 방지 테스트 추가.

---

## [0.7.0] - 2026-06-02

### Added
- spec/plan 템플릿에 4차원 Ambiguity 자가진단 + Ontology 섹션, task 생성 시 `artifact.md` 4번째 파일 scaffold
- 페르소나 3종 슬래시 커맨드: `/harness-interview`(Socratic), `/harness-contrarian`, `/harness-simplifier`
- `/harness-retro` + `harness-team retro` 서브커맨드 — 활성 task의 `artifact.md`에 학습/교정 내용 append (자기개선 루프)
- `/harness-release` + `src/commands/release.mjs` — 3개 매니페스트 동시 bump + 캐시/마켓플레이스/`installed_plugins.json` 동기화 자동화 (휴먼 에러 차단)
- `CHANGELOG.md`(0.4.0~0.6.4 복원) + `MAINTAINING.md`(릴리스 절차 명문화) 도입

### Changed
- `templates/CLAUDE.md.hbs`: Ambiguity 게이트(1-A) 룰 + 페르소나 호출 가이드 추가
- `src/commands/doctor.mjs`: 외부 도구(gh/codex/gemini/opencode/jq) healthcheck + 자체 CLI 실행성 검사 추가 (동시 실행)

---

## [0.6.4] - 2026-05-20

### Fixed
- `harness-symlink` CLI에 `same_tree` 가드 추가 — 실파일과 백업 경로가 동일 트리일 때 `rm -rf` 방지

---

## [0.6.3] - 2026-05-19

### Fixed
- `scripts/`: 백업 및 실파일 보호 — `rm -rf` 제거, 동일 경로 안전 가드 추가

---

## [0.6.2] - 2026-05-19

### Fixed
- `harness-doctor`: `clone/symlink/delete.sh`를 프로젝트 루트에서 점검 (init 직후 doctor 실패 문제 해결)
- `templates/.opencode/opencode.json`: 존재하지 않는 plan/handoff/review skill 참조 제거, fix-bug/new-feature/verify만 노출

### Changed
- README: task 구조 표기를 실제 구현(`docs/<member>/<name>/` 평탄 구조)에 맞춰 정정

---

## [0.6.1] - 2026-05-15

### Fixed
- `harness-init`: `AI_GITIGNORE_ENTRIES`에서 `docs/` 제거 — 팀 공유 문서가 gitignore에 등록되던 버그 수정

---

## [0.6.0] - 2026-05-15

### Added
- `harness-task`: flat path 구조(`docs/<member>/<name>/`) + prefix 파일명 + `handoff` auto 재설계
- `harness-init` / `harness-sync`: username 자동 감지(`git config user.name` → `$USER`) 및 저장
- `harness-init` / `harness-sync`: post-commit hook 자동 설치로 handoff 자동 갱신
- `harness-migrate`: pre-0.6.0 task 구조 → v0.6.0 flat path 마이그레이션 지원
- HTML 문서: harness-overview·workflow-simulation v0.6.0 반영

### Fixed
- `harness-task`: prefix 매칭 버그, regex 이스케이프, plan 체크 분리 수정
- `harness-init`: 미사용 `join` import 제거

### Changed
- `ensureUsername` + `installPostCommitHook`를 공유 모듈로 분리
- 새 task 인터페이스를 `harness-task.md`, skills, `CLAUDE.md.hbs`에 반영

---

## [0.5.1] - 2026-04-28

### Added
- `harness-init` / `harness-apply` / `harness-migrate`: `CLAUDE.md` 마커 외부 커스텀 감지 시 AskUserQuestion으로 이전 여부 확인
- `harness-doctor`: `CLAUDE.md` 미반영 내용 진단 결과 표시

### Changed
- `CLAUDE.md.hbs` 내용 업데이트

---

## [0.5.0] - 2026-04-28

### Added
- `CLAUDE.md.hbs`에 코드 리뷰 기준 내장 — 외부 도구 의존 없이 팀원이 직접 인지 가능

### Changed
- `harness-review` 커맨드 및 review skill 제거 — 인프라 의존성 대비 효용 불명확

---

## [0.4.0] - 2026-04-27

### Added
- `harness-upgrade`: v0.3.x 실제 파일 → v0.4+ symlink 원스텝 전환 커맨드
- `harness-delete`: `--include-real` 플래그로 실제 파일/디렉토리 삭제 지원
- `harness-backup`: `opts.backupDir` override + auto-detect fallback
- `harness-symlink`: `--backup-dir` 플래그 지원

### Fixed
- `harness-clone`: `ctx.flags['backup-dir']` 지원 추가
- `harness-upgrade`: resolved backupDir를 clone에 전달 + clone.sh/delete.sh 삭제 방지
- `harness-delete`: abort 경로에서 savedBackupConfig null 대신 실제 값 반환
- `harness-backup`: parent+name 경로 `resolve()`로 정규화
- 심볼릭 링크 관련 코드 리뷰 이슈 수정 (tilde 확장, loadBackupDir resolve, upgrade ALIAS_ITEMS 감지, symlink-probe 테스트)
