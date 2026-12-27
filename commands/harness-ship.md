---
description: PR/MR 직전 spec·plan·artifact를 최종 갱신하고 다이어그램(옵트인)까지 정리한 뒤 준비 완료 상태를 보고
phase: Workflow
argument-hint: '[--base <ref>] [--no-diagram]'
---

이 명령은 PR/MR을 **열기 직전**에 실행한다. 리뷰어가 문서를 실제로 읽는 시점은 PR인데,
그때까지 spec·plan·artifact가 코드 현실과 맞는다는 보장이 없다. ship은 그 간격을 닫고
**"PR/MR 준비 완료" 상태를 보고**하는 단계다.

핵심 제약:

- **PR/MR을 만들지 않는다.** 이 명령은 준비 완료 보고에서 멈춘다. 실제 브랜치 푸시와
  PR/MR 생성은 사용자 지시로 별도 진행한다.
- **`harness-team done`을 대체하지 않는다.** done은 종결 가드 검증이고 ship은 PR 직전 문서
  정합 단계다. 이 명령 안에서 done을 실행하지 않는다 — 끝에 종결 순서만 안내한다(아래 보고 형식).
- **문서만 고친다.** ship 중에 발견한 코드 결함은 보고만 하고, 수정은 사용자 지시로 별도 진행한다.
- **코드 리뷰는 권장이고, 없으면 반드시 알린다.** 리뷰 기록이 없으면 ship 앞에서 리뷰를 먼저 권한다 —
  사용자가 건너뛰면 막지 않고 보고에 '미실행'을 남긴다(아래 2번 리뷰 확인).
- **다이어그램은 옵트인이고 하드 의존이 아니다.** 도구가 없으면 실패시키지 말고 건너뛴 뒤
  artifact에 '미실행'을 기록한다(아래 6번).

Raw slash-command 인수:
`$ARGUMENTS`

인수 해석: `--base <ref>`는 브랜치 diff의 기준 ref, `--no-diagram`은 6번의 질문 없이
다이어그램 단계를 건너뛴다. 나머지 토큰은 이번 ship에서 특히 확인할 focus 문구로 취급한다.

## 실행 절차

1. **활성 task 확인** — `.harness/active.json`의 활성 task와 그 디렉터리
   `docs/<user>/<name>/`를 확인한다. 활성 task가 없으면 갱신할 문서가 없다는 사실을
   사용자에게 보고하고 종료한다(임의로 task를 만들지 않는다).

2. **Scope 파악** — scope와 base 판정은 CLI가 한다. 사다리를 손으로 실행하지 않는다:

   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/bin/harness-team.mjs" scope --json [--base <ref>]
   ```

   - 판정 규칙의 정본은 `commands/harness-review.md` 2단계다 — 이 문서에 다시 적지 않는다.
   - `status: "warning"`(diff 비어 있음)이면 ship할 것이 없다고 보고하고 종료한다.
   - `status: "error"`면 `next_actions`를 따르고, 판정하지 못한 base로 진행하지 않는다.
   - 출력의 `base`를 7단계 검증에 그대로 넘긴다 — 여기서 정한 기준과 검증자가 보는 기준을 맞춘다.

   그다음 그 scope의 변경을 실제로 읽는다. `worktree`면 출력의 `mergeBase`(base와 갈라진 점) 이후 커밋 + 미커밋 + untracked가 대상이다.
   `next_actions`에 "base 를 판정하지 못해" 경고가 있으면 미커밋만으로 내려간 판정이다(`base`·`mergeBase`가 `null`) — `--base <ref>`로 다시 판정한다.

   **리뷰 확인 (권장 — 막지 않는다)** — 변경의 중요도와 무관하게 이 task의 코드 리뷰 기록이 있는지 본다:
   `<name>-meta.json`의 `reviews` 성공 항목과 artifact(절 무관)의 `harness:review` 마커 중 이 task 판정 창(재개했으면
   재개 뒤) 안의 것(마커는 줄 맨 앞 단독 줄이고 코드 fence 밖인 것만). 문서만 보는 프레이밍(`-shipcheck`·`-contrarian`·`-simplifier`)과 코드를 보지 않는 scope(`diff`·`worktree`·옛 `branch`·없음이 아닌 `task-docs` 등) 기록은 코드 리뷰로 세지 않는다 —
   8번 `pr-check`의 `권장: 코드 리뷰 기록 없음` 안내와 같은 기준이다. 기록이 없으면 **ship을 계속하기 전에**
   그 사실을 명시하고 `AskUserQuestion`으로 묻는다: "코드 리뷰 기록이 없습니다 — `/harness-review`를 먼저
   돌릴까요(권장), 건너뛰고 ship을 계속할까요?" 리뷰를 고르면 ship을 멈추고 리뷰 뒤 다시 실행하게 안내한다.
   건너뛰면 막지 않고 계속하되 8번 보고에 `코드 리뷰: 미실행 (사용자 선택)`을 남긴다. 물을 수 없는 세션이면
   묻지 않고 계속하며 `코드 리뷰: 미실행 (확인 못 함)`으로 남긴다 — 조용히 넘어가지 않는다.

3. **spec 최종 갱신** — 구현하면서 바뀐 요구사항·설계 결정을 `<name>-spec.md`에 반영한다.
   Ontology와 Ambiguity 자가진단은 spec에 직접 두고, 외부 문서를 가리키는 포인터 껍데기로
   만들지 않는다(AGENTS.md 작업 프로토콜).

4. **plan 체크박스 정리** — 완료한 단계를 `- [x]`로 갱신한다. 끝내지 못했거나 범위에서 뺀 항목은
   지우지 말고 이유를 한 줄 남긴다 — 리뷰어가 PR에서 보는 것은 "무엇을 안 했는가"다.

5. **artifact 갱신** — `<name>-artifact.md`에 결과·검증 증거(실제 테스트 출력)·남은 리스크·
   후속 작업을 기록한다. 리뷰를 돌렸다면 `## Reviews`에 날짜와 함께 남긴다 — 기록 없는 리뷰는
   안 한 것이다.

6. **다이어그램 (옵트인)** — `--no-diagram`이 없으면 `AskUserQuestion`으로 **한 번만** 묻는다:
   "다이어그램을 갱신/생성할까요, 건너뛸까요?" 사용자가 직접 친 명령 안에서 한 번 묻는 것이므로
   응답을 어디에도 저장하지 않는다(설정 스키마도, 전용 doctor 체크도 만들지 않는다).
   갱신·생성을 선택하면 **probe → degrade → record** 순서로 처리한다.

   - **Probe** — 다이어그램 스킬(`/diagram-design:diagram-design` 등)이 이 세션에 노출되는지
     확인한다. 이 스킬은 이 플러그인 소유가 아니라 **별도로 설치되는 외부 플러그인이며 머신마다
     있을 수도 없을 수도 있다.** 없으면 설치 명령을 단정해 안내하지 말고(존재하지 않는 설치 경로를
     안내하는 결함 방지) 해당 플러그인이 이 머신에 설치·활성화되어 있는지 확인하도록 안내한다.
   - **Degrade** — 스킬이 없거나 호출이 실패하면 **ship을 실패로 만들지 않는다.** 다이어그램
     단계만 건너뛰고 나머지 절차를 계속한다. 인라인 SVG를 손으로 대신 그려 채우지 않는다 —
     그러면 옵트인의 의미가 사라진다.
   - **Record** — 실행했든 건너뛰었든 `harness-team diagram record`(건너뛰었으면 `--skipped "<사유>"`)로
     남긴다 — artifact 한 줄과 plan 단계 닫기를 한 명령이 한다. 예: `harness-team diagram record --skipped
     "diagram-design 스킬이 이 머신에 없음"`. 뷰 단계면 `--view <view>`를 붙여 뷰마다 기록한다
     (예: `harness-team diagram record --view sequence --skipped "…"`).

   실제 생성·갱신은 `/harness-diagram`(`commands/harness-diagram.md`)이 담당한다 — 그 어댑터가
   산출물 경로·자립형 inline SVG 제약·artifact 기록을 상류 스킬 호출에 실어 준다. 위 세 단계는
   ship이 무엇을 보장하는지에 대한 계약이고, 그 실행은 어댑터에 위임한다. 위임할 때는 `--force`로
   호출한다 — 이미 여기서 한 번 물었으므로 어댑터가 다시 묻지 않게 한다(어댑터는 `--force`에서도
   plan 단계는 그대로 추가한다).

   산출물은 plan의 다이어그램 단계마다 그 경로의 파일 하나다 — 레거시 단계면 `docs/<user>/<name>/<name>-diagram.html`,
   뷰 단계면 단독 SVG `<name>-diagram-<view>.svg`. 한 plan에 둘이 함께 있어도 되고, 단계마다 따로 기록한다
   (레거시는 `diagram record`, 뷰는 `diagram record --view <view>` — 뷰는 SVG 자립성 검사를 통과해야 기록된다).
   레거시의 기본값은 **자립형 inline SVG
   HTML**이다 — task 문서는 Obsidian처럼 **script를 제거하는 뷰어**에서 열리는 경우가 많고, 그런
   뷰어에서는 mermaid JS 런타임이 렌더되지 않는다(이 저장소의 `docs/`가 그런 환경이다). 뷰어가
   script를 실행하는 것이 확실한 프로젝트라면 레거시는 다른 형식을 써도 되지만, 판단 근거를 artifact에
   남긴다. 이 파일은 **task 문서 4종(spec·plan·handoff·artifact)이 아닌 생성물**이며, 없어도 task는
   유효하다.

   **PR 본문에 SVG 링크** — 뷰 SVG는 PR/MR 리뷰어가 이미지로 볼 수 있다. 8번의 `pr-check`가
   `· PR 본문에 링크: <path>.svg`를 내면 PR/MR을 만들 때 본문에 그 파일을 링크한다(이미지 Markdown이나 링크).
   커밋된 SVG가 자립성 검사에 걸리면 pr-check는 링크 대신 `· 뷰 SVG 가 자립형이 아님 — 링크하지 않음: …`을 낸다 —
   걸지 말고 `diagram record --view <view>`로 위반을 보고 고친다. 경로는 저장소 루트 기준이므로 **그 파일을 담은 커밋 SHA로 고정한 raw URL**로
   바꿔 건다 — GitHub `https://raw.githubusercontent.com/<owner>/<repo>/<sha>/<path>`, GitLab `https://<host>/<namespace>/<project>/-/raw/<sha>/<path>`.
   브랜치 이름 URL은 머지 뒤 브랜치가 지워지면 깨지고, blob 주소는 이미지가 아니라 HTML 페이지다. PR 본문의 저장소 상대 경로는
   저장소 안 Markdown처럼 풀린다는 보장이 없다. 두 raw 주소가 공개 저장소에서 `image/svg+xml`을 내는 것은 확인했지만(2026-12-03 `curl -sI`),
   PR 본문 안의 실제 렌더와 비공개 저장소(raw 주소에 인증이 필요하다)는 이 하네스에서 확인하지 않았다 — 이미지가 뜨지 않으면 같은 SHA의 blob 주소(`…/blob/<sha>/<path>`)를 링크로 건다(리뷰어가 로그인 세션으로 연다).
   MR diff는 SVG를 텍스트로 보일 수 있으므로 diff 뷰에 기대지 않는다. 레거시 HTML은 forge가 소스로 보이므로 링크하지 않는다.

7. **정합 검증 — 적대적 검증 (옵트인, D6)** — ship은 PR 직전 마지막 게이트인데 문서↔diff
   정합을 ship을 도는 세션이 자기 채점하면 낙관적 통과가 샌다. 중요한 변경(AGENTS.md 리뷰
   프로토콜 기준)이면 **별도 컨텍스트의 read-only 검증자**에게 반박시킨다. 절차·엔진 표는
   `/harness-review`를 그대로 쓰되 리뷰 프롬프트를 아래 블록으로 교체한다 — 정본은
   `src/commands/review-prompts.mjs`의 `shipcheck` 템플릿이고 이 블록은 미러다
   (pin 테스트가 동기화; scope·spec/plan/artifact 경로·focus는 CLI가 채운다).

   **scope는 2번이 판정한 값을 그대로 넘긴다** — `diff`로 고정하지 않는다. 2번이 `worktree`를
   줬다는 것은 미커밋 변경이 있다는 뜻이고, 그때 `--scope diff`로 검증하면 **검증자가 ship이 읽은
   것과 다른 것을 본다**(미커밋 변경이 D6 검증에서 통째로 빠진다):

   엔진은 harness-review 명령 문서의 **실행 전 확인**대로 정한다 — 사용자에게 묻고 돌린다.

   ```bash
   # 2번 출력이 scope=diff 인 경우
   harness-team review <engine> --framing shipcheck --scope diff --base "$BASE"
   # 2번 출력이 scope=worktree 인 경우 — base 가 null(내려간 판정)이면 --base 를 뺀다
   harness-team review <engine> --framing shipcheck --scope worktree --base "$BASE"
   ```

   실행하면 CLI가 `kind=<engine>-shipcheck`로 meta.reviews와 artifact `## Reviews` 마커를
   남긴다(마커를 손으로 쓰지 않는다). 건너뛰면 보고(8번)에 "정합 검증: 미실행"을 명시한다.

   <!-- harness:prompt framing=shipcheck -->
   ```text
   You are an independent read-only verifier checking that this task's documents and its diff agree before a PR (D6).
   Scope: <working tree changes | diff against <base>>. Inspect the changes yourself with git (git status, git diff).
   Read these files first: <spec path>, <plan path> and <artifact path>. Do not modify anything.
   Score each rubric row below as one finding: id · 항목 · 심각도(BLOCKER/MAJOR/MINOR) · 판정(pass/fail/na) · 근거.
   근거는 문서 문장 또는 diff 인용이어야 하고, 증거 없는 항목은 pass가 아니라 na다.
   S1 [BLOCKER] spec 요구사항마다 diff에 대응 구현이 있거나 "의도적 미구현"으로 기록돼 있다
   S2 [MAJOR] plan의 `- [x]` 각 항목에 대응하는 변경·커밋이 실재한다
   S3 [MAJOR] spec/plan에 없는 스코프 밖 변경이 diff에 없다 (있으면 문서에 사유 기록)
   S4 [MAJOR] 실행된 리뷰가 전부 artifact `## Reviews`에 마커와 함께 기록돼 있다
   S5 [BLOCKER] 보고의 "검증 결과"가 실제 명령·출력 인용이다 — 산문 선언이 아니다
   End with a verdict that lists every fail. <focus arguments, if any>
   ```

   검증자의 발견은 주장이다 — 재현·판별 후 **문서만** 고친다(핵심 제약 유지). 코드 결함은
   보고만 한다. **BLOCKER fail이 남아 있으면 "준비 완료"를 선언하지 않는다.**

8. **준비 완료 보고** — 먼저 하네스가 강제하는 유일한 검사(D11)를 돌린다. 3–6번의 문서 갱신을
   **커밋한 뒤에** 실행한다 — pr-check는 작업 트리가 아니라 커밋을 본다(push·CI가 보는 것):

   ```bash
   harness-team pr-check --base "$BASE"   # 2번 출력의 base 가 null 이었다면 --base 없이
   ```

   exit 1(spec·plan·artifact 중 없거나 비었거나 템플릿 그대로)이면 **"준비 완료"를 선언하지 않는다** —
   pre-push 훅과 CI가 같은 검사로 막는다(pre-push는 fork 등 origin이 아닌 원격의 기본 브랜치 push도 검사한다 — origin 기본 브랜치 push만 건너뛴다). `· 권장: 다이어그램 없음`·`· 권장: 코드 리뷰 기록 없음`·`· PR 본문에 링크:` 안내는 막지 않는다(다이어그램·코드 리뷰는 권장, 링크는 6번).

   그다음 사용자에게 아래를 한 화면으로 보고하고 멈춘다: 브랜치와 base, 변경 파일
   요약, 검증 결과(실제 명령과 출력), pr-check 결과, 갱신한 문서 항목, 다이어그램 상태(갱신/생성/건너뜀/미실행),
   코드 리뷰 상태(엔진·횟수와 발견·조치 / 미실행 (사용자 선택|확인 못 함) — 2번 리뷰 확인), 정합 검증 상태(통과/발견·조치/미실행), 남은 리스크·후속 작업. 마지막 줄에 **PR/MR 생성은
   사용자 지시 후에 진행한다**는 사실을 명시한다.

## 예시

```bash
# 2번 Scope 파악 — scope 와 base 는 CLI 가 판정한다
node "${CLAUDE_PLUGIN_ROOT}/bin/harness-team.mjs" scope --json
git status --short

# scope=diff 일 때 base 범위를 읽는다. BASE 는 위 출력의 base 값이며,
# 비어 있는 채로 "$BASE"..HEAD 를 쓰면 git 이 에러 없이 빈 범위로 읽어 변경을 통째로 놓친다.
git log --oneline "$BASE"..HEAD
git diff --stat "$BASE"...HEAD

# scope=worktree 일 때 — MB 는 위 출력의 mergeBase 값이다. 커밋 + 미커밋을 한 번에 본다.
# mergeBase 가 null(내려간 판정)이면 MB 대신 HEAD 를 쓴다 — 그때는 미커밋만이고 커밋된 변경은 빠진다.
git log --oneline "$MB"..HEAD
git diff --stat "$MB"
# `git diff --stat` 은 untracked 를 세지 않는다. scope 판정은 `git status --porcelain` 기준이라
# untracked 도 worktree 에 포함되므로 새 파일을 따로 확인한다 — 빠뜨리면 ship 이 신규 파일을 놓친다.
git ls-files --others --exclude-standard
```

준비 완료 보고 형식:

```
ship: chad/ship-command (base: origin/main)
- 변경: 8 files (+312 / -4)
- 검증: npm run test → 통과 (출력 첨부)
- pr-check: ✓ chad/ship-command
- 문서: spec 갱신 / plan 12항목 체크 / artifact 결과·리스크 기록
- 코드 리뷰: codex 1회 (발견 2건 → 조치)
- 다이어그램: 건너뜀 (사용자 선택)
- 남은 리스크: 없음
→ PR/MR 준비 완료. 종결 순서: plan 마지막 단계("ship 완료") 체크 → harness-team done → 커밋 → push/MR (머지 = 종결).
```

종결은 머지로 성립한다(`commands/harness-task.md` "종결") — 머지 뒤 종결 커밋은 없다. 그래서 plan의 마지막 단계는
"ship 완료"이고 MR 전에 켠다. 여러 MR에 걸친 task면 남은 단계가 plan에 `- [ ]`로 있어야 하고, 그때는 마지막 단계를 켜지 않는다.

task 종결 가드는 `harness-team done`을, 학습만 남길 때는 `harness-team retro`를 쓴다 —
ship은 둘 중 어느 것도 실행하지 않는다.
