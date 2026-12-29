---
description: "엔진 중립 read-only 외부 리뷰(codex·claude·custom)를 로컬 git 상태에 실행하고 결과를 활성 task의 artifact 'Reviews' 절에 기록"
phase: Workflow
argument-hint: '[codex|claude|custom] [--model <id>] [--base <ref>] [--propose] [focus ...]'
---

이 명령은 AGENTS.md 리뷰 프로토콜의 실행 절차를 하네스가 직접 소유한다.
리뷰어(별도 프로세스·별도 컨텍스트)와 작성자(현재 세션)의 분리가 이 명령의 존재 이유다.
**엔진과 절차는 직교한다** — 절차(scope 결정 → 실행 → 발견 검증 → 기록 → 보고)는 아래에
한 번만 정의되고, 엔진 차이는 "엔진 runner 표"의 한 줄뿐이다.

핵심 제약:

- **review-only.** 이 명령 안에서 발견 사항을 고치지 않는다. 수정은 리뷰 보고 후
  사용자 지시로 별도 진행한다.
- **기록 없는 리뷰는 안 한 것이다** (AGENTS.md 리뷰 프로토콜). 결과는 반드시 활성
  task의 artifact에 남긴다.

Raw slash-command 인수:
`$ARGUMENTS`

인수 해석: 첫 토큰이 `codex`·`claude`·`custom`이면 엔진으로 소비한다.
`--model <id>`는 그 엔진의 모델(`codex`·`claude`만), `--base <ref>`는 브랜치 리뷰의 기준 ref, 나머지 토큰은 리뷰 focus 문구로
공용 리뷰 프롬프트 끝에 그대로 전달한다.

## 실행 절차

1. **엔진 결정** — 우선순위는 ① 엔진 인자(+ `--model`) ② task 프로필 ③ 개인 설정 ④ `reviewers.json` `default` ⑤ 공식 기본 claude/opus다.
   - **① 엔진 인자**가 있으면 그 엔진을 쓰고 프로필은 읽지도 검사하지도 않는다(완전 명시). `--model <id>`는 이 엔진에 붙는다 —
     `codex`·`claude`에서만 쓰고, `custom`과 함께면 거부한다(셸 템플릿에 실을 자리가 없다). 엔진 인자 없이 `--model`만 주면 거부한다 —
     모델 id는 벤더마다 달라 설정·프로필이 고른 엔진에 붙이지 않는다. 값은 엔진 CLI의 argv 한 칸으로 가므로 빈 값·공백·제어문자·
     선행 `-`를 실행 전에 거부한다(argv 주입 방지). `codex`·`claude`는 `command -v <cli>`로
     존재를 확인하고, 없으면 설치 명령을 단정해 안내하지 말고(#17의 404 안내 결함 재발 방지)
     해당 CLI의 설치·인증 상태를 공식 문서로 확인하도록 안내하고 종료한다.
     `custom`의 preflight는 CLI probe가 아니라 설정이다 — `.harness/reviewers.json`을 읽어
     `custom.command` 키를 확인하고, 그 템플릿의 **첫 토큰**을 `command -v`로 확인한다.
     둘 중 하나라도 없으면 아래 custom 절의 스키마로 안내하고 종료한다.
   - **② task 프로필** — 엔진 인자가 없으면 활성 task spec의 `## Done evidence` JSON `"reviewer": "<profile>"`을 본다
     (`harness-team task <name> --reviewer <profile>`이 생성 때 쓴다 — harness-task 명령 문서). 아래 custom 절 스키마의
     `profiles`에서 `{engine, model}`을 찾는다.
   - **③ 개인 설정** — `.harness/config.json`의 `"reviewer"`(gitignore — 팀원마다 다르다). `harness-team config set reviewer <값>`으로
     둔다. 값은 `profiles`의 이름이 먼저이고, 없으면 엔진 이름(`codex`·`claude`·`custom`)이다(`claude`는 opus).
     파일은 작업 트리마다 따로다 — 새 git worktree에서는 다시 설정해야 한다(없으면 다음 순위로 간다 — 실행 전 확인에서 보인다).
   - **④ `default`** — `.harness/reviewers.json`의 `"default"` 프로필(팀 공유).
     ②·③·④는 사람이 고른 것이라 **조용히 아래로 내려가지 않는다** — 프로필이 없거나, 그 엔진이 PATH에 없거나, `reviewers.json`·
     `config.json`·Done evidence가 깨졌으면 error로 멈춘다(엔진 인자와 같은 규칙). 막히면 엔진을 위치 인자로 명시한다 — ①은 프로필을 보지 않는다.
   - **⑤ 공식 기본 리뷰어: claude · opus** — 아무것도 고르지 않았으면 별도 프로세스의 claude다. 다른 CLI는 설치돼 있어도 자동으로
     고르지 않는다(설치돼 있어도 계정·모델 문제로 실행이 실패할 수 있다). codex를 쓰려면 `harness-team config set reviewer codex`.
     Gemini는 하네스 멤버가 아니다(플러그인 저장소 `docs/decisions.md` D7) — 필요하면 `custom`으로 등록한다. `custom.command`는
     팀 공유 `reviewers.json`에 저장소당 하나다.
   - PATH 확인은 설치 여부만 본다. 인증·모델 접근은 실행해 봐야 안다 — 실패 처리는 아래 "실행 전 확인".

   **실행 전 확인 (필수)** — 리뷰는 사용자에게 묻고 돌린다. 기본값(claude)이어도 마찬가지다. CLI는 비대화형으로 실행되므로
   스스로 묻지 않는다 — 이 확인은 명령을 따르는 에이전트의 몫이다.

   1. `harness-team review --propose --json`(`--model` 없이)으로 제안 리뷰어를 받는다. 엔진을 실행하지 않고 아무것도 기록하지 않는다.
      사용자가 이번 요청에 엔진을 이미 적었으면(`/harness-review codex`) 그것이 답이다 — 다시 묻지 않는다.
   2. `AskUserQuestion`으로 "<엔진 · 모델>로 리뷰를 돌릴까요?"를 묻는다. 선택지: 제안대로 · `available`의 다른 엔진 · 리뷰하지 않음.
   3. 동의한 리뷰어를 위치 인자로 실행한다(제안대로면 `proposal.command`, framing·scope 등 다른 인수는 그대로 붙인다).
   4. 실행이 실패하면 claude · opus로 대신 돌릴지 **다시 묻는다**. 동의 없이 바꿔 돌리지 않는다.

   `/harness-loop` 같은 자동 작업은 **시작할 때 한 번만** 묻고(실패 시 claude 대체 동의 포함) 중간에는 멈추지 않는다.
   물을 수 없는 세션이면 돌리지 않고 `리뷰: 미실행 (확인 못 함)`으로 보고한다.

2. **Scope 결정** — `git status --short`가 dirty면 `worktree` scope다 — base와의 **merge-base 대비 작업 트리 전체**
   (merge-base 이후 커밋 + 미커밋 + untracked)가 리뷰 대상이다.
   단 **하네스가 스스로 쓴 활성 task의 기록 파일**은 dirty로 세지 않는다 — 구 저장소가 아직 추적하는
   `<user>-handoff.md`(`done` 가드도 뺀다)와, 이 명령이 성공마다 쓰는
   `<name>-artifact.md`·`<name>-meta.json`이다. 세면 리뷰가 구현 diff 대신 그 기록만 보고, 커밋 없이 이어 돌린
   두 번째 리뷰(R2 → R3)가 첫 리뷰의 기록만 보게 된다. artifact를 손으로만 고친 상태도 diff로 간다 — diff는 커밋된 코드를 본다.
   바뀐 것이 그 파일들뿐이면 clean으로 본다. clean이면 base 대비 브랜치 diff를 리뷰한다. base는 두 scope가 같은 규칙으로 정한다 — `--base <ref>` 인수가 있으면 그 값,
   없으면 **원격 기본 브랜치**를 찾는다: `origin/HEAD`가 가리키는 것 → `origin/main` → `origin/master`,
   **실재하는 것만** 채택한다(`origin/HEAD`는 삭제된 브랜치를 가리킨 채 남아 있을 수 있다).
   추론한 base는 `refs/remotes/origin/<branch>` 전체 이름으로 나온다 — 짧은 `origin/main`은 같은 이름의
   로컬 브랜치로 먼저 풀리기 때문이다. 그 값을 그대로 쓴다(리뷰어의 `git diff`도 같은 base를 받는다).

   폴백 규칙이 두 갈래인 이유가 중요하다. **로컬 `main`은 origin이 아예 없을 때만 base가 된다.**
   origin이 있는데 기본 브랜치를 못 찾았다면 로컬 브랜치로 때우지 않고 **에러로 멈춘다** — 기본
   브랜치가 `master`·`develop`인 저장소에서 낡은 로컬 `main`을 base로 잡으면 엉뚱한 diff를 **조용히**
   리뷰하게 되고, 그 실패는 눈에 보이지 않는다. 그때는 `--base <ref>`를 주거나
   `git remote set-head origin -a`로 `origin/HEAD`를 설정한다.

   diff가 비어 있으면 리뷰할 것이 없다고 보고하고 종료한다.

   **worktree의 기준점은 merge-base다** — `git merge-base <base> HEAD`. base tip이 아니라 갈라진 점이어야 분기 이후 base 쪽 변경을
   끌고 오지 않는다(diff의 `<base>...HEAD`와 같은 점). 미커밋만 보던 예전 worktree는 커밋한 구현을 놓친 채 증거로 기록됐다.
   기본 브랜치 위에서 origin과 같으면 merge-base가 HEAD라 대상은 종전과 같고(미커밋만), 미푸시 커밋이 있으면 그것도 들어간다.
   미커밋만 리뷰하고 싶으면 `--base HEAD`를 준다. base나 merge-base를 판정하지 못하면(origin 기본 브랜치 없음·unborn HEAD·비-git)
   worktree는 **실패하지 않고 미커밋만으로 내려간다** — 대신 출력에 커밋된 변경이 빠졌다고 경고하고 기록에 `base: null`을 남긴다.
   diff와 달리 error로 멈추지 않는 이유는 worktree 리뷰가 원래 어떤 저장소에서도 실패하지 않았기 때문이다. 사람이 준 `--base`가
   틀린 것은 둘 다 error다 — 엉뚱한 기준을 조용히 기록하지 않는다.

   이 판정만 따로 필요하면(예: `/harness-ship` 2단계) `harness-team scope --json`이 같은 규칙으로
   `{scope, base, tip}`을 돌려준다 — 판정을 손으로 다시 실행하지 않는다.

3. **실행** — `harness-team review [엔진] [--model <id>] [--base <ref>] [focus ...]`를 실행한다. CLI가 1·2단계를
   같은 규칙으로 다시 판정하고(엔진 인자·`--model`·`--base`·focus를 그대로 넘긴다), 아래 "엔진 runner 표"의
   해당 행으로 공용 리뷰 프롬프트를 돌린 뒤, **성공(exit 0)한 실행만** 5단계의 기록을 남긴다.
   실패(exit ≠ 0·엔진 미가용)는 아무것도 기록하지 않고 error 패킷을 낸다 — 실패한 실행은 증거가
   아니다. 규모가 작으면(대략 파일 1~2개) 포그라운드, 그 외에는 Bash 백그라운드로 실행한다.
   엔진 CLI를 손으로 직접 돌리는 것은 금지가 아니지만 **가드에 보이지 않는다**.

   공용 리뷰 프롬프트 (엔진 무관 — `<...>`만 채운다. 정본은 이 블록이고 `src/commands/review.mjs`의
   상수는 pin 테스트가 동기화한다):

   ```text
   You are performing an independent read-only code review of this repository.
   Scope: <working tree changes | diff against <base>>. Inspect the changes yourself with git (git status, git diff).
   Do not modify anything. Report findings ranked by severity (P1 blocking / P2 should-fix / P3 nit),
   each with file:line and a one-line rationale, then a final verdict.
   If nothing significant is found, say so explicitly. <focus arguments, if any>
   ```

   scope 자리의 채움(모든 git 대상 프레이밍 공통): diff는 `diff against <base> — the commits since <mergeBase>, the merge base with <base> (git diff <mergeBase> HEAD)`(merge-base를 못 잡으면 `diff against <base>`), worktree는
   `working tree changes since <mergeBase>, the merge base with <base> — committed and uncommitted, including untracked files (git diff <mergeBase>; git status)`,
   내려간 worktree는 `working tree changes`. merge-base는 CLI가 계산한 sha로 준다 — ref만 주면 리뷰어가 `git diff <base>`(tip 비교)로 틀리기 쉽다.

4. **발견 검증** — 리뷰어의 지적은 주장이지 사실이 아니다. 각 발견을 코드에서 직접
   재현·대조해 **진짜 결함 / 오탐**을 판별한 뒤 보고한다. 검증 없이 지적을 그대로
   반영하거나 기각하지 않는다.

5. **기록** — 기록의 기계 판독 부분은 3단계의 CLI가 이미 남겼다. 성공한 실행마다 두 곳에 쓴다:

   - **`<name>-meta.json`의 `reviews[]`** — `{ kind, engine, model, scope, base, mergeBase, tip, at, exitCode, outputBytes }`.
     harness 소유 기계 상태이며 `verify: required` 가드의 **정본**이다. 손으로 고치지 않는다.
     `base`·`mergeBase`는 git scope(worktree·diff)일 때 **둘 다** 남는다 — `mergeBase`..`tip`(+ worktree면 그 시점 미커밋)이
     리뷰 범위의 사후 증명이다(base ref는 움직이고 머지 뒤 merge-base는 다시 계산할 수 없다). worktree 해석: 두 값이 있으면
     merge-base 이후 커밋 + 미커밋, 둘 다 `null`이면 내려간 실행(미커밋만), **두 키가 없으면** 이 규칙 이전의 기록(미커밋만)이다.
     과거 기록도 증거 자격은 그대로다 — 가드는 scope를 보지 않고, 소급하지 않는다.
     `model`은 실행에 넘긴 모델 id이고, `null`이면 모델을 고르지 않은 실행(엔진 기본 모델, `custom` 포함)이다 — **키가 없으면** 이 필드 이전의
     기록이다(`null`이지 생략이 아니다). kind에는 들어가지 않는다 — kind는 엔진과 프레이밍만이고 verify 판정도 그대로다.
     실행 기록(측정용, 가드는 읽지 않는다): `durationMs`(모든 엔진, 엔진 실행 시간)와 claude 엔진의 `sessionId`·`costUsd`
     (`--output-format json` 결과의 `session_id`·`total_cost_usd` — 값이 있을 때만). `costUsd`는 CLI의 클라이언트 측 추정치이지 청구액이 아니다.
     세 키가 없으면 이 필드 이전의 기록이다. `outputBytes`와 artifact 본문은 JSON 봉투가 아니라 리뷰 본문(`result`)을 센다.
   - **artifact `## Reviews`** — `### <at> — <kind> (harness-team review)` 헤딩, 엔진·모델(`null`이면 `default`)·scope·base·mergeBase·tip·크기 한 줄,
     엔진 출력(상한 초과분은 잘라내고 잘랐다고 표기), 그리고 종전 형식의 마커 한 줄:

   ```text
   <!-- harness:review kind=<engine> scope=<worktree|diff> tip=<HEAD sha|none> at=<ISO8601 UTC> -->
   ```

   에이전트가 쓰는 것은 그 블록 **아래의 산문**이다 — 4단계 판별 결과(진짜 결함/오탐)와 조치,
   실패 뒤 동의를 받아 다른 엔진으로 돌렸다면(예: codex 실패로 claude 실행) 건너뛴 엔진과 사유.
   **마커를 손으로 쓰지 않는다.** 손으로 쓴 마커는 `review: required`에는 종전대로 보이지만,
   `reviews` 키가 있는 meta에서 `verify: required`는 `meta.reviews`만 세므로 검증 증거가 되지 않는다.
   활성 task가 없으면 CLI가 실행 전에 거부한다 — 기록할 곳이 없는 리뷰를 돌리지 않는다.

   `kind`는 실행 엔진과 검증 프레이밍을 식별한다 — 이 문서의 기본 리뷰 프레이밍에서는
   엔진 이름 그대로(`codex`·`claude`·`custom`), 다른 프레이밍에서는 아래 접미사
   형태가 유효한 kind 값이다. `scope`는 리뷰 대상이다 — 이 문서의 절차에서는 2단계에서
   결정된 값(`worktree`|`diff`)이고, 리뷰 대상이 다른 프레이밍은 자기 대상 값(예: 페르소나
   외부 엔진 모드의 `task-docs`)이 유효한 scope 값이다(가드는 scope 값도 목록 대조하지
   않는다). `tip`은 리뷰 시점의 `git rev-parse HEAD`(커밋이 없으면 `none`), `at`은 리뷰
   완료 시각이다. 마커 없는 기록은 가드에 보이지 않는다 — 마커는 줄 맨 앞에
   단독으로 있고 코드 fence 밖이어야 센다(리뷰 출력에 인용된 마커는 기록이 아니다).

   이 절차를 재사용하는 다른 검증 프레이밍(D6 적대적 검증)은 `kind=<engine>-<프레이밍>`
   접미사로 구분한다 — `<engine>-adversarial`(harness-adversarial-review),
   `<engine>-testcritic`(테스트 3형제 6단계 검증자 인계), `<engine>-shipcheck`(ship
   정합 검증), `<engine>-contrarian`·`<engine>-simplifier`(페르소나 외부 엔진 모드 —
   대상이 diff가 아니라 활성 task의 spec/plan 문서라 `scope=task-docs`로 남긴다),
   `<engine>-scenario`(R2 시나리오 대조 — 아래 "R2 시나리오 대조" 절).
   가드의 대조 규칙은 증거 키에 따라 다르다 — `review: required`는 kind를 목록 대조하지
   않아 어떤 kind든(meta 항목이든 artifact 마커든) 인정하지만, `verify: required`는 kind가
   **위 접미사 열거로 끝나는 항목만** 검증 증거로 센다(이 열거가 verify kind allowlist의
   정본이고, `src/commands/task.mjs`의 상수는 pin 테스트로 동기화된다). `--framing`도 이 열거
   밖의 접미사를 거부한다. 검증 증거는 review 증거를 겸하지만 역은 성립하지 않는다.
   프레이밍 프롬프트의 정본은 `src/commands/review-prompts.mjs`의 템플릿 8종(접미사 6 + testcritic
   루브릭 `unit`·`component`·`integration`)이고, 각 프레이밍 커맨드 문서의 `harness:prompt` 주석
   마커 다음 text 블록이 미러다(pin 테스트). 프레이밍 커맨드는
   `harness-team review <engine> --framing <접미사> [--rubric <루브릭>] [focus ...]`로 호출한다 —
   kind 조립·템플릿 채우기(scope·활성 task 경로·focus)는 CLI가 한다. contrarian·simplifier는 scope가
   `task-docs`로 고정된다(다른 값은 거부). `--prompt-file`은 템플릿 대신 다른 프롬프트를 쓸 때의
   override이며 kind는 그대로 `--framing`에서 온다.

   **구 task 호환.** `reviews` 키가 없는 meta(이 변경 이전에 만든 task)는 종전대로 artifact 마커로
   판정하고, CLI도 그 task에는 **키를 만들지 않는다** — artifact 마커만 남긴다(그 마커가 종전 증거다).
   소급하지 않는다 — 이미 있던 증거를 무효로 만들면 가드가 `--force` 훈련기가 된다.

   옮기고 싶으면 **명시적 경로 하나**가 있다: `harness-team migrate --adopt-reviews`. 열린 구 task(기본 브랜치에서
   마지막 재개 이후 종결된 task는 가드를 다시 지나지 않으므로 뺀다)를 훑어 "채택하면 증거에서 빠지는 검증 마커 N개"를 가드와 같은 파서·같은 판정 창으로 세어 보여주고,
   확인을 받은 뒤에만 meta에 `reviews: []`를 넣는다. 플래그 없이는 안내 한 줄만 내고 아무것도 바꾸지
   않으며, `--yes` 단독으로도 채택하지 않는다(다른 migrate 단계와 달리 이 단계는 증거를 잃는다).
   `review`가 부수효과로 키를 만들지 않는 규칙은 그대로다 — 채택은 사용자가 고르는 별도 조작이다.
   같은 task에 리뷰를 **동시에** 두 번 돌리지 않는다 — meta 쓰기는 다른 meta 쓰기(`done`·`task`)와
   같이 잠금 없는 read-modify-write라 D4(단일 스레드)가 전제다.

6. **보고** — 사용자에게 실행 엔진, 심각도순 발견 목록과 판별 결과를 전달한다.
   수정 제안이 있으면 제안까지만 하고 멈춘다.

## 엔진 runner 표

이 표가 정본이고 `harness-team review`가 그대로 구현한다(`src/commands/review.mjs`의 `engineArgv` — pin 테스트가 아래 행과 대조한다).
행을 바꾸면 코드도 바꾼다. 모델(`--model <id>` 또는 프로필 `model`)이 없으면 첫 행, 있으면 둘째 행이다 — 모델을 고르지 않은 실행의
argv는 모델 기능 이전과 같다.

### codex

```bash
codex exec --sandbox read-only "<공용 리뷰 프롬프트>" < /dev/null
codex exec --sandbox read-only -m <id> "<공용 리뷰 프롬프트>" < /dev/null
```

> **`< /dev/null` 은 생략하지 말 것.** `codex exec` 는 프롬프트를 인자로 받고도 stdin 이
> 열려 있으면 추가 입력을 기다리며 무한 blocking 된다. 출력 파일에
> `Reading additional input from stdin...` 한 줄만 남고 CPU 는 거의 0인 채 멈춘다.
> 백그라운드로 돌리면 수십 분을 통째로 날린다.

### claude

```bash
claude -p --permission-mode plan --output-format json "<공용 리뷰 프롬프트>"
claude -p --permission-mode plan --output-format json --model <id> "<공용 리뷰 프롬프트>"
```

`plan` 모드가 read-only를 강제한다 — 쓰기 도구는 차단되고 read-only git 명령은 프롬프트 없이 실행된다.
claude 엔진에는 CLI가 템플릿 프롬프트 앞에 세션 사실 한 줄(`CLAUDE_REVIEW_SESSION_FACTS` — 승인이 필요한 명령은
쓸 수 없으니 검증하지 못한 것을 판정에 적고, artifact 기록은 CLI 몫)을 붙인다. `--prompt-file`로 준 프롬프트와
codex·custom 엔진에는 붙이지 않는다.
`--output-format json`은 실행 비용·세션을 기록하기 위해서다 — CLI가 `result`를 리뷰 본문으로 꺼내 artifact에 넣고, JSON이 아니면
stdout을 그대로 쓴다. JSON의 `is_error`가 `true`면 exit 0이어도 실패로 보고 기록하지 않는다. 실패(모든 엔진의 exit≠0 포함)의
오류 패킷에는 stdout(본문) 꼬리도 함께 싣는다 — 아래 인증 실패처럼 원인은 stdout에 찍힌다.

> **인증은 환경에 따라 다르다(실측).** 원격 컨테이너 세션에서는 부모 세션의 인증을 **상속했다**
> (2026-08-21·2026-09-10; 0.37.0 dogfood 리뷰가 그 경로로 돌았다). 데스크톱 앱 세션에서는 **상속하지 않는다** —
> 2026-09-12 실측에서 자식이 `Failed to authenticate: OAuth session expired and could not be refreshed`를
> stdout에 내고 **exit 1**로 끝났다. 그래서 `harness-team review claude`는 그 실행을 **증거로 기록하지 않는다**
> (실패한 실행은 아무것도 쓰지 않는다는 규칙이 이 경우를 이미 덮는다).
> 상속되지 않는 환경에서는 codex 엔진을 쓰거나, `claude setup-token`으로 받은 토큰을
> `CLAUDE_CODE_OAUTH_TOKEN`으로 넘겨 실행한다.

> **한계 명시:** claude 엔진은 **컨텍스트 분리만** 제공한다 — 작성 세션의 sunk-cost
> 편향은 제거되지만, 같은 모델의 맹점은 공유한다(vendor 분리 없음). codex를
> 쓸 수 없는 환경에서도 돌아가서 공식 기본이다. vendor 분리가 필요하면 개인 설정·프로필로 codex를 고른다.

### custom

`.harness/reviewers.json`(커밋 가능한 팀 공유 설정 — `active.json`·`config.json`과 달리
gitignore 대상이 아니다)에서 커맨드 템플릿을 읽어 `{prompt}`를 공용 리뷰 프롬프트로
치환해 실행한다:

```json
{
  "custom": {
    "command": "mycli review --readonly {prompt}"
  }
}
```

**치환 계약**: `{prompt}`는 **POSIX 단일 인용 리터럴 하나**로 치환한다 — 프롬프트 전체를
`'...'`로 감싸고 내부의 `'`는 `'\''`로 이스케이프한다. 따라서 템플릿의 `{prompt}`는 **공백으로
둘러싸인 독립 토큰**이어야 한다 — `echo '{prompt}'`처럼 자기 따옴표 안에 넣으면 그 따옴표가 치환
결과의 첫 `'`와 짝을 이뤄 프롬프트 내용이 인용 밖으로 나온다(셸 명령이 된다). CLI는 이 자리를
검사해 실행 전에 거부한다. focus 문구에 셸 문법이 섞여 있어도
명령이 아닌 **데이터**로 전달되어야 한다(다른 엔진들이 프롬프트를 단일 인용 인자로 받는
것과 같은 계약). 치환 결과 외의 문자열을 템플릿에 추가·해석하지 않는다.

파일 또는 `custom.command` 키가 없으면 **실패시키지 말고** 위 스키마로 설정하도록
안내하고 종료한다. 커스텀 리뷰어도 read-only여야 한다 — 쓰기 가능한 커맨드를
등록하는 것은 사용자 책임이지만, 안내 시 read-only 요건을 명시한다.

### 리뷰 프로필 — `profiles`·`default`

같은 파일에 이름 붙은 `{engine, model}` 프로필과 팀 기본값을 둔다. `custom` 키와 공존한다:

```json
{
  "custom": { "command": "mycli review --readonly {prompt}" },
  "profiles": {
    "deep": { "engine": "codex", "model": "<id>" },
    "fast": { "engine": "claude", "model": "<id>" },
    "mine": { "engine": "custom" }
  },
  "default": "deep"
}
```

- `engine`은 `codex`·`claude`·`custom` 중 하나, `model`은 선택이다(없으면 엔진 기본 모델). `custom` 프로필은 `model`을 갖지 않는다 —
  실행은 위 `custom.command`다. 프로필 안의 키는 `engine`·`model`뿐이다(오타가 조용히 엔진 기본 모델로 도는 것을 막는다).
  `model` 값은 `--model`과 같은 규칙으로 검사한다.
- `default`는 `profiles`에 있는 이름이다. 최상위의 다른 키는 검사하지 않는다.
- 스키마 검사는 프로필을 고르는 경로(엔진 인자 생략)와 `task --reviewer`에서만 한다 — 깨져 있으면 실행 전에 error 패킷이다.
  엔진 인자를 준 실행은 이 키들을 보지 않는다.
- kind에는 프로필이 들어가지 않는다 — 어떤 모델로 돌았는지는 5단계의 `model` 필드가 남긴다.
- **신뢰 수준**: `custom` 프로필이 task·`default`로 골리면 엔진을 생략한 `review`(loop QA 6·7 포함)도 `custom.command`를 `sh -c`로 실행한다.
  `reviewers.json`·spec은 브랜치에 실려 오므로 `.harness/gates.json`·npm scripts·scenario `cmd`와 같은 신뢰 수준이다 —
  검토하지 않은 브랜치에서는 엔진을 위치 인자(`codex`·`claude`)로 명시해 돌린다.

## R2 시나리오 대조 — `--framing scenario`

spec의 `## Done evidence`에 `scenarios`(Given/When/Then + 증거 `test`·`cmd`)를 선언한 task의 R2
판정이다(`docs/harness-cycle.md` §4-1b). 4행 중 기계 2행은 `harness-team scenario check`가 판정한다 —
모든 시나리오에 증거가 연결됐는지(선언 파서), 증거 명령이 exit 0인지. **exit 0은 필요조건일 뿐이다**:
이름 필터가 아무 테스트도 고르지 못해도 러너는 exit 0을 낼 수 있다. 그래서 루브릭 2행은 별도 컨텍스트의
read-only 검증자가 채점한다 — `harness-team review <engine> --framing scenario [focus ...]`. 대상은
기본 리뷰와 같은 git scope(2단계)이고, 엔진 결정·기록·발견 검증은 이 문서의 절차 그대로다.
시나리오를 선언한 task에서 `verify: required`는 `-scenario` kind만 검증 증거로 센다.
프롬프트는 아래 블록이다 — 정본은 `src/commands/review-prompts.mjs`의 `scenario` 템플릿이고 이 블록은
미러다(pin 테스트가 동기화).

<!-- harness:prompt framing=scenario -->
```text
You are an independent read-only verifier checking that this change proves its spec scenarios — R2 rubric rows (D6).
Scope: <working tree changes | diff against <base>>. Inspect the changes yourself with git (git status, git diff).
Read these files first: <spec path> (the `scenarios` array under `## Done evidence`) and <artifact path>. Do not modify anything.
Score each rubric row below as one finding: id · 항목 · 심각도(BLOCKER/MAJOR/MINOR) · 판정(pass/fail/na) · 근거.
The machine rows (every scenario has evidence, every evidence command exits 0) belong to `harness-team scenario check` — do not re-judge them.
근거는 테스트 코드·diff·기록된 실행 출력 인용이어야 하고, 증거 없는 항목은 pass가 아니라 na다.
exit 0만으로는 pass가 아니다 — 이름 필터가 아무 테스트도 고르지 못해도 exit 0이 나고 요약의 통과 개수도 파일 단위로 1이 찍힐 수 있다. 실행 출력에 그 테스트의 이름이 나와야 한다.
E1 [BLOCKER] 각 시나리오의 증거(test·cmd)가 그 Then을 실제로 검증한다 — cmd가 그 테스트를 실제로 실행하고, 테스트가 Then의 결과를 assert해 Then을 깨뜨리는 변이에서 실패한다 (fail이면 시나리오 id를 근거에 적는다)
E2 [MAJOR] spec 밖 동작이 diff에 없다 — 어떤 시나리오·요구사항에도 대응하지 않는 동작 변경이 없다 (있으면 문서에 사유 기록)
End with a verdict that lists every fail. <focus arguments, if any>
```

## 예시

```bash
# 엔진 자동 (task 프로필 → 개인 설정 → default → claude/opus) — 실행 전에 묻는다
/harness-review

# claude-only 머신에서 명시 호출, origin/develop 대비 브랜치 리뷰
/harness-review claude --base origin/develop

# 엔진과 모델을 명시 (프로필 무시)
/harness-review codex --model <id>

# codex로 보안 focus 리뷰
/harness-review codex security and input validation
```

적대적 프레이밍(설계 결정·가정에 대한 반박 시도)이 필요하면
`harness-adversarial-review`를 사용한다 — 엔진 표와 절차는 이 문서를 그대로 쓰고
리뷰 프롬프트만 교체된다.
