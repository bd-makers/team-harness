# harness-aijient-team

> **Claude 메인 + Codex · Cursor** — 세 AI 에이전트의 설정과 상태를 하나의 프로젝트에서 통일하는 멀티에이전트 **설정·상태 하네스** 플러그인.

`init` 하나로 프로젝트에 통일된 멀티 에이전트 설정을 **새로 scaffold**하거나 **기존 repo에 비파괴적으로 재적용**합니다(마커 병합·JSON deep-merge).
`AGENTS.md`(Linux Foundation 오픈 표준)를 공유 코어 단일 진실의 원천(SSOT)으로 삼고, `CLAUDE.md`는 `@AGENTS.md`를 import하는 얇은 파일로 두어 drift가 없습니다.

> OpenCode·Gemini는 하네스 멤버에서 제외됐습니다(`docs/decisions.md` D7). 예전의 `apply` 명령은 `init`의 별칭이었고 삭제됐습니다.

> 이 레포를 수정하는 에이전트/메인테이너는 [MAINTAINING.md](./MAINTAINING.md)를 먼저 확인하세요 (릴리스 절차·작업 규칙).

---

## 목차
- [왜 필요한가](#왜-필요한가)
- [빠른 시작](#빠른-시작)
- [사전 준비](#사전-준비)
- [설치](#설치)
- [동반 플러그인 (선택)](#동반-플러그인-선택)
- [명령어 레퍼런스](#명령어-레퍼런스)
- [task 관리 (팀원·기능별)](#task-관리-팀원기능별)
- [설치 결과물](#설치-결과물)
- [CLAUDE.md 섹션 마커](#claudemd-섹션-마커)
- [문서 (HTML)](#문서-html)
- [개발 / 기여](#개발--기여)
  - [버전 범프 체크리스트](#버전-범프-체크리스트)
- [변경 이력](#변경-이력)

---

## 왜 필요한가

에이전트마다 설정 파일 위치·형식이 다릅니다:

| 에이전트 | 읽는 파일 |
|---|---|
| Claude Code | `CLAUDE.md`, `.claude/` |
| Codex | `AGENTS.md`, `.codex/hooks.json`, `.codex-plugin/`, `skills/` |
| Cursor | `AGENTS.md`, `.cursor/rules/*.mdc` |

각각 관리하면 동기화 지옥이 됩니다. 이 플러그인은:

- `AGENTS.md`를 공유 코어 실파일(오픈 표준)로 두고 `CLAUDE.md`는 `@AGENTS.md` import 얇은 파일 (Codex·Cursor는 `AGENTS.md` 네이티브 인식)
- `.claude/rules/*.md`를 원본으로 `.cursor/rules/*.mdc`를 자동 미러링 — `paths:`가 있으면 Cursor의 `globs:`(auto-attach)로, 없으면 `alwaysApply: true`로 번역
- `.codex-plugin/plugin.json` + `skills/harness-team`으로 Codex에서도 같은 CLI/AGENTS.md 워크플로우를 사용
- Codex는 read-only 리뷰어로 Bash를 통해 호출 (first-token 매칭 규칙 준수)
- 작업은 `docs/<member>/<name>/` 구조로 팀원·task별 격리

결과: 규칙·스킬을 한 곳에서 편집하면 모든 에이전트가 같은 내용을 읽고, 팀원이 서로의 작업에 간섭하지 않습니다.

> **예외 — `.claude/rules`는 팀 전체 규칙이 아닙니다.** 경로 스코프 규칙(`paths:` frontmatter)을
> 네이티브로 읽는 건 Claude Code와 미러를 받는 Cursor뿐입니다. Codex는 `.claude/`를
> 보지 않으므로, 이들에게도 적용돼야 하는 규칙은 `AGENTS.md`(전역) 또는 하위 디렉터리
> `AGENTS.md`(경로별)에 둬야 합니다. 특히 Codex는 리뷰어 역할이라 — 작성자만 아는 기준으로
> 리뷰하는 상황을 만들지 않으려면 리뷰에 쓰일 기준은 `AGENTS.md`에 있어야 합니다.
> 설치되는 rules 4종은 React Native/Expo 전용 **rules 프리셋**입니다 — 단일 앱은 유효 stack이 RN 계열일 때만,
> workspace 저장소는 RN 앱마다 `paths:`를 그 앱 경로로 스코프한 사본(`<앱 경로>-<이름>.md`)으로 설치됩니다.
> 그 밖에는 `.claude/rules`가 비어 있고 Cursor 미러도 생기지 않습니다.

**설계 스코프: 설정·상태 하네스이며, 서비스형 런타임 오케스트레이터가 아닙니다.** 상주 지휘자·공유 작업큐·
팬아웃/팬인 같은 서비스형 런타임 협업 계층은 두지 않습니다 — 이는 누락이 아니라 의도된 설계입니다.
Anthropic·OpenAI·Cognition·12-Factor Agents 등 최근 1차 소스는 병렬로 "쓰는" 에이전트를
상충·신뢰성 위험으로 보고, 단일 스레드 실행 + 얇고 직접 소유한 제어흐름을 권장합니다. 이 플러그인의
드라이버(Claude) → 리뷰어(Codex, read-only) 순차 루프는 그 방향과 정합적입니다.
대신 메인 세션이 오케스트레이터가 되어 plan 단계마다 Dev → QA → 커밋을 순차로 돌리는
선택형 기본 루프 `/harness-loop`를 제공합니다 — 별도 런타임 없이 기존 CLI를 엮는 명령 문서이며, 쓰지 않아도 사이클은 성립합니다.
단, 이 원칙이 금지하는 것은 **같은 워킹트리에 동시에 쓰는 것**입니다 — 각자 격리된 브랜치·git
worktree에서 작업하고 PR/MR로 병합하는 병렬 경로는 허용되며 권장됩니다(`docs/decisions.md` D5).
산출물의 품질 판정에는 **별도 컨텍스트의 read-only 검증자**(적대적 검증)를 붙일 수 있습니다 —
검증자는 루브릭(finding 스키마)으로 반박만 하고, 반영은 작성 세션이 재현·판별 후 단일 스레드로
수행합니다(D6, 0.20.0 — 상세는 [루브릭 평가 가이드](docs/harness-rubric-guide.html)).
반면 조사·탐색을 위한 **컨텍스트 격리 서브에이전트**(별도 창에서 조사 후 요약만 반환)는 이 원칙과
무관하게 표준 실무이며 계속 활용합니다 — 자세한 구분은 [`CLAUDE.md` §2](./CLAUDE.md) 참고.
OS/네트워크 격리는 이 플러그인의 스코프 밖입니다 — devcontainer·sandbox 등 운영
환경이 담당할 영역입니다.

---

## 적용과 설치: 독립된 3개 채널

하네스 구성요소는 서로 독립된 다음 세 채널로 도달합니다. 한 채널을 완료해도 다른 채널이 자동으로 완료되지는 않습니다.

| 채널 | 대상/시점 | 제공하는 것 |
|---|---|---|
| `init` | 프로젝트당 1회 (재실행은 갱신) | hooks·rules·AGENTS/CLAUDE·docs 구조·`.codex/hooks.json`·`.cursor/rules`(RN 계열만) |
| Claude Code 플러그인 설치 | 사람·머신마다 | `/harness-*` 슬래시 커맨드 21개 |
| 전역 `harness-team` CLI 링크 | 사람마다 | 터미널과 훅이 호출하는 `harness-team` CLI |

**`init`만으로는 `/harness-*` 슬래시 커맨드가 설치되지 않습니다.** `init`은 `commands/*.md` 21개를 프로젝트에 복사하지 않으며, 해당 명령은 Claude Code 플러그인 설치 채널에서 제공됩니다.

이 패키지는 **npm 공개 저장소에 배포되지 않습니다** — 전역 CLI는 `/plugin install`이 만든
로컬 마켓플레이스 클론을 `npm i -g`로 링크해 얻습니다. 이미 하네스가 적용된 저장소를 clone한
팀원은 프로젝트에 `init`을 다시 돌릴 필요가 없습니다(돌려도 마커 병합이라 무해하지만 diff만 생깁니다). 먼저 자신의 Claude Code에 플러그인을 설치하고,
자신의 PATH에 CLI를 링크한 뒤 점검합니다.

```bash
/plugin marketplace add https://github.com/bd-makers/team-harness
/plugin install harness-aijient-team
npm i -g "${CLAUDE_PLUGINS_ROOT:-$HOME/.claude/plugins}/marketplaces/harness-aijient-team-marketplace"
cd cloned-project
harness-team doctor
```

에이전트별 강제력은 의도적으로 대칭이 아닙니다 — Codex를 SessionStart 하나로 고정한 근거는 `docs/decisions.md` **D9**입니다(리뷰어 역할 D2와의 정합; 기술적 제약은 아닙니다).

| 에이전트 | hooks | 커맨드/적용 표면 | 경로 스코프 규칙 |
|---|---|---|---|
| Claude Code | 5개 이벤트 / 스크립트 6종 | 플러그인 설치 시 21개 슬래시 커맨드 | `.claude/rules` `paths:` — 매칭 파일 **Read 시** 로드 |
| Codex | SessionStart 1종 — **신뢰 2겹이 모두 있어야 실행**(아래) | 슬래시 커맨드는 없고 별도 `.codex-plugin` 설치 시 동명의 스킬 | 없음 — 하위 디렉터리 `AGENTS.md`로 대체 |
| Cursor | 0 | `.cursor/rules/*.mdc` 규칙만 (RN 계열 stack) | `.mdc` `globs:` — `.claude/rules`에서 미러 |

`init`은 Claude Code용 `.claude/settings.json` 훅과 Codex용 `.codex/hooks.json` SessionStart 훅을 설치합니다. 둘 다 `harness-team session-context`를 호출해 활성 task와 plan의 첫 미완 단계를 주입합니다 — 단 **Codex 쪽은 설치만으로 동작하지 않습니다.** Cursor는 훅 메커니즘이 없어 하네스 규칙이 결정론적 강제가 아니라 규범으로 적용됩니다.

> **Codex 훅이 실제로 도는 조건 (2026-09-12 실측, codex-cli 0.153.4).** 두 가지가 **모두** 있어야 합니다 —
> ① 프로젝트 신뢰(`~/.codex/config.toml`의 `[projects."<path>"] trust_level = "trusted"`)
> ② 훅 소스 신뢰(`[hooks.state]`의 해시). 하나라도 없으면 **오류 없이 조용히** 실행되지 않습니다.
> 훅 승인은 사용자가 대화형 `codex`에서 1회 해야 하며 하네스가 대신 줄 수 없습니다 —
> 그래서 `harness-team doctor`가 `Codex hook trust` 경고로 그 상태를 표면화합니다.
> 또한 Codex는 훅의 **평문 stdout을 주입하지 않습니다**. 그래서 하네스 훅은
> `session-context --codex-hook`으로 `hookSpecificOutput.additionalContext` 봉투를 씌웁니다
> (Claude는 종전대로 평문을 읽습니다). 실험 표는 `docs/chad/codex-project-hooks-probe/`에 있습니다.

> **Codex 훅은 설치만으로 동작하지 않습니다 — 한 번의 신뢰 승인이 필요합니다.** Codex는 새로 나타난
> 프로젝트 훅을 사용자가 검토·신뢰할 때까지 실행하지 않고, 승인 결과를 `~/.codex/config.toml`
> `[hooks.state]`에 해시로 기록합니다. `init` 이후 첫 Codex 세션에서 승인하세요. 훅 파일을 수정하면
> 해시가 바뀌어 재승인이 필요합니다 — **하네스 업그레이드 후 `init` 재실행으로 훅 커맨드가 바뀌었을 때도
> 마찬가지입니다.** 또한 `harness-team` CLI가 PATH에 없으면 훅은 조용히 no-op으로
> 넘어갑니다(전역 CLI 링크는 별도 채널 — 위 표 참조).
> `harness-team doctor`가 `.codex/hooks.json`이 존재하는데 harness SessionStart 훅이 없는 상태를
> 경고로 잡아 줍니다.

> 커맨드 표면은 별개입니다 — 슬래시 커맨드(`commands/`)는 Claude Code 전용이고, Codex는 `.codex-plugin`을 따로 설치해야 동명의 스킬(`skills/`)을 받습니다. `init`이 설치해 주지 않습니다.

---

## 빠른 시작

```bash
# 1. 플러그인 설치 (Claude Code)
/plugin marketplace add https://github.com/bd-makers/team-harness
/plugin install harness-aijient-team

# 2. 프로젝트에 적용 — 신규·기존 모두 같은 명령 (기존 파일은 마커 병합)
cd my-project
/harness-init

# 3. 첫 작업 시작
/harness-task user-auth
# → task 파일 계약은 AGENTS.md의 작업 프로토콜 및 templates/docs/README.md 참조
# → .harness/active.json이 이 task를 가리킴

# 4. PR/MR 올리기 직전
/harness-ship         # spec·plan·artifact 최종 갱신 + 준비 완료 보고 (PR 생성은 별도)

# 5. MR 전 — plan 마지막 단계("ship 완료") 체크 후
/harness-task done    # 종결 가드 검증 (추적 파일 무변경) → 커밋 → push/MR. 머지가 곧 종결 — 머지 뒤 커밋 없음
```

> **task-gate (자동):** 3번을 건너뛰고 그냥 프롬프트로 작업을 시작해도, 세션 시작 시
> `SessionStart` 훅이 활성 task 유무를 감지해 **재개 / 새 task / task 없이 진행** 중 하나를
> 물어봅니다(block이 아닌 nudge — 판단은 Claude). 파일 변경은 규모와 무관하게 task로 진행하고,
> task 없이 진행은 파일 변경 없는 질문·탐색·리뷰에만 씁니다. "task로 시작" 규율을 강제가 아니라
> 부드럽게 상기시킵니다.

---

## 사전 준비

**하드 요구사항은 Node.js ≥ 24 하나뿐입니다** (`engines.node`, 런타임 npm 의존성 0개).
나머지는 "있으면 켜지고 없으면 그 기능만 꺼지는" 능력 매트릭스입니다.
`jq`와 `git` 아래 두 개는 `harness-team doctor`가 런타임에 유무를 확인해 줍니다.

| 도구 | 없으면 |
|---|---|
| Node.js ≥ 24 | `harness-team` CLI가 실행되지 않음 — 유일한 하드 요구사항 |
| `jq` | Claude Code 훅이 **저정밀 모드**로 판정 — 차단은 유지되지만 정확도가 떨어짐. 다른 둘과 달리 doctor가 `warning`으로 알림 |
| `git` | CLI는 동작하되 post-commit handoff·summary 브랜치 감지·task 전환 diff가 no-op |
| `gh` | `/harness-ship` 이후 **사용자가 직접 여는** PR 단계용 — 하네스 명령은 영향 없음 |
| `codex` | `/harness-review codex`, `/harness-adversarial-review codex`, Codex L5 시뮬레이션 — 고르지 않으면 공식 기본 리뷰어는 `claude`(opus) |

> **⚠ jq를 먼저 확인하세요.** 없으면 훅이 grep 폴백으로 판정합니다 — 차단 자체는 유지되지만
> JSON 이스케이프를 디코드하지 못해 일부 명령을 놓칠 수 있습니다. 자세한 한계는
> [docs/prerequisites.md §3](./docs/prerequisites.md)에 있습니다.

에이전트별 연동, 실측 근거, 호환성 주의(특히 `mattpocock-skills`의 `writing-for-agents`)는
**[docs/prerequisites.md](./docs/prerequisites.md)** 를 보세요.

---

## 설치

### 방법 A: Claude Code 플러그인 (권장)

```
/plugin marketplace add https://github.com/bd-makers/team-harness
/plugin install harness-aijient-team
```

설치되는 슬래시 명령과 설명은 `commands/*.md` 및 `.claude-plugin/plugin.json`에서 확인합니다.

### 방법 B: Codex 플러그인

이 레포는 Codex 플러그인 manifest도 함께 제공합니다:

- `.codex-plugin/plugin.json` — Codex 플러그인 메타데이터
- `skills/harness-team/SKILL.md` — Codex에서 `harness-team` CLI와 task workflow를 사용하는 진입점

Codex 쪽 marketplace/설치 위치는 개인·팀 환경에 따라 다릅니다. 로컬 개발 중에는 이 레포를 Codex local plugin source로 등록한 뒤, 새 Codex thread에서 `harness-team` 및 `harness-*` command-equivalent skills가 노출되는지 확인하세요.

주의: Codex 플러그인은 Claude Code의 `.claude-plugin/plugin.json` `commands[]`를 같은 slash command 목록으로 가져오지 않습니다. Codex의 플러그인 표면은 `skills`, apps, MCP 서버이며, 명시 호출은 `/harness-*`가 아니라 `$harness-aijient-team:harness-init`처럼 `$` skill invocation을 사용합니다. 이 레포는 Claude의 `/harness-*` 명령에 대응하는 `skills/harness-*` 래퍼를 제공하고, 각 wrapper는 `commands/harness-*.md`를 SSOT로 읽습니다.

Codex headless L5 검증은 먼저 probe로 auth/JSONL 계약을 확인한 뒤 full run을 실행합니다:

```bash
node tests/sim/codex-agentloop.mjs probe
node tests/sim/codex-agentloop.mjs run
```

full run은 throwaway `../harness-playground/.sim-tmp/<TS>/` 안에서 `.git/hooks/post-commit` 설치까지 검증하므로 Codex sandbox를 `danger-full-access`로 올립니다. 실제 프로젝트 디렉토리에는 실행하지 말고, 결과는 `../harness-playground/sim-reports/codex-agentloop-<TS>.md`에서 확인하세요.

메인테이너 전용 `/harness-sim`·`/harness-release`는 배포 표면이 아니라 이 레포의 `.claude/commands/`에 있고, 대응 스킬(`harness-sim`·`harness-codex-sim`·`harness-release`)은 `scripts/maintainer-skills/`에 있습니다 — 플러그인에 번들되지 않습니다.

### 방법 C: 독립 CLI

이 패키지는 npm 공개 저장소에 배포되지 않습니다. 전역 `harness-team` CLI는 Claude Code
플러그인 설치가 만든 로컬 마켓플레이스 클론을 링크해서 얻습니다:

```bash
npm i -g "${CLAUDE_PLUGINS_ROOT:-$HOME/.claude/plugins}/marketplaces/harness-aijient-team-marketplace"
harness-team --help
```

로컬 개발(이 레포를 직접 clone한 경우):
```bash
git clone <this-repo>
cd harness-aijient-team-plugin
npm link          # 전역에 harness-team 명령 등록 (이 클론 경로를 가리킴)
harness-team --help
```

---

## 동반 플러그인 (선택)

이 마켓플레이스는 하네스가 **소유하지도 번들하지도 않는** 외부 플러그인을 커밋 sha로 **핀을 걸어**
함께 등재합니다. 전부 **선택 사항**입니다 — 설치하지 않아도 하네스는 정상 동작합니다.

| 플러그인 | 무엇을 하나 | 라이선스 | 핀 |
|---|---|---|---|
| `diagram-design` | spec/plan 다이어그램을 자립형 inline SVG HTML로 생성 | MIT © [Cathryn Lavery](https://github.com/cathrynlavery/diagram-design) | `0ab077f` |

```
/plugin marketplace add https://github.com/bd-makers/team-harness
/plugin install diagram-design@harness-aijient-team-marketplace
```

`@<marketplace>`를 붙이는 이유: 같은 이름의 플러그인이 다른 마켓플레이스에도 있으면(업스트림
저장소를 이미 추가해 뒀다면 실제로 그렇습니다) 이름만으로는 **핀이 걸린 이쪽**이 선택된다는 보장이
없습니다.

- **핀은 자동으로 따라가지 않습니다.** 업스트림이 갱신돼도 메인테이너가 sha를 올리기 전까지
  설치본은 바뀌지 않습니다. 올리는 절차와 판단 기준은 `MAINTAINING.md`의 "동반 플러그인" 절에 있습니다.
- **복사(vendoring)하지 않는 이유:** 업스트림이 활발히 갱신되고, 스킬이 `SKILL.md` + `references/` +
  `assets/`로 구성돼 있으며, 브랜드 토큰이 스킬 디렉터리 안에 쓰이기 때문입니다. 사본을 들고 있으면
  리싱크가 영구히 이 저장소의 일이 되고, 사용자의 브랜드 색이 릴리스에 실려 나갑니다.
- **하네스 안에서의 호출:** 다이어그램은 `/harness-diagram`으로 실행합니다. 상류 스킬을 직접
  부르면 산출물 경로·자립형 inline SVG 제약·artifact 기록 같은 하네스 규약이 적용되지 않으므로,
  하네스는 어댑터 커맨드로 그 규약을 주입합니다(`commands/harness-diagram.md`).
- **없을 때의 동작:** 다이어그램 단계는 옵트인이고 `probe → degrade → record` 계약을 따릅니다.
  도구가 없으면 실패시키지 않고 건너뛴 뒤 활성 task의 artifact에 미실행 사실을 한 줄 남깁니다.

---

## 명령어 레퍼런스

아래는 전체 목록이 아니라 자주 쓰는 명령만 다루는 부분 안내입니다 — 등록된 전체 명령은 `commands/*.md` 및 `.claude-plugin/plugin.json`이 정본입니다.

### `/harness-init` — scaffold · 기존 프로젝트 재적용

빈 디렉토리, `package.json`만 있는 프로젝트, 이미 `CLAUDE.md`·`.claude/settings.json`이 있는 repo 모두 같은 명령입니다.
기존 파일은 **비파괴**로 다룹니다:

1. 기존 파일 탐지 & 파싱
2. HTML 주석 마커(`<!-- harness:section="..." -->`) 섹션만 교체/추가 — begin/end 마커가 짝이 안 맞는 파일은 병합하지 않고 경고
3. JSON(`.claude/settings.json`, `.codex/hooks.json`)은 deep-merge (배열은 union, 중복 제거)
4. hooks/rules/skills는 이미 있으면 건너뜀
5. Diff를 보여주고 `[Y/n]` 확인 → 승인 시 적용 (`--yes`면 확인 없이)

```bash
/harness-init                          # 스택 자동 탐지, 대화식
/harness-init --stack next             # 명시적 지정 (감지된 패키지 매니저·스크립트는 유지)
/harness-init --yes                    # 비대화식 (CI·재적용)
```

스택 옵션: `react-native` | `react` | `next` | `node` | `python` | `go` | `generic` — 목록 밖의 값은 exit 2로 거부합니다.
감지와 다른 스택은 `.harness/render-state.json`에 고정되어 이후 플래그 없는 `init`·`doctor`도 그 스택을 쓰며,
감지된 id를 다시 주면 고정이 풀립니다.
고정 여부는 `harness-team stack`으로 확인합니다 — text는 `pin:` 줄, `--json`은 `stackPin`(고정 없으면 `null`) 필드에 감지·고정·유효 스택과 해제 명령이 나옵니다.
React Native/Expo 전용 rules 4종은 유효 stack이 RN 계열일 때만 설치됩니다(workspace 저장소는 RN 앱 경로로 스코프).
workspace 저장소(`workspaces`·`pnpm-workspace.yaml`)면 init이 모양(앱 + 내부 패키지 / 모노레포)과 workspace 목록을 보여 주고 확인받으며,
커밋 게이트는 turbo·nx가 있으면 그 도구에 위임하고 없으면 바뀐 workspace의 목록만 실행합니다. 거절하면(`--shape single`) 단일 앱으로 처리합니다.

### `/harness-sync` — 내부 정합성 동기화

`.cursor/rules` 미러를 재생성하고 post-commit·pre-push 훅을 재설치. rules를 수정했을 때 실행. (에이전트 파일은 실파일이라 symlink 재생성 없음 — `AGENTS.md`/`CLAUDE.md` 갱신은 `/harness-init` 재실행.)

```bash
/harness-sync
```

수행:
- `.claude/rules/*.md` → `.cursor/rules/*.mdc` 미러링 갱신 (단방향; 원본이 사라진 미러는 정리)
- git post-commit·pre-push 훅 재설치 (`core.hooksPath`·worktree는 `git rev-parse --git-path hooks`로 따라감)

### `/harness-doctor` — 무결성 점검

symlink · JSON 유효성 · 실행 권한 · 외부 도구 존재 여부 체크.

```bash
/harness-doctor
```

문제가 있으면 exit 1 + 문제 항목 리포트.

출력 예시 (외부 도구 + 자체 CLI + consumer hook CLI 섹션):

```
external tools:
✓ gh (GitHub CLI)
- codex (Codex CLI)  (not found, optional)
✓ jq (JSON processor)
✓ harness-team CLI  (--help OK)
✓ SessionStart/post-commit hook CLI  (session-context/handoff supported)

All checks passed.
```

심볼: `✓` 정상, `✗` 실패(exit 1), `-` 선택 항목 없음(정상).
소비자 프로젝트에서는 PATH의 `harness-team`이 `session-context`·`handoff`·`boundary`를 지원하는지도 경고로 점검합니다. 플러그인 소스 저장소는 소비자 훅을 설치하지 않으므로 이 항목이 n/a로 건너뛰어집니다.
마지막 줄 근처의 `harness version: project applied … · CLI … · plugin …`은 이 프로젝트에 마지막으로 `init`을 적용한 하네스 버전(`.harness/render-state.json`의 `harnessVersion`), doctor를 실행 중인 CLI 버전, 설치된 플러그인 버전을 나란히 보여 줍니다(`--json`은 `versions` 필드). 기록이 없는 설치본은 `unknown (기록 이전 설치)`로 표시되고 경고하지 않습니다 — 다음 `init`부터 기록됩니다. 적용 버전이 실행 중인 CLI보다 낮으면 `harness-team init --yes`를 처방하는 경고를, 높으면 구버전 CLI로 `init`하면 관리 절이 퇴행할 수 있다는 경고를 냅니다(경고만 — `init`을 막지는 않습니다).
관측 로그의 트립와이어가 발화한 상태면 `observe trip wires` 경고 1건(wire id·수치·`harness-team observe` 안내·루프백 nudge)을 냅니다 — warn 수준이라 exit code는 그대로이고, 로그가 없거나 발화가 없으면 항목 자체가 없습니다.

### `/harness-observe` — 관측 로그 스코어카드 · 트립와이어

observe-tools 훅이 쓴 `.harness/observability/` JSONL을 읽어 일별·task별·도구 분류별 호출·실패·거부·p95를 보고하고,
트립와이어 2종(실패·거부율이 직전 날들 평균의 2배 / 한 세션에서 같은 도구 3회 실패)을 판정합니다. read-only이며 발화 시 exit 1입니다.
도구 이름·세션 id는 HMAC 참조라 복원하지 않고, task 참조만 로컬 `docs/<member>/<name>/`로 되돌립니다.
발화하면 텍스트 출력의 `next:` 줄과 `--json`의 `next_actions` 둘째 줄에 **루프백 nudge**가 붙습니다 —
`harness-team task observe-<id>-<day>`로 task를 열고 spec 목적 절에 발화 id·수치를 문제 진술로 옮기라는
제안이며, task를 자동 생성하지는 않습니다(임계값이 실사용 보정 전). `<day>`는 실행일이 아니라 발화 사건의
UTC 날짜라 같은 사건은 재실행해도 같은 이름을 받습니다.
판정은 `harness-team doctor`(경고 1건)와 SessionStart `session-context`(한 줄) 두 곳에도 표면화됩니다 — 셋이 같은 판정 함수를
쓰므로 답이 갈리지 않고, 발화가 없으면 둘 다 침묵합니다. 수치·표·nudge 본문은 이 명령이 정본입니다.

```bash
/harness-observe                        # 기본 7일 창
harness-team observe --days 14 --json   # 최대 창(훅 보존 기간) · 에이전트용 envelope
```

### `/harness-spec` — spec 초안 생성 (writer)

활성 task의 `<name>-spec.md` 초안을 3소스에서 생성합니다 — Confluence(PRD·spec·policy),
Figma(wireframe·design-spec), task 이름 기반 인터뷰. 프로젝트별 소스 기본 위치는 첫 실행 시
입력받아 `.harness/config.json`의 `specSources`에 저장하며, MCP 미연결 환경에서는 본문
붙여넣기 폴백으로 동작합니다. 검증(validator)은 `/harness-interview`가 담당합니다.

### `/harness-loop` — 선택형 기본 루프 (Dev → QA → 커밋)

spec·plan을 개발자가 확정한 뒤 쓰는 선택형 루프입니다. 메인 세션이 오케스트레이터가 되어 plan 단계마다
Dev 구현 → QA 판정 → 로컬 커밋을 순차로 돌리고(쓰기는 Dev 하나, D4), 네 멈춤 조건 — **성공**·**spec 공백**·
**진전 없음**·**승인 필요** — 에서 사람에게 넘깁니다. push·PR은 하지 않습니다(성공 시 `/harness-ship`으로 넘김).
절차·멈춤 판정의 정본은 [`commands/harness-loop.md`](commands/harness-loop.md)입니다.

```bash
/harness-loop                     # 활성 task plan의 첫 미완 단계부터 (진입 시 오케스트레이터/개별을 한 번 물음)
/harness-loop 공개 API 시그니처 유지  # focus 문구 — Dev 지시와 리뷰에 그대로 전달
```

### `/harness-wiki` — 머지된 task를 위키로 컴파일 (선택)

머지 뒤 기본 브랜치에서 원장 갱신과 함께 모아 쓰는 선택 단계입니다. 머지된 task의 결정·바뀐 모듈·학습을 최상위 `wiki/`의
기능·모듈 단위 항목으로 모으고, 단락마다 PR 번호·커밋·작성자 출처 마커를 남깁니다(PR 없이 직접 커밋한 저장소는 커밋만). 분류는 프로젝트의
`wiki/90_system/` 작성 규칙을 따르며, 규칙이 없거나 분류하지 못한 것은 `wiki/99_inbox/`로 갑니다.
결정론적 입력(출처 추론·마커·이미 컴파일된 위치)은 읽기 전용 `harness-team wiki sources`가 냅니다.
절차의 정본은 [`commands/harness-wiki.md`](commands/harness-wiki.md)입니다.

```bash
harness-team wiki sources chad/my-task --json   # 출처·마커·compiled·규칙 목록 (파일을 쓰지 않음)
harness-team wiki sources --all                 # 소급 컴파일 후보 — task마다 컴파일 가능·이미 컴파일됨·막힘 (--json 지원)
/harness-wiki chad/my-task                      # 머지 뒤 기본 브랜치에서 — 대상 명시 (막힘·이미 컴파일됨이면 멈춤)
```

### `/harness-task` — task 관리

아래 [task 관리](#task-관리-팀원기능별) 섹션 참조.

### `/harness-promote` — Learnings → `.claude/rules` 승격

활성 task `artifact.md`의 `## Learnings` 항목 하나를 골라 `.claude/rules/<slug>.md`로 **기계적으로 복사**하고 cursor 미러를
재생성합니다. 규칙 본문 첫 줄에 유래 마커 `<!-- harness:rule origin=<user>/<task> since=<YYYY-MM-DD> -->`가 붙고, artifact의
원 항목 끝에는 `(→ rules/<slug>.md, <날짜>)`가 남아 재승격을 막습니다. 어떤 항목을 올릴지는 사용자가 고릅니다 — 같은 교정이
3회 이상 반복되고, 주관 없이 검사할 수 있으며, 어기면 재작업이 따르는 학습이 후보입니다. LLM이 스스로 승격하는 경로는 없습니다.

```bash
/harness-promote                                     # 후보 나열 → 항목·slug·paths 확인 → 승격
harness-team rules promote                           # Learnings 항목 번호 목록 (read-only)
harness-team rules promote 2 --name api-errors --paths "src/api/**/*.ts"
```

`harness-team doctor`는 마커 없는 규칙을 `rule provenance` 경고로 나열합니다. 템플릿 4종(navigation·state-management·styling·testing)에는
`origin=harness-aijient-team/templates` 마커가 들어 있으며, 그 이전에 설치된 사본에는 같은 형식의 마커 한 줄을 본문 첫 줄에 직접 추가하면 됩니다.

### `/harness-ship` — PR/MR 직전 최종 갱신

활성 task의 spec·plan·artifact를 코드 현실과 맞춘 뒤 **PR/MR 준비 완료 상태를 보고**합니다.
다이어그램 갱신·생성은 실행 시점에 한 번 묻는 **옵트인**이며, `diagram-design` 스킬이 없는
머신에서는 실패하지 않고 건너뛴 뒤 artifact에 '미실행'으로 기록합니다.

```bash
/harness-ship
/harness-ship --base origin/develop   # diff 기준 ref 지정
/harness-ship --no-diagram            # 다이어그램 질문 없이 건너뛰기
```

**PR/MR을 만들지 않습니다** — 준비 완료 보고에서 멈추고 생성·푸시는 사용자 지시로 진행합니다.
`harness-team done`(task 완료 처리)을 대체하지도, 실행하지도 않습니다.

### `/harness-review` · `/harness-adversarial-review` — 외부 read-only 리뷰

엔진 중립 외부 리뷰입니다. 첫 토큰이 엔진(`codex`·`claude`·`custom`)이면 그 엔진으로(`--model <id>`로 모델 지정 — codex·claude만),
없으면 task 프로필(`task <name> --reviewer <profile>`) → 개인 설정(`harness-team config set reviewer <codex|claude|프로필>`) → `.harness/reviewers.json`의 `default` →
공식 기본 claude/opus 순으로 고릅니다. **돌리기 전에 사용자에게 묻고**, 실패하면 claude로 돌릴지 다시 묻습니다
(`review --propose`는 고른 리뷰어만 알려 줍니다). 프로필은 같은 파일의 `profiles`에 `{ "engine": "codex", "model": "<id>" }` 형태로 둡니다. 실행 모델은 `meta.reviews[].model`에
남습니다(`null` = 엔진 기본 모델). 결과는 활성 task의 artifact
`## Reviews`에 날짜·엔진과 함께 기록되고, 기록 끝의 기계 판독용 마커
(`<!-- harness:review kind=... -->`)가 `harness-team done` 가드의 `review`·`verify` 증거가 됩니다.

```bash
/harness-review                              # 엔진 자동 — 실행 전에 확인
/harness-review claude --base origin/develop # claude-only 머신, 브랜치 리뷰
/harness-review codex --model <id>           # 엔진·모델 명시 (프로필 무시)
/harness-adversarial-review codex            # 설계·가정에 반박을 시도하는 적대적 프레이밍
```

D6 검증 프레이밍(테스트 3형제의 testcritic, ship 7단계의 shipcheck, 페르소나 외부 엔진 모드의
contrarian·simplifier)은 이 명령의 절차·엔진 표를 재사용하며 `kind=<engine>-<프레이밍>` 접미사로
구분됩니다 — 루브릭·마커 계약·증거 게이트의 전체 그림은
[docs/harness-rubric-guide.html](docs/harness-rubric-guide.html)에 있습니다.

### `/harness-migrate` — 구조 마이그레이션 + 설치본 refresh

구버전 구조를 최신으로 옮기고, 설치된 훅·스킬·규칙을 현재 템플릿으로 갱신합니다.

```bash
/harness-migrate
```

> migrate는 **구조 마이그레이션**도 함께 수행합니다 — task 디렉토리 레이아웃(→0.6/0.7),
> 레거시 `CLAUDE.md` → `AGENTS.md` 코어, 그리고 `settings.json`에 **SessionStart task-gate
> hook**이나 **PreToolUse boundary checkpoint hook**이 없으면 추가합니다(0.9+). 단,
> `.claude/settings.json`이 없거나 JSON으로 파싱되지 않으면 해당 hook은 설치하지 않고 안내만 출력합니다.
> 모두 멱등이라 이미 최신이면 `up to date`로 건너뜁니다.
> (hook은 `init` 재실행의 deep-merge로도 들어옵니다 — migrate는 구조 변경 없이 hook만 보강할 때 유용하고,
> 설치된 stock 훅 스크립트(observe-tools·boundary-checkpoint 포함)를 현재 템플릿으로 갱신하는 유일한 경로입니다.)
> pre-push 훅은 설치하지 않습니다 — git 훅(post-commit·pre-push)은 `harness-team sync`가 설치합니다.

> `--adopt-reviews`는 **옵트인**입니다(0.38+). `meta.reviews` 키가 없는 구 task를 CLI 소유 리뷰 증거로
> 옮기는 유일한 인가 경로이며, 채택하면 그 task의 손으로 쓴 검증 마커는 `verify: required`에서 빠집니다.
> 그래서 플래그 없이는 안내 한 줄만 내고, `--yes` 단독으로도 채택하지 않습니다 — 잃는 마커 수와
> 그 결과를 먼저 보여주고 확인을 받습니다.

---

## task 관리 (팀원·task별)

모든 작업은 팀원별·task별로 격리된 디렉토리에서 관리됩니다.

### 디렉토리 구조

task 디렉토리 구조와 파일 계약은 scaffold 되는 `AGENTS.md`의 **작업 프로토콜** 섹션이 정본입니다. `task_summary.md`·`<member>-task.md` 같은 docs 트리 인덱스는 `templates/docs/README.md`(설치 시 `docs/README.md`)가 정본입니다. 활성 task 포인터는 `.harness/active.json`에 보관됩니다.

### member 식별 규칙

1. `--member <name>` 플래그 (최우선)
2. `.harness/config.json`의 `user` (`init`이 기록)
3. `git config user.name` (프로젝트 git 설정)
4. `$USER` / `$USERNAME` 환경변수
5. fallback: `unknown`

member를 추론(2~5)했는데 다른 member에 같은 이름의 task가 있으면 `task <name>`은 새로 만들지 않고
`--member <그 member>`를 안내한다. 같은 이름으로 따로 만들려면 `--member`를 명시한다.
단 `--member`는 sanitize되므로 공백·특수문자가 든 member(2번 config `user`로만 생긴다)는 가리킬 수 없다 —
그때는 config `user`를 그 이름으로 두라고 안내한다.

1·3·4번 값은 공백을 `-`로, 특수문자는 제거합니다 (예: `Chad Lee` → `Chad-Lee`). 2번 config `user`는 기록된 그대로 씁니다.

결정된 member는 `docs/<member>/` 한 세그먼트여야 한다 — 비어 있거나, `/`·`\`를 포함하거나, `.`으로 시작하거나,
제어문자가 있으면 `task`는 아무것도 쓰지 않고 거부하고 `init`은 저장하지 않는다. 한글·공백은 허용한다.
손으로 고친 `.harness/active.json`도 같은 규칙으로 읽는다 — user·task가 규칙을 어기면 활성 task 없음으로 보고 경고한다.

### 명령어

```bash
# 생성 또는 활성화 (동일 이름이 이미 있으면 그 task를 active로 전환)
/harness-task <name>                   # ex: user-auth

# 새 task 의 리뷰 프로필(.harness/reviewers.json profiles)을 spec Done evidence 에 기록 — 생성 때만, 기존 task 는 거부
/harness-task <name> --reviewer deep

# 목록 (* = active)
/harness-task list

# + 머지되지 않은 origin 브랜치에만 있는 task (fetch 하지 않음 — 마지막 fetch 기준, 실패하면 건너뜀 한 줄)
/harness-task list --remote

# 활성 task 종결 가드 검증 — 추적 파일을 쓰지 않는다 (종결은 기본 브랜치의 plan에서 파생, 원장은 필요할 때 `summary --write`)
/harness-task done

# 머지 뒤 문제가 생긴 task 다시 열기 — plan 에 `- [ ] 재개: <사유>` 추가 (종결된 task 에만, `task <name>` 도 같은 전이)
/harness-task reopen my-task --reason "회귀"

# 기본 브랜치에 머지되기 전 task 를 시작 전 상태로 되돌리기 — 기본 dry-run, --yes 는 refs/harness/trash 백업 뒤 reset (로컬만, 원격은 안내)
/harness-task clean

# 워크트리 로컬 <user>-handoff.md를 최신 커밋 정보로 갱신 (post-commit hook이 자동 호출, 추적 파일은 쓰지 않는다)
/harness-task handoff

# spec에 선언한 JSON Schema producer/consumer boundary 대조
harness-team boundary check

# spec Done evidence의 R2 시나리오마다 증거 명령을 실행해 exit 0 대조
harness-team scenario check

# 활성 task spec 의 절만 그대로 렌더한 구현 전 검토용 슬라이드 → <name>-brief.html (생성물, 새 사실 0)
harness-team brief
```

### PR 필수 문서 검사 — `harness-team pr-check`

하네스가 강제하는 유일한 것(D11)은 PR에 그 task의 spec·plan·artifact를 담는 것입니다.
`pr-check`는 base 대비 diff가 건드린 task(`docs/<user>/<task>/`)마다 세 문서가 **커밋에** 있고 템플릿 그대로가
아닌지 판정합니다(없거나 비었거나 템플릿이면 exit 1). 다이어그램은 권장이라 없으면 막지 않고 안내만 냅니다.
코드 리뷰도 권장입니다 — 변경의 중요도와 무관하게 이 task의 리뷰 기록(`meta.reviews`·artifact 마커, 문서만 본 리뷰 제외)이
없으면 `권장: 코드 리뷰 기록 없음` 안내만 내고 막지 않습니다. `/harness-ship`은 같은 기준으로 리뷰를 먼저 권합니다.
생성물 원장(`docs/task_summary.md`·`docs/<user>/<user>-task.md`)만 바꾼 브랜치는 task 문서 없이 통과합니다(`summary --write` 묶음 갱신 PR, D5).

```bash
harness-team pr-check                      # base = origin 기본 브랜치 (review·scope와 같은 판정)
harness-team pr-check --base origin/main --json
```

- **pre-push 훅**: init·sync가 설치합니다. 기존 pre-push 훅(git-lfs 등)이 있으면 그 맨 위에 넣고 ref 목록(stdin)을 그대로 넘겨 주며,
  셸 스크립트가 아닌 훅은 건드리지 않고 안내합니다. base 원격(origin)의 기본 브랜치 push·태그·삭제·빈 원격으로의 첫 push·기본 브랜치와 공통 조상이 없는 브랜치(gh-pages 등 — PR을 열 수 없다)는 검사하지 않고,
  PATH의 `harness-team`이 없거나 `pr-check`를 모르는 구버전이면 건너뜁니다(doctor가 경고). 우회는 `git push --no-verify`.
  fork 등 origin이 아닌 원격의 기본 브랜치로 가는 push는 PR 원천이라 피처 브랜치처럼 검사합니다 — 훅이 git이 준 push 원격(`$1`)을
  `HARNESS_PUSH_REMOTE`로 넘기고, 원격 이름이나 설정된 원격 URL로 풀리지 않으면 종전대로 건너뜁니다(네트워크 호출 없음).
  push 원격을 넘기지 않는 옛 블록은 doctor가 경고하고 `harness-team sync`가 새 블록으로 바꿉니다(원문 그대로일 때만 — 손댄 블록은 지우고 sync).
  pre-push 훅이 없던 버전으로 설치한 저장소는 업그레이드 후 `harness-team sync`를 한 번 실행하세요(migrate는 pre-push 훅을 설치하지 않습니다).
- **훅 관리자(husky·lefthook 등)를 쓰면**: 관리자가 install 때 훅 파일을 다시 써서 위 블록이 지워집니다(husky는 `npm install`의
  prepare마다). 관리자 설정의 pre-push(husky라면 `.husky/pre-push`) **맨 위**에 init이 넣는 것과 같은 아래 블록을 직접 넣으세요.
  맨 `harness-team pr-check --pre-push` 한 줄은 CLI가 없거나 구버전인 팀원의 push를 전부 막고, ref 목록(stdin)을 소비해
  뒤의 명령(git-lfs 등)이 빈 입력을 받습니다. 블록은 두 경우를 모두 막습니다.
  ```sh
  # harness: PR 필수 task 문서 검사 (D11) — 우회: git push --no-verify
  if command -v harness-team >/dev/null 2>&1 && harness-team --help </dev/null 2>/dev/null | grep -q '^ *pr-check' \
    && harness_in=$(mktemp "${TMPDIR:-/tmp}/harness-pre-push.XXXXXX"); then
    cat > "$harness_in"
    HARNESS_PUSH_REMOTE="$1" harness-team pr-check --pre-push < "$harness_in" || { rm -f "$harness_in"; exit 1; }
    exec < "$harness_in"
    rm -f "$harness_in"
  fi
  ```
  doctor는 git이 읽는 pre-push 훅에 이 검사가 있는지 봅니다. 없으면 `harness-team sync`를 처방하고, `core.hooksPath`(husky 등)라면
  관리자 설정을 판정하지 않고 위 블록을 넣으라고만 안내합니다.
  관리자 설정에 검사를 넣었다면 cursor 미러는 `harness-team sync --no-hooks`로 갱신하세요. 플래그 없는 sync는 관리자가 만든 훅 파일
  맨 위에도 블록을 넣어(lefthook은 `core.hooksPath` 없이 `.git/hooks`에 씁니다) 검사가 두 번 돌고, 블록의 "CLI 없으면 건너뜀"이 관리자 설정의 정책보다 먼저 적용됩니다.
- **ship**: 준비 완료 보고 전에 같은 검사를 돌리고, 실패면 준비 완료를 선언하지 않습니다.
- **CI (선택)**: 같은 명령을 부릅니다. base 계산에 이력이 필요하므로 전체 fetch로 체크아웃합니다(GitHub Actions라면
  `actions/checkout`의 `fetch-depth: 0`). 하네스는 CI 설정 파일을 만들지 않습니다.

> `feature/` · `fix/` 같은 중간 카테고리는 사용하지 않는다 — 모든 task는 `docs/<member>/<name>/` 평탄 구조로 관리한다.

### Boundary contracts

API 응답 래핑, `camelCase`/`snake_case`, 필드명처럼 생산자와 소비자 선언을 함께 봐야 하는
불일치는 task spec의 `## Boundary contracts` 바로 아래 JSON fenced block으로 명시합니다.
선언이 없으면 기존 task는 그대로 통과하며, 선언이 있으면 Claude가 plan checkbox를 완료로
바꾸기 직전에 hook이 `harness-team boundary check`를 실행합니다. 이 검사는 LLM이 아니라
local JSON Schema를 읽는 결정론적 CLI입니다.

```json
{
  "version": 1,
  "boundaries": [
    {
      "id": "user-response",
      "producer": { "path": "contracts/server-user.json", "pointer": "/data" },
      "consumer": { "path": "contracts/web-user.json" }
    }
  ]
}
```

V1은 object schema의 `properties`, `required`, 기본 `type`만 비교합니다. consumer가 필수로
읽는 field가 producer에 없거나 producer가 required로 보장하지 않으면 실패합니다. `/data`처럼
schema instance의 object root를 가리키는 pointer와 표준 document pointer(`/properties/data`)를
모두 지원합니다. OpenAPI resolver, TypeScript type parser, runtime schema 실행은 범위 밖입니다.

기존 설치에는 `harness-team init` 재실행 또는 `harness-team migrate`로 이 기능을 추가할 수 있습니다.
`init`은 settings 템플릿을 deep-merge하고, `migrate`는 구조 마이그레이션과 별도로 위 설정 파일
조건을 만족하는 기존 설치의 hook을 보강합니다. 알려진 기본 protect hook은 한 번만 실행되도록
업그레이드하지만, 커스터마이즈한 hook group/script는 덮어쓰지 않습니다. 커스터마이즈된 group은
그대로 두고 안전한 경우 template boundary group을 추가합니다.

### Done evidence — `done` 가드의 증거 선언

`harness-team done`은 task 판정 창(meta의 `reopenedAt || firstActivatedAt` 이후 — 완료가 만료된
task는 그 만료 시각부터) 안의 증거를 결정론적으로
검사합니다. 요구 수준은 spec의 `## Done evidence` 아래 JSON으로 선언합니다:

```json
{ "version": 1, "review": "required", "verify": "required", "tests": "required" }
```

- `tests` (기본 `optional`, 이전 기본값은 `required`) — `required`면 소스가 바뀌었을 때 테스트 파일 변경을 요구하고
  기존 테스트 파일 삭제를 막습니다. `skip`은 `optional`과 같은 뜻으로 계속 받습니다.
- `review` (기본 `optional`) — `required`면 판정 창 안의 리뷰 마커를 요구 (kind는 대조하지 않음)
- `verify` (기본 `optional`, 0.20.0) — `required`면 **검증 프레이밍 kind** 마커(`-adversarial` ·
  `-testcritic` · `-shipcheck` · `-contrarian` · `-simplifier` · `-scenario` 접미사)만 증거로 인정합니다.
  검증 마커는 review 증거를 겸하지만 역은 성립하지 않습니다.
- `scenarios` (옵트인, R2 — cycle §4-1b) — 수용 기준을 Given/When/Then 시나리오로 선언하고 시나리오마다 증거
  (`test` = 테스트 이름, `cmd` = 실행 명령)를 잇습니다. 증거가 빠진 시나리오는 선언 자체가 invalid라 `done`이 막힙니다.
  `harness-team scenario check`가 각 `cmd`를 실행해 exit 0을 보고, `harness-team review <engine> --framing scenario`가
  증거가 Then을 실제로 검증하는지(+spec 밖 동작이 없는지) 채점합니다. exit 0만으로는 테스트가 실제로 돌았다는 보장이
  없어서입니다. 시나리오를 선언하면 `verify: required`는 `-scenario` kind만 셉니다.
  `cmd`는 `/bin/sh -c`로 그대로 실행되므로 `.harness/gates.json`·npm scripts와 같은 신뢰 수준입니다 — 검토하지 않은 브랜치의 spec에
  `scenario check`(나 자동 QA 루프)를 돌리지 마세요.

  ```json
  { "version": 1, "verify": "required", "scenarios": [
    { "id": "S1", "given": "로그인한 사용자", "when": "로그아웃한다", "then": "세션 쿠키가 지워진다",
      "test": "logout clears session", "cmd": "npm test -- -t 'logout clears session'" } ] }
  ```
- `reviewer` (선택) — 요건이 아니라 이 task의 리뷰 프로필 이름입니다(`.harness/reviewers.json` `profiles`). 엔진을 생략한
  `harness-team review`가 이 프로필을 씁니다. `task <name> --reviewer <profile>`이 생성 때 쓰고, 이후는 손으로 고칩니다.
  가드 판정은 바꾸지 않습니다. 이 키를 모르는 옛 CLI의 `done`은 `알 수 없는 키`로 막히므로 팀 전원이 이 버전 이상이어야 합니다.

가드는 마커의 존재·kind·시각만 읽습니다 — finding 내용의 품질 판정은 결정론 게이트 밖이며
별도 컨텍스트의 검증자와 driver의 재현·판별이 담당합니다(D6,
[루브릭 평가 가이드](docs/harness-rubric-guide.html) 참조).

`done`이 종결하면 `done:` 다음 줄에 **보장 범위**를 찍습니다 — 이번 실행에서 실제로 판정한 가드(`확인:`)와
꺼져 있거나 판정할 수 없던 것(`확인 안 함:`, 선언값 포함)을 나눠 적습니다. 테스트 실행 결과와 리뷰 내용은 언제나
`확인 안 함`입니다. 커밋 게이트도 통과하면 실행한 `gates.json` 선언과 "이 머신 환경 기준"이라는 범위를 화면에 보이는
한 줄로 알립니다. 두 줄 모두 아무것도 막지 않습니다.

### 실전 예제

```bash
# 팀원 A: 인증 리디자인 시작
$ /harness-task auth-redesign
created: docs/chad/auth-redesign/
active: chad/auth-redesign

# spec.md에 요구사항 작성 (에디터로)
$ vim docs/chad/auth-redesign/auth-redesign-spec.md

# 코드 작성 + plan.md 체크리스트 갱신
# ...

# 세션 종료
$ /harness-task done

# 다음 날 다른 task로 전환 (같은 명령으로 생성 또는 활성화)
$ /harness-task token-refresh-race
$ /harness-task list
  chad/auth-redesign
* chad/token-refresh-race
```

---

## 설치 결과물

설치되는 파일과 task 계약은 scaffold 되는 `AGENTS.md`의 **작업 프로토콜** 및 `templates/`를 확인합니다. 개인 상태 파일은 `.harness/active.json`에 보관됩니다. 관리 절의 마지막 렌더 해시를 담는 `.harness/render-state.json`도 **팀 상태이므로 반드시 commit 합니다** — 커밋하지 않으면 팀원이 clone한 뒤 첫 `init`에서 판정 근거가 없어 관리 절의 사용자 편집을 한 번 덮어씁니다. 이 파일의 `harnessVersion`은 마지막으로 `init`을 적용한 하네스 버전이고(`version`은 파일 스키마 버전), `doctor`가 실행 중인 CLI와 비교합니다. 타임스탬프는 남기지 않으므로 같은 버전으로 `init`을 다시 돌려도 diff가 생기지 않습니다.

자동으로 `.gitignore`에 추가되는 항목(`.harness/`를 통째로 무시하지 않습니다 — `cursor-mirror.json`·`render-state.json`은 팀 상태):
- `.claude/settings.local.json` (개인 권한 오버라이드)
- `.harness/active.json` (개인 활성 task 상태)
- `.harness/config.json` (개인 docs 사용자명)
- `.harness/observability/` (로컬 도구 관측 로그와 HMAC 키)
- `docs/*/*-handoff.md` (사용자 세션 진입점 `docs/<user>/<user>-handoff.md` — `active.json`을 렌더링한 워크트리 로컬 파일이라
  추적하면 병렬 PR끼리 충돌한다. task handoff `docs/<user>/<task>/<task>-handoff.md`는 깊이가 달라 계속 추적된다.
  0.44.4 이전 설치본은 이미 추적 중이므로 기본 브랜치에서 `git rm --cached docs/<user>/<user>-handoff.md` 후 커밋 1회 — `doctor`가 경고로 알린다)

Claude Code 도구 관측은 원문을 보존하지 않는 로컬 JSONL만 `.harness/observability/`에 기록합니다. 이 로그의 소비자는 `harness-team observe`(스코어카드·트립와이어)입니다.
보존 데이터·권한·회전·정리 정책은 [Hooks 레퍼런스](docs/harness-overview.html#hooks)를 참조하세요.

---

## 에이전트 파일 섹션 마커

하네스는 HTML 주석 마커로 관리 영역을 구분하며, 각 파일을 독립적으로 마커-머지합니다:

```markdown
<!-- harness:section="roles" begin -->
## AI 팀 역할 분담
...(init 재실행 시 이 블록만 갱신)...
<!-- harness:section="roles" end -->

<!-- harness:user:begin -->
이 아래 사용자 내용은 harness가 절대 수정하지 않음.
<!-- harness:user:end -->
```

관리되는 섹션:
- `AGENTS.md` (공유 코어): `principles`, `stack`, `roles`, `protocol`
- `CLAUDE.md` (얇음): 최상단 `@AGENTS.md` import + `workflow`

이 섹션들을 직접 수정하면 `/harness-init` 재실행이 **그 절을 건너뛰고 diff를 경고로 보여줍니다** —
사용자 편집을 지우지 않습니다(판정 근거: `.harness/render-state.json`). 다만 그만큼 **템플릿 개선도
그 절에는 도달하지 않으므로**, 경고에 실린 diff를 보고 직접 옮겨야 합니다. 하네스 갱신을 계속 받고
싶은 내용이라면 `<!-- harness:user -->` 블록이나 마커 밖에 두는 편이 낫습니다. begin/end 마커 중 하나만 지우면
그 파일은 병합하지 않고 경고합니다 — 예전에는 두 번째 실행에서 마커 사이의 사용자 텍스트가 지워졌습니다.

---

## 문서 (HTML)

아키텍처·워크플로우를 시각적으로 확인할 수 있는 HTML 문서입니다.  
로컬 클론 후 브라우저에서 바로 열 수 있습니다.

| 문서 | 설명 |
|---|---|
| [index.html](docs/index.html) | docs 전체 색인 — 가이드·릴리스 노트·버전별 스냅샷 |
| [harness-overview.html](docs/harness-overview.html) | 플러그인 전체 아키텍처 다이어그램 — 에이전트 연결, 명령 흐름. 소스 변경 뒤 `npm run docs:generate`로 갱신하는 생성 산출물 |
| [harness-task-guide.html](docs/harness-task-guide.html) | init 이후 개발자용 — 첫 task를 만들어 닫을 때까지의 실제 절차 |
| [harness-rubric-guide.html](docs/harness-rubric-guide.html) | 루브릭 평가(D6) 가이드 — finding 스키마, 5개 검증 프레이밍, 마커 계약과 `verify` 증거 게이트 |
| [harness-workflow-simulation.html](docs/harness-workflow-simulation.html) | task 워크플로우 시나리오 시뮬레이션 — new → done 흐름 단계별 인터랙티브 |
| [harness-workflow-diagrams.html](docs/harness-workflow-diagrams.html) | 워크플로우 전체를 5가지 mermaid 관점으로 — 플로우차트·역할 스윔레인·시퀀스·상태·gitGraph(D5 병렬). 렌더에 JS가 필요해 브라우저에서 연다 |
| [harness-workflow-schematics.html](docs/harness-workflow-schematics.html) | 같은 워크플로우의 정적 inline SVG 5단면 — 게이트·역할·시간·상태/가드·SSOT 축적. 스크립트가 없어 Obsidian 볼트에서도 렌더된다 |
| [what-changes-latest-version.html](docs/what-changes-latest-version.html) | 최신 릴리스의 변경 내용과 그 근거 |

```bash
open docs/index.html
open docs/harness-overview.html
open docs/harness-rubric-guide.html
open docs/what-changes-latest-version.html
```

---

## 개발 / 기여

```bash
git clone <this-repo>
cd harness-aijient-team-plugin

# 로컬 테스트
rm -rf /tmp/test && mkdir /tmp/test && cd /tmp/test
git init && git config user.name "test-user"
node /path/to/plugin/bin/harness-team.mjs init --yes
node /path/to/plugin/bin/harness-team.mjs task demo
node /path/to/plugin/bin/harness-team.mjs doctor
```

### 저장소 레이아웃

현재 파일 목록은 저장소 트리가 정본입니다. 명령 등록은 `commands/` 및 `.claude-plugin/plugin.json`, 구현은 `src/`, 설치 산출물은 `templates/`에서 확인합니다.

### 버전 범프 체크리스트

권장 경로는 `harness-team release <minor|patch|major>`입니다(항상 `--dry-run` 먼저) — 매니페스트 버전을 일괄 bump하고 캐시·마켓플레이스·`installed_plugins.json`까지 동기화합니다. 절차는 `MAINTAINING.md`의 **릴리스 절차**가 정본입니다.

아래는 자동화를 쓸 수 없을 때의 수동 절차입니다. 버전을 올릴 때 반드시 **4개 파일** 모두 갱신하고, 로컬 캐시까지 동기화해야 합니다.

```bash
VERSION="0.x.0"

# 1. package.json
sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" package.json

# 2. .claude-plugin/plugin.json  (플러그인 메타)
sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" .claude-plugin/plugin.json

# 3. .claude-plugin/marketplace.json  ← 자주 누락! /plugin 목록에 표시되는 버전
sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" .claude-plugin/marketplace.json

# 4. .codex-plugin/plugin.json  ← Codex 플러그인 목록에 표시되는 버전
sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" .codex-plugin/plugin.json

# 5. 커밋
git add package.json .claude-plugin/plugin.json .claude-plugin/marketplace.json .codex-plugin/plugin.json
git commit -m "chore(plugin): plugin.json 버전 $VERSION + 신규 커맨드 추가"
git commit -m "chore(release): 버전 $VERSION으로 범프"  # 또는 한 커밋으로 합치기

# 6. 로컬 플러그인 캐시 동기화
CACHE=~/.claude/plugins/cache/harness-aijient-team-marketplace/harness-aijient-team/$VERSION
mkdir -p "$CACHE"
rsync -a \
  --exclude='.git' --exclude='.claude-plugin' --exclude='docs/superpowers' \
  --exclude='node_modules' --exclude='.harness' \
  ./ "$CACHE/"

# 7. marketplace 경로에도 반영
cp .claude-plugin/marketplace.json \
   ~/.claude/plugins/marketplaces/harness-aijient-team-marketplace/.claude-plugin/marketplace.json
rsync -a \
  --exclude='.git' --exclude='.claude-plugin' --exclude='docs/superpowers' \
  --exclude='node_modules' --exclude='.harness' \
  ./ ~/.claude/plugins/marketplaces/harness-aijient-team-marketplace/
```

**확인 포인트:**

| 파일 | 역할 | 누락 시 증상 |
|---|---|---|
| `package.json` | npm 버전 | `npm info`에서 구버전 |
| `.claude-plugin/plugin.json` | 플러그인 로드 메타 | 슬래시 명령 누락 가능 |
| `.claude-plugin/marketplace.json` | `/plugin` 목록 표시 버전 | **`/plugin`에서 구버전 표시** |
| `.codex-plugin/plugin.json` | Codex 플러그인 로드 메타 | Codex에서 구버전/skill 누락 가능 |
| 로컬 캐시 rsync | 실행 코드 반영 | 새 명령어가 실제 구버전 코드로 실행됨 |

> `/reload-plugins` 후에도 구버전이 보이면 `marketplace.json`의 **자기 항목**(`plugins` 중
> `name`이 `harness-aijient-team`인 항목)의 `version`을 확인합니다. 같은 배열의 동반 플러그인
> 항목은 버전을 갖지 않습니다.

### 요구사항

[사전 준비](#사전-준비) 참조 — 상세는 [docs/prerequisites.md](./docs/prerequisites.md).

---

## 변경 이력

버전별 변경 이력의 정본은 [CHANGELOG.md](./CHANGELOG.md)입니다 (Keep a Changelog 형식).
각 릴리스에서 **무엇이 왜** 바뀌었는지는
[docs/what-changes-latest-version.html](docs/what-changes-latest-version.html)
(최신본)과 `docs/what-changes-<버전>.html` 스냅샷이 사람이 검토한 근거와 함께 설명합니다.

---

## 라이선스

MIT
