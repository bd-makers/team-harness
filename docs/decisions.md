# Team Decision Log

AI 팀 운영 규범의 근거와 이력. `AGENTS.md`의 역할·프로토콜 규범은 이 로그의 결정을
요약한 것이며, 전문(배경·근거·재평가 조건)은 이 파일이 정본이다.
새 결정은 번호를 이어 아래에 append 한다 — 규범이 바뀌면 `AGENTS.md`의 요약도 함께 갱신한다.

> 이 파일은 **플러그인 저장소의 결정 로그**다. 소비자에게 배포되는 `templates/docs/decisions.md`에는
> 팀 운영 결정(D2·D4·D5·D6)만 같은 문장으로 들어 있고, D7 이후는 플러그인 결정이라 이 저장소에만 둔다(D11).

## D2 (2026-06-11) — drive/리뷰어 역할 분리

drive 주체 = Claude·OpenCode, 리뷰어 = Codex·Gemini.
독립 리뷰어의 가치는 작성자와의 분리에서 나오므로 리뷰 루프 정착을 우선한다.
(Codex 하네스 확장 시 D2 재평가 — 그때 driver 승격 검토.)
(2026-12-27 정정: 공식 기본 리뷰어는 claude/opus(별도 프로세스)다. Codex는 팀원이 고르는 선택지다.)

## D4 (2026-07-28) — 같은 워킹트리 안에서 쓰기는 단일 스레드

설정·상태 하네스로 재표방하며 쓰기는 단일 스레드로 못 박는다 — Claude·OpenCode는
**동시에 병렬로 쓰지 않는다.** OpenCode는 순차적으로 전환해 쓰는 별도 세션이며, D2의 "drive 주체"
지위는 유지하되 그 실행이 병렬 작성으로 해석되지 않도록 정정한다. 근거: 병렬로 "쓰는" 에이전트를
상충·신뢰성 위험으로 보고 단일 스레드 실행 + 얇고 직접 소유한 제어흐름을 권장하는 최근 1차 소스
(Anthropic, OpenAI, Cognition, 12-Factor Agents #8).

## D5 (2026-08-20) — 격리 병렬(브랜치·worktree)은 허용·권장

D4의 단일 스레드 쓰기 규칙이 금지하는 범위는 **같은 워킹트리·브랜치 안에서의 동시 쓰기**다.
격리된 브랜치 또는 git worktree에서 각자 작업하고 **PR/MR로 병합하는 것은 허용되며 권장되는
병렬 경로**다. D4를 뒤집는 것이 아니라 범위를 정정하는 것이며, "OpenCode는 순차적으로 전환해
쓰는 별도 세션"이라는 D4 규정은 **같은 워킹트리를 공유할 때의 기준**으로 그대로 유지된다.
이때도 유지되는 제약: task SSOT 4파일은 각 task 디렉터리에 격리되고, `docs/task_summary.md`와
`docs/<user>/<user>-task.md`는 **생성물**이라 기본 브랜치에서 `harness-team summary --write`로만
갱신한다(`AGENTS.md` "작업 프로토콜" 참조). 근거: 격리 작업공간 + 리뷰 게이트를 통한 병합은
병렬 쓰기의 상충 위험을 제거하면서 병렬성을 얻는 표준 방식이다.
(2026-11-19 정정: 원장 갱신은 종결 절차에서 빠졌다. 종결이 기본 브랜치의 plan에서 파생되므로 머지마다 원장이 낡고,
그 사실은 오류가 아니다 — 기본 브랜치에서 필요할 때(예: 릴리스) 묶어서 `summary --write`로 갱신한다. 그래서 `summary --check`를
CI 게이트로 두지 않는다 — task `done-derive`.)
(2026-11-20 정정: 원장 파일만 바꾼 브랜치는 `pr-check`가 통과시킨다 — 기본 브랜치가 보호된 저장소는 그 묶음 갱신을 PR로 올린다.
원장과 다른 파일(위키 컴파일 결과 포함)이 섞이면 종전대로 그 변경의 task 문서를 요구한다 — task `ledger-only-pr-check`.)

## D6 (2026-08-26) — 적대적 검증: 작업 단위 read-only 검증자

작업(worker) 에이전트의 산출물에는 **별도 컨텍스트의 read-only 검증자**를 붙여 루브릭에 따라
반박·채점하게 할 수 있다. 이는 새로운 병렬 모델이 아니라 **D2(작성자·리뷰어 분리)의 작업 단위
적용**이다 — 검증자는 읽기만 하므로 D4(단일 스레드 쓰기)를 위반하지 않고, 발견의 반영은
작성 세션(driver)이 재현·판별한 뒤 단일 스레드로 수행한다. 실행 경로는 harness-review 명령의
엔진 runner 표와 리뷰 마커 계약을 재사용하며, 검증 프레이밍은 `kind=<engine>-<프레이밍>`
접미사(`-adversarial`·`-testcritic`·`-shipcheck`)로 구분한다. 공유 규칙:

- **finding 스키마** — 각 발견은 `id · 항목 · 심각도(BLOCKER/MAJOR/MINOR) · 판정(pass/fail/na) ·
  근거`를 갖는다. BLOCKER fail이 하나라도 남아 있으면 해당 게이트(완료 선언·준비 완료 선언)를
  통과하지 못한다.
- **정직성 규칙** — 산문은 신호가 아니다: pass 판정은 파일·git·실행 출력 증거에만 근거하고,
  증거 없는 항목은 pass가 아니라 na다. (sim 루브릭의 "프로즈 신뢰 금지" 결정을 상속.)
- **자동 수정 루프 금지** — 검증자의 발견은 주장이지 사실이 아니다. 검증자에게 쓰기 권한이나
  자동 반영 권한을 주면 read-only 리뷰 원칙과 D4가 동시에 무너진다.

근거: 결정론적 가드(`harness-team done` 등)는 "기록했는가"만 강제할 수 있고 내용의 품질은
판정하지 못한다(가드 스스로 "이 체크가 막는 것은 망각이다"라고 명시). 품질 판정을 작업자
자신의 자가 채점에 두면 낙관적 체크가 게이트를 무력화하므로, 판정 주체를 분리하되 실행
메커니즘은 기존 리뷰 경로를 재사용해 표면 증가를 최소화한다.

## D7 (2026-09-03) — OpenCode·Gemini 멤버 제외, 플러그인 소스 저장소는 자기 하네스를 dogfood하지 않음

OpenCode와 Gemini를 하네스 멤버에서 **우선 제외**한다. 스캐폴드 파일(`GEMINI.md`, `.opencode/opencode.json`),
역할표 행, `doctor`의 외부 도구·파일 검사, `.gitignore` 항목, 백업 스크립트 ITEMS, 리뷰 엔진 목록과
probe 폴백 체인(codex → claude)에서 모두 뺀다. D2의 리뷰어 집합은 Codex(+ 같은 모델의 `claude` 엔진,
plan 모드)가 되고, D4의 "Claude·OpenCode 병렬 쓰기 금지" 조항은 멤버 일반("어떤 세션·에이전트도")으로
읽는다. 근거: 2026-09-03 점검에서 두 표면이 규범과 어긋난 채 방치돼 있었다 — `opencode.json`이
`.claude/rules/*.md`를 경로 스코프 없이 매 세션 로드하게 하면서 README는 OpenCode가 `.claude/`를 보지
않는다고 적었고, `GEMINI.md`는 read-only 리뷰어에게 artifact 기록(쓰기)을 지시했다. 사용 흔적이 없는
표면은 고치는 것보다 빼는 것이 단순하다(핵심 원칙 "단순함 우선"). 코드는 git 이력에 남고 재도입은
별도 결정으로 한다. 같은 릴리스에서 `apply` 명령을 삭제했다 — `runInit`의 별칭이었고, `init`이
마커 병합으로 멱등이라 재실행 동사를 둘 이유가 없었다.

같은 날 **플러그인 소스 저장소(bd-makers/team-harness)는 자기 하네스를 dogfood하지 않는다**는 관행을
결정으로 기록한다: 이 저장소에는 `.claude/hooks`·`.claude/rules`·`.cursor`가 없고
`.claude/settings.json`에 SessionStart 훅이 없다. `doctor`는 plugin-dev 모드로 이를 n/a 처리한다.
AGENTS.md의 task-gate·rules 서술은 **소비자 프로젝트**에 대한 규범이다. 근거: 소비자 훅은 PATH의
전역 `harness-team`을 호출하는데 소스 저장소는 `node bin/harness-team.mjs`로 개발 중 버전을 돌려야
하고, 두 경로가 갈리면 훅이 낡은 전역 CLI를 타는 사고가 난다(`doctor`의 CLI drift 검사가 그 사고의
산물이다). 소스 저장소가 자기 훅을 쓰려면 이 두 경로를 먼저 통일해야 하며, 그 결정은 열어 둔다.

## D8 (2026-09-07) — 템플릿 갱신 정책: provenance 기반 refresh, 전면 덮어쓰기 금지

`templates/` 아래 정적 표면(`.claude/hooks`·`.claude/rules`·`.claude/skills`·`docs/` seed)은
`copyStaticAssets`가 `skipExisting: true`로 복사하므로, **템플릿을 수정해도 기존 설치에는 도달하지
않는다.** `copyTree`의 판정이 파일 단위라 *신규* 파일은 도달하지만 *수정된* 파일은 영영 도달하지
않는다 — 이 비대칭이 문제의 본체다(샌드박스 소비자 프로젝트에서 실측).

**결정**: 기존 설치에 대한 갱신 경로는 **`migrate`의 provenance 기반 refresh 하나로 통일한다.**
설치본의 바이트가 하네스가 실제로 배포한 적 있는 버전(sha256 테이블)과 일치할 때만 최신 템플릿으로
갱신하고, 그 외에는 "커스터마이즈"로 보아 절대 덮지 않고 경고만 남긴다. `init`은 갱신 동사가 아니다.

이 정책은 새로 만든 것이 아니라 `refreshClaudeHooks`(2026-08, PR #29 배달 경로)가 이미 쓰던 것이다.
이번 결정은 **적용 범위를 훅 6개에서 스킬 3 + 규칙 4까지 넓히고**(16개 정적 파일 중 6 → 13),
`doctor`에 stale 경고를 추가해 그 경로를 발견 가능하게 만든 것이다. 발견성이 없으면 정책이 있어도
아무도 부르지 않는다 — 이 드리프트가 오래 눈에 띄지 않은 이유가 그것이다.

**비목표**: `docs/` seed(`README.md`·`decisions.md`·`.gitkeep`)는 refresh 대상이 **아니다**.
설치 이후 팀이 저작하는 산출물이고(이 파일 자체가 그 예다), `copyStaticAssets`의
`skip existing to preserve team work` 주석이 그 보존을 의도된 설계로 명시한다.

**기각한 대안**
- **`skipExisting: false`로 전환** — 사용자가 편집한 훅·규칙을 말없이 덮는다.
- **마커 병합으로 승격**(`AGENTS.md` 방식) — `SKILL.md`는 에이전트가 읽는 산문이라 마커가
  에이전트 가시 텍스트를 오염시킨다. 실비용이 있다.
- **설치 시점 매니페스트**(`.harness/installed.json`) — 확장성은 낫지만 **이미 드리프트한 기존
  설치에는 baseline이 없어 아무 도움이 안 된다.** sha 테이블이 소급 동작하는 것이 정확히 그 이유다.

**대가**: sha 테이블은 손으로 유지한다. 픽스처(`tests/fixtures/stock-templates`)와 개수를 대조하는
드리프트 가드 테스트가 안전망이고, 표면이 13개라 감당 가능한 규모다. 표면이 크게 늘면 재검토한다.

**열어 둔 예외**: 훅 refresh의 `legacyStock` 휴리스틱(`pre-commit-check.sh`에 `pnpm tsc --noEmit`이
있고 `detect_pm`이 없으면 stock으로 간주)은 sha 테이블 이전부터 있던 net이라, 그 옛 훅에 사용자가
줄을 덧붙인 경우에도 stock으로 판정해 덮어쓴다 — "커스터마이즈는 덮지 않는다"는 위 계약의 유일한
구멍이다(2026-09-08 codex 리뷰 MAJOR). 좁히면 아주 오래된 바이트 드리프트본을 잡던 net이 사라지므로
의도적으로 남겼다. `doctor`가 이제 모든 소비자를 `migrate`로 유도하니 이 경로는 전보다 자주 실행된다 —
훅 표면을 손볼 때 함께 재평가할 것.

## D9 (2026-09-12) — Codex 강제력은 SessionStart 하나로 고정한다 (control 계층 배선 기각)

`templates/.codex/hooks.json`은 SessionStart 1종이고 Claude는 5개 이벤트 + 스크립트 6종이다.
"Codex에도 control 계층(`PreToolUse` 차단·관측)을 배선할 것인가"를 2026-09-12에 결정했다.

**전제는 다 확인됐다 — 기술적 제약이 아니다.** codex-cli 0.153.4 실측:
이벤트 12종(`PreToolUse`·`PostToolUse`·`PermissionRequest`·`SessionStart`·`Stop` 등)을 지원하고,
`Command blocked by PreToolUse hook:`과 `PreToolUseDecisionWire`(approve/block/allow/deny/ask)가
바이너리에 있으며, wire protocol(`hookSpecificOutput`·`permissionDecision`·`decision`/`reason`)이
Claude와 **같다** — 훅 스크립트를 거의 그대로 재사용할 수 있다. 실험에서 6개 이벤트가 전부 발화했다
(`docs/chad/codex-project-hooks-probe/`).

**결정**: 배선하지 않는다. Codex의 강제력은 **SessionStart(컨텍스트 주입) 하나**로 유지한다.

**왜** — 기술이 아니라 **D2 때문이다.** D2는 Codex를 **리뷰어(read-only)** 로 규정했고, 그 가치는
작성자와 리뷰어의 분리에서 나온다. 리뷰어 세션에 쓰기 차단 훅(`protect-files`·`block-dangerous-git`)을
다는 것은 "리뷰어가 쓰지 않는다"는 전제를 **훅으로 다시 강제**하는 일이다 — 이미 `--sandbox read-only`로
보장되는 것을 두 번째 계층으로 얹는 셈이고, 지키는 대상이 없다. 관측(`observe-tools`) 역시 리뷰어의
도구 호출을 세는 것이라 하네스의 관측 목적(작성 세션의 루프 감지)과 맞지 않는다.

**비목표**: 이 결정은 Codex 훅의 **품질**을 낮추지 않는다. 0.38.3에서 SessionStart는 주입 형식
(`hookSpecificOutput.additionalContext`)을 고쳤고 신뢰 부재를 `doctor`가 경고한다 — 있는 것 하나를
제대로 돌리는 것과 새 계층을 얹는 것은 다른 문제다.

**기각한 대안**
- **PreToolUse만 선별 배선** — "차단은 안 하고 관측만"도 같은 문제를 남긴다. 리뷰어의 도구 호출을
  작성 세션의 신호와 같은 로그에 섞으면 트립와이어 판정이 오염된다.
- **결정 보류** — 보류 상태가 오래가면 "설치는 했는데 왜 안 도나"를 다시 묻게 된다. 0.38.3에서
  현재 상태를 정직하게 문서화했으므로 지금 닫는 편이 낫다.

**뒤집는 조건**: Codex를 리뷰어가 아니라 **작성 세션**으로 쓰기 시작하면 이 결정은 무효다.
그때는 D2를 먼저 고쳐야 하고, 배선 비용은 위 전제대로 크지 않다.

**AGENTS.md 규범 목록에 넣지 않은 이유**: 이 결정은 에이전트가 매 세션 지켜야 할 규칙이 아니라
**닫힌 결정**이다(무엇을 더 만들지 않는다). eager 계층 예산(24 KiB, 현재 소계 17.5 KiB 상한)에
여유가 27 B뿐이기도 하다 — MAINTAINING의 "절차 본문은 lazy 정본으로" 원칙 그대로 D-log에만 둔다.

## D10 (2026-09-25) — CLAUDE.md 유지: AGENTS.md 네이티브 지원(2.1.277, fallback 기본)에도 불구하고

Claude Code 2.1.277부터 AGENTS.md를 네이티브로 읽는다. "그렇다면 `CLAUDE.md`(`@AGENTS.md` import)를
없애고 AGENTS.md 하나로 갈 것인가"를 2026-09-25에 결정했다.

**확인된 사실** — 2.1.281 바이너리에서 직접 확인:
- 기본 동작은 **fallback**이다 — 프로젝트에 CLAUDE.md가 **없을 때만** AGENTS.md를 대신 읽는다.
- 내장 plugin `agents-md`의 `instructionFiles` 옵션(사용자 `/config`): `claude-md` |
  `claude-md-or-agents-md`(기본) | `claude-md-and-agents-md`(CLAUDE.md가 이미 import한 파일은 중복
  로드하지 않음) | `managed-only`.
- 기능 전체가 원격 플래그 `tengu_agents_md_mod`(기본 true)에 묶여 있다.

**미검증**(에이전트 조사만, 바이너리·실측 확인 없음): AGENTS.md 안의 `@import` 지원, 상위 디렉터리
walk, `/memory` 미표시, 2.1.280에서 Bedrock/Vertex/Foundry로 확장.

**결정**: CLAUDE.md(`@AGENTS.md` import) 구조를 **유지한다.**

**왜** — 제거해서 얻는 것이 거의 없고 잃는 것은 조용히 잃는다.
- CLAUDE.md를 없애면 팀 계약의 로드 여부가 **버전(<2.1.277)·사용자 `/config`(`claude-md`·`managed-only`)·
  원격 플래그**에 따라 갈리고, 빠질 때 아무 경고도 없다. 지금 구조는 세 조건 모두에서 같은 결과를 낸다.
- Claude 전용 절(현재 CLAUDE.md 약 5.8 KB)은 어차피 어딘가로 옮겨야 한다. AGENTS.md로 옮기면
  Codex·Cursor에 Claude 전용 레버(플랜 모드·서브에이전트·advisor)가 노출되고, `.claude/rules`로
  옮기면 cursor 미러와 `doctor`의 유래 마커 검사와 충돌한다.
- 영향 범위가 작지 않다 — CLAUDE.md를 전제하는 코드 경로가 약 13곳(`src/harness.mjs:16`,
  `src/commands/doctor.mjs:685`, migrate·backup·clone·symlink·delete·upgrade·init, 셸 템플릿 3종)이고
  테스트 참조가 약 100건(픽스처 제외 97행)이다.

**기각한 대안**
- **CLAUDE.md 제거 + AGENTS.md 단독** — 위 세 조건 중 하나라도 어긋나면 계약이 조용히 빠진다.
- **`claude-md-and-agents-md` 모드를 팀 설정으로 요구** — 사용자 `/config` 값이라 하네스가 강제하거나
  검사할 수단이 없고, 강제해도 CLAUDE.md가 import한 파일은 중복 로드되지 않으니 얻는 것이 없다.

**재검토 조건**: ① 원격 플래그 없이 GA ② 팀 최소 버전 ≥ 2.1.277을 강제할 수 있음 ③ `/memory`에 표시됨.
셋이 갖춰지면 opt-in `init --agents-md-only`부터 시도한다 — Claude 전용 절은
`.claude/rules/harness-workflow.md`로 옮기되 cursor 미러·유래 마커 검사에서 예외로 두고, CLAUDE.md는
user 영역이 비었을 때만 제거한다.

**AGENTS.md 규범 목록에 넣지 않은 이유**: D9와 같다 — 에이전트가 매 세션 지킬 규칙이 아니라 현 구조를
유지하는 **닫힌 결정**이다. `doctor`의 eager 계층 주석이 이 결정을 가리킨다.

## D11 (2026-10-05) — 범위 헌장: 강제는 PR의 task 문서뿐, 사이클은 제공한다

README의 자기 정의는 "멀티에이전트 설정·상태 하네스"였지만, 2026-10-05 재검토에서 구성과 범위가 그 정의를 벗어나 있음을
측정했다 — 하네스가 자기 자신을 migrate·진단·릴리스·문서화하는 코드가 약 25%, fix 커밋이 `task`·`doctor`·`migrate`
세 모듈에 집중, 품질 도구 실행까지 넓히는 변경(#119, 닫음). 메인테이너와의 대화로 정체성과 범위를 다시 정했다.
측정·대화·단계별 결정의 전문은 `docs/harness-cycle.md`가 정본이다.

**정체성**: 한 프로젝트의 팀원들에게 같은 개발 사이클(S0 셋업 → S8 지식화, 검토 지점 R1–R3)을 **제공**하는 하네스.
사람은 루프 안에 선다 — spec과 plan은 개발자가 직접 만들고, 구현 방식은 개발자마다 자유다.

**결정 — 강제하는 것(하나뿐)**: PR에 그 task의 문서를 담는다 — spec·plan·artifact. 확인은 결정론적 검사
하나(`harness-team pr-check`)로 모으고 ship·git pre-push 훅·(원하는 팀의) CI가 같은 검사를 부른다.
다이어그램은 **권장**이다 — 로직·구조 변화가 있으면 PR에 담는다. 검사는 없을 때 막지 않고 안내만 한다
(2026-10-06 정정: 처음엔 필수 + 생략 기록이었으나, plan 단계에서 옵트인하지 않은 task는 생략 기록 경로가 막혀 있었고
메인테이너가 권장으로 정했다 — task `pr-check`). task 시작은 강제하지 않고(SessionStart nudge 유지),
종결 순서는 PR → 머지 → 기본 브랜치에서 `done`을 유지한다.
(2026-11-02 정정: `done` 가드의 `tests` 증거가 spec 미선언 시 `required`여서 명문화되지 않은 두 번째 강제였다.
기본값을 `optional`로 내렸다 — 테스트 가드가 필요한 팀은 spec `## Done evidence`에 `"tests": "required"`를 선언한다.
엄격도를 하네스 기본값으로 올리면 팀원의 자유도가 떨어지므로, 조이는 것은 팀의 선언으로 한다 — task `done-tests-optional`.)
(2026-11-06 정정: 필수 문서에서 handoff를 뺐다. 처음엔 spec·plan·handoff·artifact 넷이었다. post-commit 훅이 추적되는 task handoff에
`git log` 사본을 쓰고 `pr-check`가 그 커밋을 요구해, 규칙 커밋 `685b744` 뒤 병합된 브랜치 70개에 handoff 전용 커밋이 78개 생겼다.
문서 규칙으로는 재발했다. 이제 훅은 추적 파일을 쓰지 않고, task handoff는 직접 쓰는 선택 메모다(task 177개 중 직접 쓴 내용이 있는 것은 10개).
완료 표지는 `meta.json`이고 옛 마커는 읽기만 한다. 기각: "직접 쓴 handoff를 계속 요구" — 커밋을 강제하는 힘이 그대로 남는다.
"파일 자체를 폐지" — task 문서 구조 전체를 바꾸는 별도 결정이고 쓰는 사람이 있다. 린트 — 푸시한 sweep과 위반을 가르려면 원격 sha가 필요해 CI와 pre-push 판정이 갈린다 — task `handoff-no-sweep`.)
(2026-11-19 정정: 종결 순서를 "PR → 머지 → 기본 브랜치에서 `done`"에서 **"ship(브랜치에서 마지막 단계 체크 → `done`) → 머지 = 종결"**로 바꿨다.
옛 순서에서는 머지 뒤 종결 커밋(plan·meta·원장)이 따로 필요했고, 기본 브랜치가 보호된 저장소에서는 그 커밋도 MR을 거쳐 task마다 MR이 둘이 됐다.
아래 기각 대안의 사유("손볼 장치가 많다")는 원칙이 아니라 구현 비용이었다. 이제 종결은 기록이 아니라 계산값이다 — 기본 브랜치에서 plan이 전부
체크됐으면(또는 유효한 `--force` 우회 기록·옛 meta `status: done`) 종결이고, 판정은 `src/task-closure.mjs` 한 곳이다. `done`은 추적 파일을 쓰지 않는
검증 명령이 됐다. 체크박스만 켜고 가드를 건너뛰는 길은 pre-push `pr-check`가 plan이 전부 체크된 task에 `done` 가드를 같이 돌려 막는다 —
강제가 늘어난 것이 아니라 기존 가드를 머지 앞으로 옮긴 것이다(CI·다른 rev는 종전대로 문서만 보고, `--no-verify`는 허용된 한계).
머지 뒤 문제는 `reopen`으로 다시 열어 새 MR로 고친다. 원장은 D5 정정대로 묶어서 갱신한다. 기각: 종결 상태를 git notes·태그·MR 라벨에 저장 —
UI에 안 보이고 notes·태그는 기본 fetch에서 빠지며, MR 라벨은 저장소 밖 시스템이라 이 헌장의 범위 밖이다 — task `done-derive`.)
(2026-11-20 정정: pre-push `pr-check`가 기본 브랜치 이름으로의 push를 원격과 상관없이 건너뛰어, fork의 `main`에 push하고 거기서 PR을 여는 흐름에서는
문서 검사와 done 가드가 돌지 않았다. 건너뛰기의 대상을 **base 원격(origin)의 기본 브랜치**로 좁혔다 — 훅이 git이 준 push 원격을 `HARNESS_PUSH_REMOTE`로 넘기고,
그것이 origin이 아닌 설정된 원격으로 풀릴 때만 검사한다. 판정 근거가 없으면(옛 훅 블록·안 풀리는 URL·origin 없음) 종전대로 건너뛴다. 플래그가 아니라 환경변수인 이유:
구버전 CLI는 모르는 플래그를 exit 1로 거부해 모든 push를 막는다. 기각: 원격별 기본 브랜치 판정 — fork의 기본 브랜치도 `main`이라 구분이 안 되고 네트워크가 필요하다.
건너뛰기 제거·안내만 — 제거하면 정본 기본 브랜치로의 직접 push에 강제가 넓어지고(이 헌장 위반), 안내만이면 가드 우회가 남는다. origin이 fork인 레이아웃은
base 판정부터 바꿔야 해 범위 밖이다 — 그 레이아웃에서 `git push upstream main` 직접 push는 이제 검사되는 알려진 한계로 둔다(우회 `--no-verify`) — task `pr-check-fork-main`.)
(2026-11-20 정정: 강제 대상인 "PR에 담을 task 문서"에서 **생성물 원장만 바꾼 diff**(`docs/task_summary.md`, `docs/<user>/<user>-task.md`)를 뺐다.
done-derive 뒤 원장은 기본 브랜치에서 묶어 갱신하는데(D5 정정), 그 커밋에는 task 문서가 없어 pre-push가 막았다 — 보호 브랜치 저장소는 `--no-verify` 외에
길이 없었다. 예전에는 종결 커밋이 task meta를 함께 바꿔 우연히 통과했다. 판정은 `collectPrCheck` 한 곳이라 ship·pre-push·CI가 같다. 원장과 다른 파일이
섞이면 종전대로다. 기각: pre-push에서만 예외 — CI·ship과 판정이 갈린다 — task `ledger-only-pr-check`.)

**결정 — 제공하는 것**: 사이클 게이트(R1 원천 문서 검토 · R2 시나리오 ↔ 증거 대조 · R3 코드 리뷰, 커밋 프리셋),
선택형 기본 루프(오케스트레이터는 S3부터, Claude·Codex 기본 기능만), 가로축(인계·팀 가시성·안전 가드·루프 건강·갱신 경로).
쓰든 말든 개발자 자유다.

**결정 — 소유하지 않는 것**
- **코드 안의 언어·도구별 로직** — 언어 지식은 프리셋 데이터로만 둔다. 훅·CLI에 언어 분기를 넣지 않는다.
  *(2026-12-14 정정 있음 — 이 D11 끝의 정정 절)*
- **구현 방식 강제**, **사이클 밖 편의 기능**(파일 배치 등), **서비스형 런타임 오케스트레이터**, OS·네트워크 격리.
- **개인 도구·서드파티 오케스트레이터 의존** — 메인테이너 개인 도구의 규칙·가이드·설정을 두지 않는다. 선택 동반 플러그인은
  핀·라이선스·없을 때의 동작을 명시한 경우만 허용한다(현재 `diagram-design`).

**2차 장치 규칙**: 하네스의 다른 장치를 고치거나, 지키거나, 옮기거나, 보여 주기 위한 새 장치를 추가하기 전에 원래 장치를
빼거나 줄이는 안을 먼저 검토하고 기각 사유를 spec에 남긴다(D7 "고치는 것보다 빼는 것이 단순하다"의 일반화).

**신규 기능 판정 질문**(spec의 Ambiguity 게이트보다 먼저): ① 사이클의 어느 단계(또는 가로축)를 위한 것인가 — 답이 없으면 비범위.
② 언어·도구별 지식이 필요한가 — 그렇다면 프리셋으로. ③ 다른 하네스 장치의 결함·부작용 때문인가 — 그렇다면 2차 장치 규칙.

**의도적으로 유지 (재론하지 말 것)**
- 작은 수정도 full task다. 문서 대 코드 비율이 높은 것은 결함이 아니라 선택이다. task 폴더는 작업대이고, 머지 후 위키로 컴파일한다.
- `migrate`는 당겨 쓴다(pull) — 사용자가 필요할 때 해당 프로젝트에서 실행한다. 지원 창을 정책으로 두지 않고, 일회성 변환 단계가
  유지비를 낼 때 지운다(그보다 오래된 설치본은 재 init).

**결정 로그 분리 (이 결정과 함께)**: 소비자에게 배포하는 `templates/docs/decisions.md`에는 팀 운영 결정(D2·D4·D5·D6)만 둔다.
D7 이후는 플러그인 결정이라 이 저장소에만 둔다. `doctor`의 확인 헤딩도 D2·D4·D5·D6으로 줄인다 — 확인 대상이 줄어드는 방향이라
소비자에게 새 경고는 생기지 않고, 이미 설치된 D7–D10 사본은 seed라 그대로 남는다(D8).

**기각한 대안**
- **헌장 없이 사례별 판단** — 매 PR이 국소적으로는 타당했고, 그 합계가 위 측정이다.
- **정량 예산(LOC 상한 등)** — 지표가 목표가 된다. 측정은 재평가 신호로만 쓴다.
- **처음부터 다시 작성** — 남길 것이 약 80%라 옮기는 비용이 크고, 마커 병합·Codex 주입 형식·D10 같은 비싸게 얻은 지식을 다시 겪는다.
- ~~**`done` → PR로 순서 변경** — 머지 후 종결 절차·`remote-task.mjs`·done-on-main 안내 등 손볼 장치가 많다.~~
  (2026-11-19 채택으로 뒤집힘 — 위 정정 문단. 기각 사유가 구현 비용이었고, 보호 브랜치 저장소의 MR 증가가 그 비용보다 컸다.)
- **task 시작 강제**(쓰기 차단·pre-commit) — 경계가 애매하다. PR 시점의 문서 확인으로 충분하다.

**재평가 신호**: minor 릴리스마다 자기 관리 비중과 fix 집중 모듈을 다시 잰다. 나빠지면 이 헌장이 지켜지지 않고 있다는 뜻이다.

**AGENTS.md 규범 목록에 넣지 않은 이유**: 에이전트가 매 세션 지킬 규칙이 아니라 메인테이너가 기능을 받을지 정하는 기준이다.
eager 계층 예산 여유도 거의 없다(D9). 진입점은 이 로그와 `docs/harness-cycle.md`다.

**정정 — 도구 출력 해석 (2026-12-14, PR #210 리뷰)**

"소유하지 않는 것"의 **코드 안의 언어·도구별 로직** 항목에 대한 정정이다. 커밋 게이트가 exit code만 보지 않고 도구 출력을 해석하게 됐다
(`gates.json` `commandOptions.baseline`). **원래 있던 실패와 이 변경의 실패를 가르기 위한 출력 해석은 허용하고, 해석 규칙(어느 줄이 진단인가,
무엇을 지우고 비교하는가)은 프리셋 데이터로만 둔다** — 코드는 그 정규식의 뜻을 모른다. 저장소 루트 절대경로를 `<root>`로 바꾸는 것은 코드에 둔다.
저장소가 어디 있는지는 언어 지식이 아니고, 체크아웃 경로가 다른 팀원·worktree(D5)에서도 같은 진단을 같은 줄로 만든다 — task `gate-commit-baseline`, PR #210 리뷰.

## D12 (2026-11-03) — 환경 하위 시스템: 서술은 제공하고, 갖춤은 요구하지 않는다

> **2026-11-03 정정**: "서술을 제공"은 "빈칸 보고 + 상태 계산"으로 바뀌었다 — 이 D12 끝의 **정정 — 역할 재정의**가 정본이다.

**배경**: 하네스 5개 하위 시스템 모델(지시·도구·환경·상태·피드백 — walkinglabs `learn-harness-engineering` 에서
환경은 "런타임: 의존성 / 서비스 / 버전"이며 원칙은 "환경 상태가 자기 서술적이도록" 하는 것이다. 0.51.2를 이 기준으로
감사했다 — 환경을 다루는 장치는 lockfile로 패키지 매니저를 고르는 감지(`src/detect-stack.mjs`), testcontainers용
`docker info` 안내(`stack`·`/harness-inttest`), `.env` 비밀 보호 훅·deny 셋뿐이다. 런타임 버전 파일·`engines`·
devcontainer·Dockerfile은 어디서도 읽지 않고, 관리 절은 `Runtime: Node.js`처럼 이름만 적으며 install은 lockfile을
무시하는 `npm install`로 렌더된다. Python은 `pyproject.toml`만 보면 pm이 `pip`으로 고정돼 uv·poetry 저장소에
틀린 명령이 적힌다. 실사용 막힘도 있다 — 2026-10-11 `heliosent-profile`의 AO 워크트리에 `node_modules`가 없어
커밋 게이트 tsc가 실패했고, 사람이 `bun install --frozen-lockfile`을 찾아 풀었다(`docs/harness-cycle.md` C1).
lockfile은 있었다 — 빠진 것은 선언이 아니라 **에이전트가 읽는 곳의 올바른 부트스트랩 명령**이었다.

**D11 판정 질문**: ① 사이클 위치 — S0 셋업, 그리고 가로축 "인계"(D5 worktree가 만드는 빈 환경). 비범위가 아니다.
② 언어·도구 지식이 필요하다 — 버전 파일명·lockfile명·frozen install 명령은 **프리셋 데이터**(`templates/presets/*.json`,
이미 있는 `pm` 표 옆)로 둔다. 훅·CLI에 언어 분기를 늘리지 않는다. ③ 다른 장치의 결함 때문인가 — 일부 그렇다
(`pip` 고정, 관리 절의 비-frozen install). 2차 장치 규칙에 따라 새 명령을 만들지 않고 기존 장치(`stack`·관리 절·doctor)를 넓힌다.

**결정 — 제공하는 것 (쓰든 말든 자유, D11)** — *2026-11-03 정정으로 대체, 처리는 끝의 정정 절*
1. **관리 절 `## 환경`**: init이 감지한 사실만 렌더한다 — 런타임과 버전 출처(`.nvmrc`·`.node-version`·`.tool-versions`·
   `mise.toml`·`engines`·`.python-version`·`requires-python`), lockfile, **frozen install**(`npm ci`·
   `pnpm install --frozen-lockfile`·`uv sync --locked` 등), 부트스트랩 명령(저장소에 `setup`/`bootstrap` 스크립트가 있으면 그것),
   환경 변수 계약 파일, 서비스 정의 파일(compose·devcontainer). 감지되지 않은 항목은 `(configure)` — 추측해 적지 않는다.
   강의의 지시 하위 시스템 항목("기술 스택과 버전", "첫 실행 명령어")도 이 절이 채운다.
2. **`stack` envelope 확장**: 위 축을 read-only로 관측해 돌려준다. S0과 새 워크트리 시작 시 에이전트가 읽고 부트스트랩한다.
3. **doctor soft warning**: 선언이 없을 때만 알린다 — 런타임 버전 선언 없음, 의존성이 있는데 lockfile이 없거나 미추적.
   fail에 넣지 않는다. 의존성 0개 저장소(이 저장소 포함)에는 lockfile 경고를 내지 않는다.
4. **실패 귀인 칸**: failure capsule(`### F-*`)에 원인 범주 한 줄(의도·컨텍스트·환경·검증·상태)을 권장한다.
   "재현 불가능한 환경"을 코드 결함과 구분해 기록하게 하는 것이 목적이다. `context check` 필수 항목으로 만들지 않는다.
   (2026-11-04 정정: Task Context Card를 폐지해 failure capsule의 자리가 artifact `## Failures`의 `### F-NNN`으로 옮겨졌다.
   해소돼도 지우지 않는다 — 카드에서는 해소 시 지워서 귀인 기록이 남지 않았다. 근거는 task `tcc-removal` spec.)

**결정 — 요구하지 않는 것**: 버전 파일·lockfile·devcontainer·Docker의 존재. 커밋 게이트·`pr-check`·`done`은 환경을 보지 않는다
(D11의 강제 범위는 PR의 task 문서 하나로 유지).

**결정 — 소유하지 않는 것**
- **환경 파일 생성** — init이 `.nvmrc` 등을 쓰지 않는다. 버전을 잘못 추측한 선언은 선언이 없는 것보다 해롭다.
- **격리된 실행환경** — Docker·devcontainer·sandbox의 구성·운영은 D11의 "OS·네트워크 격리" 비소유를 유지한다.
  단 재현성 서술은 격리가 아니다 — 저장소에 이미 있으면 **감지해 `## 환경`에 적는 것은 허용**한다.

**결정 — `.env.*` 읽기 deny는 유지한다**: `templates/.claude/settings.json`의 `Read(./.env.*)`는
`.env.example`·`.env.sample`까지 막지만 열지 않는다 — 실제 값을 넣어 두는 팀이 있어 비밀 보호 약화의 위험이 서술 이득보다 크다.
1번의 환경 변수 계약 파일은 **경로만** 적고, 필요한 변수 이름은 사람이 AGENTS.md나 docs에 옮긴다.

**미결 (spec에서 정한다)**
- **관리 절 재렌더 영향**: `## 환경` 추가는 init을 다시 돌리는 모든 소비자에 diff를 만든다(D8 provenance refresh 범위 확인).
- **detect-stack의 하드코딩 lockfile 판정**을 프리셋 데이터로 옮길지 — ②와 긴장 관계지만 이번 범위에 넣을지는 별도 판단.

**진행 방식**: 가장 작은 end-to-end 단위부터 각각 별도 task·PR로 진행한다. 순서와 범위는 첫 task의 spec이 정한다.

**기각한 대안**
- **게이트로 요구(hard fail)** — D11의 단일 강제 원칙과 충돌하고, 의존성 0개·비JS 저장소에서 오탐이 난다.
- **init이 버전 파일 자동 생성** — 위 "소유하지 않는 것" 참조.
- **새 `harness-team env` 명령** — 2차 장치 규칙. `stack`이 이미 같은 자리(S0 관측, read-only envelope)에 있다.
- **Docker·devcontainer 템플릿 제공** — 프로젝트마다 답이 다르고 유지비가 크며, 격리 비소유와 경계가 흐려진다.
- **현상 유지** — lockfile→pm 감지는 강의 사례의 1단계 실패("npm vs yarn")를 이미 막고 있어 가치가 확인됐지만,
  같은 실패가 Python에 남아 있고 새 워크트리 부트스트랩 막힘이 실측됐다.

**재평가 신호**: 소비자 저장소에서 환경 원인 실패(귀인 칸 `환경`)가 반복되면 요구 수준을 다시 본다. 반대로 `## 환경`이
`(configure)`로만 채워지는 저장소가 다수면 감지 범위가 잘못 잡힌 것이다.

**AGENTS.md 규범 목록에 넣지 않은 이유**: 에이전트가 매 세션 지킬 규칙이 아니라 메인테이너의 기능 수용 기준이다(D11과 같음).
에이전트가 볼 것은 규범이 아니라 렌더된 `## 환경` 절이다.

**정정 — 역할 재정의 (2026-11-03, 메인테이너 검토)**

*무엇이 틀렸나*: "환경 상태가 자기 서술적이도록"을 그 문장이 든 예시(lockfile·`.nvmrc`·devcontainer)의 목록으로 읽어, 하네스가 저장소
**대신** 서술하는 방향(AGENTS.md 관리 절 `## 환경`에 추론한 사본)으로 정했다. 원칙의 주어는 저장소이고 핵심은 **상태**다. 실측 사고
(`heliosent-profile`, 2026-10-11)도 명령을 몰라서가 아니라 환경이 준비되지 않았다는 것을 몰라서 났다. 배경의 "빠진 것은 … 부트스트랩 명령이었다"도 이 판단으로 정정한다 — 명령은 절반이다. 경위는 task `env-describe` artifact의 Learnings.

*자기 서술 계약*: 처음 온 에이전트가 누구에게도 묻지 않고 저장소만으로 답할 수 있어야 한다.
- **Q1 필요한 것** — 런타임과 버전, 시스템 도구.
- **Q2 정확한 의존성** — 잠금.
- **Q3 떠 있어야 할 것** — 서비스, 환경 변수 이름.
- **Q4 준비 방법** — 빈 체크아웃에서 준비 상태까지의 부트스트랩.
- **Q5 지금 준비됐는가** — 선언과 실제가 일치하는가.

Q1–Q4의 정본은 **저장소의 기계 판독 선언**(버전 파일·lockfile·compose·devcontainer·스크립트)이다. 산문 사본은 정본이 아니다.
선언이 기계 판독이어야 Q5를 계산할 수 있다.

*하네스의 역할 (D11 "제공")*
1. **빈칸 보고** — `stack`·doctor가 Q1–Q4 중 저장소가 답하지 못한 것을 알리고, 답한 것은 그 선언의 경로만 가리킨다(내용을 복사하지 않는다).
   soft warning이며 fail에 넣지 않는다. 의존성 0개 저장소처럼 질문이 해당 없으면 묻지 않는다.
2. **상태 계산** — S0과 새 워크트리 시작 시 `stack`이 Q5를 계산한다(예: 선언 런타임 대 실제 런타임, lockfile은 있는데 설치되지 않음).
   게이트가 실패했을 때 환경 탓과 코드 탓을 가르는 근거가 된다.
3. **실패 귀인 칸** — 원문 4번(failure capsule 원인 범주) 그대로.

*원문 "제공하는 것"의 처리*: 1번 관리 절 `## 환경`은 **폐기**한다 — lockfile을 지키는 bootstrap 명령은 강의 02의 지시 하위 시스템
("첫 실행 명령어")에 속하므로 `## 명령`의 한 줄로 둔다(task `env-describe`). 2번 `stack` 확장은 위 1·2로, 3번 doctor soft warning은
위 1로 대체한다. 4번은 유지한다. "요구하지 않는 것"·"소유하지 않는 것"·`.env.*` deny 유지는 그대로다 — 그래서 Q3의 환경 변수는
계약 파일이 있는지만 보고, 변수 이름은 사람이 문서에 둔다. 재평가 신호의 `## 환경` 문장은 빈칸 보고 결과로 읽는다.

*다음 단위*: Q5 상태 계산부터 — 실측 사고가 Q5였다. 범위·감지 대상은 그 task의 spec이 정한다.

*Q5 결과*: Q5는 설치 축(lockfile은 있는데 설치 흔적이 없음, task `env-state-q5`)으로 닫는다. 위 2번의 예 "선언 런타임 대 실제 런타임"은
**no-go**다 — 파일 읽기만으로 대상 저장소의 실제 런타임을 관측할 수 없다(task `env-runtime-q5`). 런타임 버전 불일치가 원인인
`environment` 실패가 반복되면 다시 열며, 출발점은 그 task의 spec에 있다.

## D13 (2026-12-27) — 공식 기본 리뷰어는 claude/opus, 팀원별로 고르고, 돌리기 전에 묻는다

엔진을 생략한 리뷰의 순서를 **task 프로필 → 개인 설정(`.harness/config.json` `reviewer`) → `reviewers.json` `default` →
claude/opus**로 둔다. 설치돼 있다는 이유로 다른 CLI를 자동 선택하지 않는다 — 설치돼 있어도 계정·모델 문제로 실패한다
(실측: codex 모델 미지원, gemini `UNSUPPORTED_CLIENT`). Gemini는 내장 엔진으로 되돌리지 않고 `custom`으로 쓴다.
리뷰는 실행 전에 사용자에게 묻고, 실패하면 claude로 돌릴지 다시 묻는다. 자동 작업(`harness-loop`)은 시작할 때 한 번만 묻는다.

- D2의 "리뷰어 = Codex"를 바꾼다. 기본 리뷰어는 작성자와 같은 모델이라 컨텍스트 분리만 있고, vendor 분리는 codex를
  고른 팀원에게만 남는다.
- 호환성 변경: `default` 없이 codex 자동 선택에 기대던 환경은 claude/opus가 된다. `config set reviewer codex`로 되돌린다.
- 확인은 명령 문서의 절차다. CLI는 비대화형이라 강제하지 않는다 — 위치 인자 엔진은 확인된 값으로 본다.
