import { join } from 'node:path';
import { readFile, writeFile, mkdir, appendFile, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { detectMember, sanitize } from '../member.mjs';
import { exists, writeText } from '../fsx.mjs';
import { GATES_REL } from '../presets.mjs';
import { buildEnvelope, buildErrorPacket, emitObservation, renderErrorPacket } from '../observation.mjs';
import { readTaskMeta, writeTaskMeta, taskMetaTemplate, inferLegacyMeta, readLedger, parseSummaryRows, readTextOrNull } from './summary.mjs';
import { checkDoneOnMain, renderDoneOnMainNudge, listBranchOnlyTasks, resolveDefaultRef, resolveClosureRef, closureAtRef, closedSinceReopen } from './remote-task.mjs';
import { planHasOpenBoxes, closureFromContent, gitAt } from '../task-closure.mjs';
import { findCommand } from '../cli-args.mjs';
import { userNameError } from '../user-config.mjs';
import { REVIEWERS_REL, loadReviewersConfig, findProfile } from '../reviewers-config.mjs';
import {
  taskDirRel, taskFileRel, userHandoffRel, USER_HANDOFF_IGNORE, taskLabel, docsPath, taskDirPath, taskFilePath, userHandoffPath, listTaskRefs, SUMMARY_REL,
} from '../task-paths.mjs';

const pexec = promisify(execFile);

// git 이 아니거나 커밋이 없으면(unborn HEAD) null — 그때 meta 에 `baseSha` 를 쓰지 않는다.
export async function headSha(targetDir) {
  try {
    const { stdout } = await pexec('git', ['-C', targetDir, 'rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
    return stdout.trim() || null;
  } catch { return null; }
}

// "미완"의 단일 정의는 종결 판정과 함께 `src/task-closure.mjs` 에 있다 — 기존 import 경로를 위해 다시 내보낸다.
export { planHasOpenBoxes };

// plan의 "현재 단계" — 내용이 있는 첫 미완 체크박스 줄. 파생값이라 어디에도 저장하지 않는다.
// 생성 직후 plan의 빈 `- [ ]`는 단계가 아니므로 건너뛴다.
export function firstOpenPlanStep(content) {
  for (const match of content.matchAll(/^\s*- \[ \][ \t]*(.*)$/gm)) {
    const step = match[1].trim();
    if (step) return step;
  }
  return null;
}

// 줄머리 체크박스를 켠(`- [ ]`→`- [x]`) 것 외에 바뀐 줄이 없는가. done 가드는 이 경우 plan.md를
// 미커밋 작업으로 세지 않는다 — 머지 후 마지막 단계를 켜려고 커밋을 따로 만들 이유가 없다.
// 끄기·줄 추가·산문 변경은 실제 작업이라 거부한다.
export function isCheckboxOnlyChange(before, after) {
  const a = before.split('\n');
  const b = after.split('\n');
  if (a.length !== b.length) return false;
  let changed = false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const m = /^(\s*- )\[ \]([^\n]*)$/.exec(a[i]); // `.`은 CRLF의 `\r`에 매칭되지 않는다
    if (!m || b[i] !== `${m[1]}[x]${m[2]}`) return false;
    changed = true;
  }
  return changed;
}

async function readConfig(targetDir) {
  const p = join(targetDir, '.harness/config.json');
  try { return JSON.parse(await readFile(p, 'utf8')); } catch { return {}; }
}

// 소비자(context·boundary·review·done·doctor)가 user·task 로 곧장 `docs/<user>/<task>/` 를 조립한다. `task` 는 검증된
// 값만 쓰지만 손으로 고친 포인터는 그 검증을 거치지 않으므로, 한 세그먼트가 아닌 값은 여기서 "활성 task 없음" 으로 본다.
// init 의 빈 placeholder `{}` 는 필드가 없어 그대로 통과한다.
export async function readActive(targetDir) {
  const p = join(targetDir, '.harness/active.json');
  let active;
  try { active = JSON.parse(await readFile(p, 'utf8')); } catch { return null; }
  if (!active || typeof active !== 'object') return null;
  for (const key of ['user', 'task']) {
    if (active[key] === undefined) continue;
    if (userNameError(active[key])) {
      console.error(`⚠ .harness/active.json 의 ${key} ${JSON.stringify(active[key])} 가 docs/<user>/<task>/ 한 세그먼트가 아님 — 활성 task 없음으로 처리. \`harness-team task <name>\` 으로 다시 활성화하세요.`);
      return null;
    }
  }
  return active;
}

export async function writeActive(targetDir, data) {
  const p = join(targetDir, '.harness/active.json');
  await mkdir(join(targetDir, '.harness'), { recursive: true });
  await writeFile(p, JSON.stringify(data, null, 2) + '\n');
}

// README "member 식별 규칙"대로 `--member` 가 최우선이다 — config user 가 이기면 한 머신에 두 정체성이 있을 때
// 다른 member 의 task 를 가리킬 방법이 없다. `explicit` 은 다른 member 와의 이름 충돌 가드를 끌지 정한다.
// `error` 는 결정된 user 가 `docs/<user>/` 한 세그먼트가 아닐 때의 사유다 — 출처(config·--member·폴백)와 무관하게
// 여기서 판정해야 손으로 고친 config 나 `config set user` 도 막힌다.
export async function resolveUser(targetDir, flags) {
  let resolved;
  if (flags.member) resolved = { user: await detectMember(targetDir, flags), explicit: true };
  else {
    const cfg = await readConfig(targetDir);
    resolved = { user: cfg.user || await detectMember(targetDir, flags), explicit: false };
  }
  return { ...resolved, error: userNameError(resolved.user) };
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function printTaskNextActions(user, name, { activated = false } = {}) {
  if (activated) console.log(`next: 현재 단계는 ${taskFileRel(user, name, 'plan.md')} 에서 확인`);
  else console.log(`next: /harness-spec으로 ${taskFileRel(user, name, 'spec.md')} 초안 생성 (또는 직접 작성, Ambiguity 자가진단 포함)`);
  console.log('next: /harness-interview → plan.md 작성 → 구현 → 테스트 (/harness-unittest 계열) → 리뷰 → /harness-retro → done');
}

// reviewer: `task --reviewer <profile>` 로 생성할 때만 준다. 주석 예시는 벗기지 않고(벗기면 의도하지 않은 required 가 켜진다)
// heading 바로 아래에 새 블록을 둔다 — 파서는 heading 직후의 ```json 블록만 읽는다. 없으면 출력은 종전과 같다.
export function taskSpecTemplate(name, { reviewer } = {}) {
  const reviewerBlock = reviewer === undefined ? '' : `\`\`\`json
{ "version": 1, "reviewer": ${JSON.stringify(reviewer)} }
\`\`\`
`;
  return `# ${name} — Spec

## 목적 / 요구사항
*문제(오늘 무엇이 안 되는가) → 영향받는 사용자·시스템 → 기대 결과 → 제약 순으로 쓴다.
답 없는 질문은 요구가 아니다 — \`## 참고\` 절에 \`- (open) …\`으로 남긴다.
다른 역할에 물어야 하면 \`- (ask:<역할>) …\` → \`(asked:<역할> <날짜> <링크>)\` → \`(answered <링크>)\`로 상태를 적고, 반영하면 지운다.*


## 범위 (In / Out)
*\`- **In**: …\`에 이번 task가 바꾸는 것(파일·모듈·동작)을, \`- **Out**: …\`에 하지 않기로 한 것과 그 이유 한 줄을 쓴다 —
요청하지 않은 기능·관련 없는 리팩터링이 섞이지 않게 긋는 경계다.*


## 원천 검토 (R1)
*원천 문서(PRD·Figma·API 문서·기획서·정책서) 사이의 충돌·누락·모순을 Plan 전에 검토한다(\`/harness-interview\`).
충돌·모순은 \`(unresolved)\`, 누락은 \`(open)\`(다른 역할에 물을 것이면 \`(ask:<역할>)\`)으로 적고, \`→ 결정: …\`으로 해결한 뒤 재대조해 \`- 검토 완료: <날짜>\`로 닫는다.
원천이 없으면 \`- 없음 — <사유>\` 한 줄. 원천 위치는 프로젝트가 정한다.*

### 원천

### 발견


## 설계 / 접근


## Ontology
*이 task가 다루는 핵심 개념의 정의. "X가 정확히 뭔가?"에 답한다.*

- **개념 A**:
- **개념 B**:

## Ambiguity 자가진단
*각 항목이 명확하면 체크. 3개 이상 미체크면 구현 진입 금지 — 인터뷰/브레인스토밍으로 복귀해
모호성을 제거한다. 게이트를 통과하면 그 근거를 위 Ontology 섹션에 한 줄로 남긴다.*

- [ ] **Goal 명확도** (40%) — 목표가 한 문장으로 구체화되었는가?
- [ ] **Constraint 명확도** (30%) — 기술/시간/범위 제약이 명시되었는가?
- [ ] **Success 기준** (30%) — 완료를 어떻게 측정하는가?
- [ ] **Context 명확도** (brownfield 한정) — 영향 받는 기존 코드/파일을 식별했는가?
- [ ] **Ambiguity ≤ 0.2** — 위 항목 가중합 ≥ 0.8

<!-- 선택 선언. 아래 주석을 벗기면 done 가드가 검사한다.
     미선언 기본값: "tests": "optional" ("required"면 소스가 바뀔 때 테스트 파일 변경을 요구), "review": "optional",
     "verify": "optional" ("required"면 검증 프레이밍 kind 마커 — -adversarial 등 — 를 요구).
     R2(옵트인): "scenarios": [{ "id", "given", "when", "then", "test", "cmd" }] — 수용 기준을 Given/When/Then으로 쓰고
     증거(테스트 이름·명령)를 잇는다. \`harness-team scenario check\`가 cmd exit 0을, \`review <engine> --framing scenario\`가
     "증거가 Then을 검증하는가"를 판정한다. 선언하면 verify 증거는 -scenario kind만 센다. -->
## Done evidence
${reviewerBlock}<!--
\`\`\`json
{ "version": 1, "review": "required", "tests": "required" }
\`\`\`
-->

## 참고
*코드 기반 참조가 산문 설계보다 정밀하다 — 테스트 스위트·Boundary contract(JSON Schema)·
다이어그램·기존 코드 경로를 우선 링크하고, 산문은 코드로 표현 못 하는 의도만 담는다.*

-
`;
}

// 구현 전 사람 검토 게이트(A5) — 신규 task plan `## 단계` 맨 위의 한 줄. 이 문자열의 정본은 여기 하나다(템플릿·pr-check·테스트).
// 켜는 것은 사용자의 명시적 승인 뒤뿐이다(commands/harness-task.md). 상태는 plan 의 이 체크박스가 전부다 — meta 키를 두지 않는다.
export function reviewGateStep(user) {
  return `- [ ] [사람] spec 검토 승인 — ${user}`;
}

// reviewGateUser: 생성 경로(`runTask`)가 `--no-review-gate` 가 아닐 때만 준다. 없으면 출력은 종전과 바이트 단위로 같다 —
// 기존 호출처(done 가드·session-context·pr-check 대조)가 그 형태에 기댄다.
export function taskPlanTemplate(name, { reviewGateUser } = {}) {
  const gate = reviewGateUser === undefined ? '' : `${reviewGateStep(reviewGateUser)}\n`;
  return `# ${name} — Plan

## 목표


## 단계
${gate}- [ ]

## Ontology 변경 로그
*개념이 새로 정의되거나 의미가 바뀌면 한 줄로 기록. spec.md의 Ontology 섹션을 갱신할 트리거가 된다.*

- (none)

## 참고
-
`;
}

// `docs/<user>/<user>-handoff.md` 의 유일한 렌더러. 세 지점이 이 파일을 쓴다 — 커밋마다 도는
// `runHandoffAuto`(활성 형태), task 활성화(`writeActivationHandoff`, 활성 형태), 종결 시점의 `runDone`(종결 형태). 각자
// 문자열을 조립하면 형식이 반드시 어긋나므로 여기 하나로 모은다.
//
// 종결 형태에는 커밋 sha 를 담지 않는다. 종결 후에는 훅이 이 파일을 더는 갱신하지 않으므로
// (활성이 null 이면 `runHandoffAuto` 는 즉시 반환한다) 박아 둔 sha 는 다음 커밋 즉시 낡는다.
export function renderUserHandoff({ user, task, date, commitMsg = '', closed = false }) {
  const head = closed
    ? `## Active Task
없음 — \`.harness/active.json\` 은 \`null\` 이다.
새 작업은 \`harness-team task <name>\` 으로 시작한다.

## Last Completed Task (${date})
\`${task}\` — done
`
    : `## Active Task
${task}

## Last Commit (${date})
${commitMsg}
`;

  return `# Session Handoff

${head}
## Full Context
→ ${taskFileRel(user, task, 'plan.md')}
`;
}

// user handoff 는 추적하지 않는 워크트리 로컬 파일이라(USER_HANDOFF_IGNORE) 새 워크트리·clone 에는 없다.
// 첫 커밋까지 기다리면 세션 진입점이 비므로, 포인터가 옮겨지는 활성화 시점에 활성 형태를 한 번 쓴다.
async function writeActivationHandoff(targetDir, user, task, date) {
  await writeFile(userHandoffPath(targetDir, user), renderUserHandoff({
    user, task, date, commitMsg: '(task 활성화 — 다음 커밋에서 갱신)', closed: false,
  }));
}

export function taskHandoffTemplate(name) {
  return `# ${name} — Handoff

(선택 문서 — 다음 세션에 넘길 메모를 직접 적습니다. 커밋 이력은 \`git log\`로 봅니다)
`;
}

export function taskArtifactTemplate(name) {
  return `# ${name} — Artifact

*최종 결과물과 학습 내용을 기록한다.*

## 결과


## Reviews
*Codex 등 리뷰 실행 시 결과(요약·발견·조치)를 날짜와 함께 남긴다. 남기지 않은 리뷰는 "안 한 것"으로 간주.*
*기계 판독용 마커를 함께 남긴다: \`<!-- harness:review kind=codex scope=worktree tip=<sha|none> at=<ISO8601> -->\`*


## Learnings
`;
}

// `--area` — 모노레포에서 task 를 앱·서비스 단위로 묶는 기계 판독 라벨. meta 에만 살고 경로는 바꾸지 않는다
// (docs/spec-monorepo-scope.md §4.2). 점은 금지다 — area 와 이름 나머지의 경계를 `-` 하나로 고정해, 이름만
// 봐도 접두가 보이게 한다. 접두는 사람을 위한 것이고 정본은 `meta.area` 다(`web` 과 `web-next` 는 접두가 겹친다).
const AREA_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function areaNameError(area, name) {
  if (typeof area !== 'string' || !AREA_RE.test(area)) {
    return `area "${area}" 형식이 올바르지 않음 (허용: 영숫자로 시작하고 영숫자·_·- 만)`;
  }
  if (!name.startsWith(`${area}-`) || name.length === area.length + 1) {
    return `task 이름 "${name}"이 "${area}-<이름>" 형식이 아님 — area task 는 이름에 area 접두를 단다`;
  }
  return null;
}

// 새로 scaffold 해도 되는 자리 — 없거나 비어 있는 디렉터리. 파일이거나 내용물이 있으면 false 다.
async function isAbsentOrEmpty(p) {
  try { return (await readdir(p)).length === 0; } catch (e) { return e.code === 'ENOENT'; }
}

// 재개 판정(done-derive R5·R6): 기본 브랜치(R)에서 종결됐고 **작업 트리에서도 아직 종결**이다.
// - R 만 보면 재개 브랜치에서 `task <name>` 을 다시 칠 때마다 또 재개한다 — R 은 재개 MR 이 머지될 때까지 closed 다.
// - 작업 트리만 보면 ship 했지만 머지 전인 리뷰 수정 라운드를 재개로 오인한다(R5: 그때는 activate 만).
// - R 의 종결이 마지막 재개(`reopenedAt`)보다 앞이면 그것은 이미 다시 연 옛 종결이다 — 재개 → 재개 항목 체크(re-ship) → 머지 전
//   `task <name>` 은 리뷰 수정 라운드라 activate 만 한다(codex 리뷰 P1, 2026-11-19). 원격 nudge 침묵 조건과 같은 비교이고,
//   R 의 종결 시각을 모르면 재개하지 않는다(판정 창을 잘못 리셋하는 쪽이 더 비싸다).
// R 은 `resolveClosureRef`(원격 추적 기본 브랜치 → origin 이 없으면 로컬 main/master)다. 그것도 없으면 작업 트리로 대신한다.
// fetch 하지 않는다: 머지 뒤 fetch 하지 않은 클론은 activate 로 떨어진다(spec 제약 "허용된 한계").
// `meta` 는 호출자가 이미 읽은 값(meta.json 이 없는 구 task 면 `inferLegacyMeta` 추론값)이다 — meta 파일만 읽으면
// 원장·handoff 로만 종결이 남은 구 task 를 열린 것으로 본다.
export async function closedForReopen(targetDir, user, task, { meta, resolveRef = resolveDefaultRef, git: run = gitAt } = {}) {
  const plan = await readTextOrNull(taskFilePath(targetDir, user, task, 'plan.md'));
  const m = meta === undefined ? await readTaskMeta(targetDir, user, task) : meta;
  if (!closureFromContent({ plan, meta: m }).closed) return false;
  const full = await resolveClosureRef(targetDir, { resolveRef, git: run });
  if (!full) return true;
  return closedSinceReopen(await closureAtRef(targetDir, user, task, full, { git: run }), m);
}

export const REOPEN_DEFAULT_REASON = '(사유 미기재)';

// plan `## 단계` 끝(다음 `## ` 제목 앞, 꼬리 빈 줄 앞)에 미완 항목 `- [ ] 재개: <사유>` 를 넣는다 — 이 한 줄이 R1 판정을 open 으로
// 되돌린다. `## 단계` 제목이 없으면 파일 끝에 절을 만들어 넣는다. 사유는 한 줄로 접는다(줄바꿈이 체크박스 줄을 깨지 않게).
export function addReopenStep(plan, reason) {
  const text = String(reason ?? '').replace(/\s+/g, ' ').trim() || REOPEN_DEFAULT_REASON;
  const line = `- [ ] 재개: ${text}`;
  const lines = plan.split('\n');
  const start = lines.findIndex(l => /^##\s+단계\s*$/.test(l));
  if (start === -1) return `${plan.replace(/\n*$/, '')}\n\n## 단계\n${line}\n`;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l));
  if (end === -1) end = lines.length;
  while (end > start + 1 && lines[end - 1].trim() === '') end--;
  lines.splice(end, 0, line);
  return lines.join('\n');
}

function emitTaskError(json, summary, packet) {
  process.exitCode = 1;
  if (json) {
    emitObservation(buildEnvelope({ command: 'task', status: 'error', summary: `task 생성/활성화 실패: ${summary}`, error: packet }));
    return;
  }
  console.log(`✗ task: ${summary}`);
  for (const line of renderErrorPacket(packet)) console.log(line);
}

// `reopen <name>`(done-derive R6) — `task <name>` 과 같은 재개 전이를 하되 종결된 task 에만 동작한다.
// 아니면(없는 task·종결 안 된 task) 아무것도 쓰지 않고 exit 1. 새 task 를 만들지 않는다.
export async function runReopen(ctx, deps = {}) {
  return runTask(ctx, { ...deps, reopenOnly: true });
}

export async function runTask(ctx, { doneOnMain = checkDoneOnMain, closedForReopen: isClosed = closedForReopen, reopenOnly = false } = {}) {
  const json = !!(ctx.flags && ctx.flags.json);
  const name = (ctx.taskArgs || [])[0];
  // `.`·`..` 은 문자 규칙을 통과하지만 경로 세그먼트로서 디렉터리 깊이를 바꾼다(`docs/<user>/..` = `docs/`).
  if (!name || !/^[\w.-]+$/.test(name) || name === '.' || name === '..') {
    process.exitCode = 1;
    const rootCause = !name
      ? 'task 이름 인자가 없음'
      : /^\.\.?$/.test(name)
        ? `task 이름 "${name}"은 경로 세그먼트로 쓸 수 없음`
        : `task 이름 "${name}"에 허용되지 않는 문자가 있음 (허용: 영숫자·_·.·-)`;
    const packet = buildErrorPacket({
      cause: rootCause,
      retry: '`harness-team task <name>` 형식으로 영숫자·_·.·- 만 사용한 이름(`.`·`..` 제외)을 주고 재실행',
      alternatives: ['기존 task를 이어서 하려면 `harness-team task <기존 이름>` 으로 활성화한다 — 새로 만들지 않는다'],
      safeDefault: 'task 디렉터리도 .harness/active.json 도 만들어지지 않는다',
      stop: '이름 규칙(^[\\w.-]+$, `.`·`..` 제외)을 만족하지 못하면 생성하지 말 것',
    });
    if (json) {
      emitObservation(buildEnvelope({
        command: 'task',
        status: 'error',
        summary: 'task 생성/활성화 실패: 잘못된 task 이름',
        error: packet,
      }));
    } else {
      console.log(`✗ task: 잘못된 task 이름`);
      for (const line of renderErrorPacket(packet)) console.log(line);
    }
    return;
  }

  // 모든 쓰기 전에 검증한다 — 실패 경로가 meta·active.json 을 건드리지 않게.
  const area = ctx.flags && ctx.flags.area;
  if (area !== undefined) {
    const cause = areaNameError(area, name);
    if (cause) {
      return emitTaskError(json, 'area 규칙 위반', buildErrorPacket({
        cause,
        retry: '`harness-team task <area>-<이름> --area <area>` 형식으로 재실행',
        alternatives: ['area 없이 쓰려면 `--area` 를 빼고 `harness-team task <name>` 으로 실행한다'],
        safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
        stop: 'area 와 이름 접두가 맞지 않으면 만들지 말 것',
      }));
    }
  }

  // `--reviewer` 는 생성 때만 spec 에 쓴다(아래 isTask 분기가 기존 task 에는 거부한다). 값의 모양은 쓰기 전에 본다.
  const reviewer = ctx.flags && ctx.flags.reviewer;
  if (reviewer !== undefined && (typeof reviewer !== 'string' || !reviewer.trim())) {
    return emitTaskError(json, '--reviewer 값이 비어 있음', buildErrorPacket({
      cause: '--reviewer 는 .harness/reviewers.json 의 프로필 이름이어야 함',
      retry: '`harness-team task <name> --reviewer <profile>` 형식으로 재실행',
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: '프로필 이름을 지어내지 말 것',
    }));
  }
  // 검토 게이트는 생성 때만 넣는다 — 빼기도 생성 때만이다(아래 isTask 분기가 기존 task 에는 거부한다).
  // 파서는 `--flag=값`을 문자열로 준다 — `--no-review-gate=false`가 truthy 라 기본 게이트를 조용히 빼지 않게 맨 플래그만 받는다.
  const gateFlag = ctx.flags && ctx.flags['no-review-gate'];
  if (gateFlag !== undefined && gateFlag !== true) {
    return emitTaskError(json, '--no-review-gate 는 값을 받지 않음', buildErrorPacket({
      cause: `--no-review-gate=${gateFlag} — 게이트를 빼려면 값 없이 준다`,
      retry: '`harness-team task <name> --no-review-gate` 로 재실행하거나, 게이트를 두려면 플래그를 뺀다',
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: '값으로 게이트를 켜고 끄려 하지 말 것',
    }));
  }
  const noReviewGate = gateFlag === true;

  const { user, explicit, error: userError } = await resolveUser(ctx.targetDir, ctx.flags);
  if (userError) {
    return emitTaskError(json, 'user 가 docs/<user>/ 경로 규칙 위반', buildErrorPacket({
      cause: `${userError} — 이대로면 task 파일이 docs/ 밖에 생긴다`,
      retry: '.harness/config.json 의 user 를 경로 구분자·선행 .·제어문자 없는 이름으로 고친 뒤 재실행 (`harness-team config set user <이름>`)',
      alternatives: ['config user 를 두지 않으려면 `--member <이름>` 으로 명시해 재실행한다'],
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: '경로를 벗어나는 user 로 task 를 만들지 말 것',
    }));
  }
  const dir = taskDirPath(ctx.targetDir, user, name);
  const date = today();

  // "기존 task"의 정의는 `<name>-spec.md` 마커다 — `list`·`summary`·SessionStart 가 쓰는 `listTaskRefs` 와 같은 기준.
  // 디렉터리 존재만 보면 user 디렉터리(`task <user> --member <x>`)나 spec 을 잃은 폴더를 활성화하고, `--area` 면
  // 그 안에 meta 까지 쓴다(docs/spec-monorepo-scope.md §6 R1). 마커도 없고 비어 있지도 않은 자리는 거부한다 —
  // scaffold 하면 남은 plan·handoff 를 템플릿으로 덮어쓴다. spec 만 잃은 task 는 spec 을 복원하면 종전대로 활성화된다.
  const isTask = await exists(taskFilePath(ctx.targetDir, user, name, 'spec.md'));
  if (reopenOnly && !isTask) {
    return emitTaskError(json, '재개할 task 가 없음', buildErrorPacket({
      cause: `${taskFileRel(user, name, 'spec.md')} 가 없다 — reopen 은 있는 task 만 다시 연다`,
      retry: '이름·member 를 확인해 재실행',
      alternatives: ['새로 만들려면 `harness-team task <name>`'],
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: 'reopen 으로 새 task 를 만들지 말 것',
    }));
  }
  if (!isTask && !(await isAbsentOrEmpty(dir))) {
    return emitTaskError(json, '기존 디렉터리가 task 가 아님', buildErrorPacket({
      cause: `${taskDirRel(user, name)}/ 가 이미 있지만 ${taskFileRel(user, name, 'spec.md')} 가 없다 — list·summary 와 같은 기준으로 task 가 아니다`,
      retry: '다른 이름으로 `harness-team task <name>` 을 재실행',
      alternatives: [
        `spec 을 잃은 task 라면 \`git log -- ${taskFileRel(user, name, 'spec.md')}\` 로 찾아 복원한 뒤 재실행한다`,
        'user 디렉터리를 task 이름으로 준 것이면 `--member` 또는 `.harness/config.json` 의 user 를 확인한다',
      ],
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: 'spec 마커 없는 디렉터리는 활성화하지도, 그 안에 scaffold 하지도 말 것',
    }));
  }

  // 종결된 task 의 이름 재사용(task-folder-removal). 원장에 `✅ done` 행이 있는데 폴더가 없으면 그 task 는 종결 뒤 지워진
  // 것이다 — 같은 이름으로 새로 만들면 위키 컴파일 단락의 키(`task=<user>/<task>`)와 원장 행이 겹친다. 폴더가 있으면
  // 종전대로 아래 reopen 흐름이다. 원격 원장은 보지 않는다 — 그쪽은 done-on-main nudge 가 알린다(생성은 막지 않는다).
  if (!isTask && await isAbsentOrEmpty(dir)) {
    const rows = parseSummaryRows(await readTextOrNull(join(ctx.targetDir, SUMMARY_REL)));
    if (rows.some(r => r.done && r.user === user && r.task === name)) {
      return emitTaskError(json, '종결된 task 의 이름은 다시 쓸 수 없음', buildErrorPacket({
        cause: `${SUMMARY_REL} 에 ${taskLabel(user, name)} 가 ✅ done 으로 남아 있고 ${taskDirRel(user, name)}/ 는 없다 — 종결 뒤 폴더가 지워진 task 다`,
        retry: '다른 이름으로 `harness-team task <name>` 을 재실행',
        alternatives: [`원문은 \`git log -- ${taskDirRel(user, name)}\` 으로 확인한다`],
        safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
        stop: '종결된 task 의 이름으로 새 task 를 만들지 말 것',
      }));
    }
  }

  // `task list` 처럼 하위명령을 task 인자로 넘긴 실수는 이름 규칙을 통과한다 — 새로 만들기 전에 거부한다.
  // 이미 그 이름의 task 가 있으면 위 마커 판정대로 활성화한다(소비자 프로젝트 호환).
  if (!isTask && findCommand(name)) {
    return emitTaskError(json, '명령 이름은 task 이름으로 쓸 수 없음', buildErrorPacket({
      cause: `harness-team 명령 이름과 같은 task 이름: "${name}" — 이대로면 그 명령이 아니라 새 task 생성으로 해석된다`,
      retry: `그 명령을 뜻했다면 \`harness-team ${name}\` 실행`,
      alternatives: ['task 이름이 맞다면 명령 이름과 겹치지 않는 이름으로 `harness-team task <name>` 을 재실행한다'],
      safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
      stop: 'harness-team 명령 이름으로 새 task 를 만들지 말 것',
    }));
  }

  // member 를 추론했는데 다른 member 에 같은 이름의 task 가 있으면, 대개 그 task 를 이어서 하려던 것이다.
  // 새로 만들면 별개 스캐폴드가 생긴다. `--member` 를 명시했으면 의도한 것이므로 막지 않는다.
  if (!isTask && !explicit && await exists(docsPath(ctx.targetDir))) {
    const owners = (await listTaskRefs(ctx.targetDir)).filter(r => r.task === name && r.user !== user).map(r => r.user);
    if (owners.length) {
      // `--member` 는 sanitize 되고 config user 는 그대로 쓰인다 — `docs/Chad Lee/` 같은 디렉터리는 플래그로 닿지 않는다.
      const reachable = owners.find(u => sanitize(u) === u);
      return emitTaskError(json, '다른 member 에 같은 이름의 task 가 있음', buildErrorPacket({
        cause: `${owners.map(u => taskDirRel(u, name)).join(', ')} 가 이미 있다 — 추론한 member(${user})로는 별개 task ${taskDirRel(user, name)} 가 새로 생긴다`,
        retry: reachable
          ? `그 task 를 이어서 하려면 \`harness-team task ${name} --member ${reachable}\` 실행`
          : `그 task 를 이어서 하려면 .harness/config.json 의 user 를 "${owners[0]}" 로 두고 \`harness-team task ${name}\` 실행 (공백·특수문자가 있는 member 는 --member 로 가리킬 수 없다)`,
        alternatives: [sanitize(user) === user
          ? `같은 이름의 ${user} task 를 따로 만들려면 \`--member ${user}\` 를 명시해 재실행한다`
          : `${user} 는 --member 로 가리킬 수 없다 — 같은 작업이 아니면 다른 이름으로 \`harness-team task <name>\` 을 재실행한다`],
        safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
        stop: 'member 를 명시하지 않은 채 다른 member 와 같은 이름의 task 를 만들지 말 것',
      }));
    }
  }

  // 원격 done 감지(done-on-main-nudge). 사고의 시작점이 바로 여기였다 — 클론에서 `task <name>`을 쳤을 때 main에는
  // 같은 task가 이미 종결돼 있었다. 막지 않는다(nudge). 작업 트리도 종결이면(아래 reopened 전이) 판정은 null이다 —
  // 그것은 사용자가 종결을 보고 다시 여는 고의 재개다.
  let doneOnMainVerdict = null;
  try { doneOnMainVerdict = await doneOnMain(ctx.targetDir, user, name); } catch { doneOnMainVerdict = null; }
  const nudge = doneOnMainVerdict ? renderDoneOnMainNudge({ user, task: name, ...doneOnMainVerdict }) : null;
  if (nudge && !json) console.log(nudge);

  if (isTask) {
    // 거부 안내의 재실행 명령 — `--member` 로 고른 task 면 그대로 실어야 같은 task 를 가리킨다(기본 user 의 동명 task 로 새지 않게).
    const activateCmd = `harness-team task ${name}${explicit ? ` --member ${user}` : ''}`;
    // CLI 는 사람이 쓴 spec(SSOT)을 고치지 않는다 — 활성 포인터·handoff·area 채택 meta 를 쓰기 전에 거부한다.
    if (reviewer !== undefined) {
      return emitTaskError(json, '--reviewer 는 새 task 를 만들 때만 쓸 수 있음', buildErrorPacket({
        cause: `${taskLabel(user, name)} 는 이미 있는 task 다 — CLI 는 사람이 쓴 spec 을 고치지 않는다`,
        retry: `${taskFileRel(user, name, 'spec.md')} 의 \`## Done evidence\` JSON 에 \`"reviewer": "${reviewer}"\` 를 손으로 넣고, \`--reviewer\` 없이 \`${activateCmd}\` 으로 활성화`,
        safeDefault: 'spec·meta·.harness/active.json 모두 바뀌지 않는다',
        stop: '기존 task 의 spec 을 CLI 로 고치지 말 것',
      }));
    }
    // 조용히 무시하면 게이트를 뺐다고 믿게 된다 — 기존 plan 은 사람이 쓴 문서라 CLI 가 고치지 않는다.
    if (noReviewGate) {
      return emitTaskError(json, '--no-review-gate 는 새 task 를 만들 때만 쓸 수 있음', buildErrorPacket({
        cause: `${taskLabel(user, name)} 는 이미 있는 task 다 — CLI 는 기존 plan 을 고치지 않는다`,
        retry: `게이트를 빼려면 ${taskFileRel(user, name, 'plan.md')} 의 \`[사람] spec 검토 승인\` 줄을 손으로 지우고, \`--no-review-gate\` 없이 \`${activateCmd}\` 으로 활성화`,
        safeDefault: 'plan·meta·.harness/active.json 모두 바뀌지 않는다',
        stop: '기존 task 의 plan 을 CLI 로 고치지 말 것',
      }));
    }
    const switchedAt = new Date().toISOString();

    // 완료 상태의 만료. 시간 경과가 아니라 **전이**다 — done된 task를 다시 활성화하는 행위가
    // 그 완료를 무효로 만든다. 만료시키지 않으면 지금 작업 중인 활성 task가 원장에서
    // "✅ done"으로 보인다. 종결은 plan 판정이라(done-derive) 만료도 plan 에 미완 항목을 넣는 것으로 한다.
    // 열린 task 사이를 오가는 평범한 재활성화는 meta를 건드리지 않는다 — 그쪽까지 쓰면
    // done 가드의 판정 창이 흔들린다(done-guard-window가 고친 바로 그 오탐).
    // `reopenedAt`은 이 전이에서만 생긴다: 템플릿은 그대로고, 키 없는 meta는 종전대로 읽힌다.
    // meta가 없는 구 task는 완료 상태가 원장·handoff에서 추론된다 — 그 추론값을 굳혀 만료시킨다.
    // 그러지 않으면 레거시 설치에서는 재활성화해도 원장이 계속 done이다(2026-09-06 Codex 리뷰 P2).
    // `created`는 원장에서 복원한 값이고, 알 수 없는 `firstActivatedAt`은 지어내지 않는다 —
    // 구 task는 종전대로 시각 가드를 건너뛴다.
    const meta = (await readTaskMeta(ctx.targetDir, user, name))
      || await inferLegacyMeta(ctx.targetDir, user, name, await readLedger(ctx.targetDir));
    // area 는 한 번 기록되면 바꾸지 않는다 — 다른 area 로 옮기는 것은 사실상 다른 task 다.
    if (area !== undefined && meta.area && meta.area !== area) {
      return emitTaskError(json, 'area 충돌', buildErrorPacket({
        cause: `${taskLabel(user, name)} 의 area 는 이미 "${meta.area}" — "${area}" 로 바꾸지 않는다`,
        retry: `\`--area ${meta.area}\` 로 다시 실행하거나 \`--area\` 없이 활성화`,
        safeDefault: 'meta 도 .harness/active.json 도 바뀌지 않는다',
        stop: '다른 area 의 작업이면 그 area 접두로 새 task 를 만든다',
      }));
    }
    // 채택: 접두 규약으로 먼저 만든 task 에 area 를 처음 기록한다. 판정 창 필드는 건드리지 않는다.
    const adopted = area !== undefined && !meta.area;
    // 판정 입력은 로컬 meta `status` 가 아니라 종결 판정(done-derive R1)이다 — `closedForReopen` 주석 참고.
    const reopened = await isClosed(ctx.targetDir, user, name, { meta });
    if (reopenOnly && !reopened) {
      return emitTaskError(json, '종결되지 않은 task 는 다시 열 수 없음', buildErrorPacket({
        cause: `${taskLabel(user, name)} 는 기본 브랜치 또는 작업 트리에서 종결 상태가 아니다 — 이미 열려 있거나 아직 머지되지 않았다`,
        retry: `이어서 작업하려면 \`harness-team task ${name}\` 으로 활성화`,
        alternatives: ['머지된 종결을 아직 받지 않았다면 기본 브랜치를 fetch 한 뒤 재실행한다'],
        safeDefault: 'meta·plan·.harness/active.json 모두 바뀌지 않는다',
        stop: '열린 task 에 재개 항목을 덧붙이지 말 것',
      }));
    }
    if (reopened || adopted) {
      // 레거시 `status`·`closedAt` 도 함께 연다 — 옛 CLI 가 남긴 `status: done` 이 legacy-meta 종결로 남지 않게.
      await writeTaskMeta(ctx.targetDir, user, name, {
        ...meta, user, task: name,
        ...(reopened ? { status: 'open', closedAt: null, reopenedAt: switchedAt } : {}),
        ...(adopted ? { area } : {}),
      });
    }
    // meta 를 먼저 굳히고 plan 에 재개 항목을 넣는다 — plan 쓰기가 실패해도 재실행이 같은 판정(작업 트리 closed)으로 이어받는다.
    // plan 이 없는 레거시 task 는 건너뛴다: 위 `reopenedAt > closedAt` 이 이미 레거시 종결을 무효로 만든다.
    if (reopened) {
      const planPath = taskFilePath(ctx.targetDir, user, name, 'plan.md');
      const plan = await readTextOrNull(planPath);
      if (plan !== null) await writeText(planPath, addReopenStep(plan, ctx.flags && ctx.flags.reason));
    }
    const verb = reopened ? 'reopened' : 'activated';

    // 만료를 먼저 굳히고 나서 활성 포인터를 옮긴다. 순서가 반대면 meta 쓰기가 실패했을 때
    // "활성인데 원장은 done"이라는, 이 task가 없애려던 바로 그 상태가 조용히 남는다
    // (2026-09-06 Codex 리뷰 P2). 이 순서에서 실패하면 남는 상태는 "아직 done·미활성"이라
    // 재실행이 그대로 이어받는다.
    await writeActive(ctx.targetDir, {
      user, task: name,
      path: taskDirRel(user, name),
      switchedAt,
    });
    await writeActivationHandoff(ctx.targetDir, user, name, date);

    if (json) {
      emitObservation(buildEnvelope({
        command: 'task',
        status: 'success',
        summary: `${verb}: ${taskLabel(user, name)}`,
        nextActions: [`${taskFileRel(user, name, 'plan.md')} 의 현재 단계 확인`],
        artifacts: [taskDirRel(user, name)],
        ...(doneOnMainVerdict || adopted ? {
          extra: { ...(doneOnMainVerdict ? { doneOnMain: doneOnMainVerdict } : {}), ...(adopted ? { areaAdopted: area } : {}) },
        } : {}),
      }));
    } else {
      console.log(`${verb}: ${taskLabel(user, name)}`);
      if (adopted) console.log(`area adopted: ${area}`);
      printTaskNextActions(user, name, { activated: true });
    }
    return;
  }

  // 고른 프로필은 지금 있어야 한다 — 오타를 생성 때 잡는다. 디렉터리를 만들기 전에 본다.
  if (reviewer !== undefined) {
    const loaded = await loadReviewersConfig(ctx.targetDir);
    const cause = loaded.error
      ?? (findProfile(loaded.config, reviewer) ? null : `${REVIEWERS_REL} profiles 에 "${reviewer}" 가 없음`);
    if (cause) {
      return emitTaskError(json, '리뷰 프로필을 확인할 수 없음', buildErrorPacket({
        cause,
        retry: `${REVIEWERS_REL} 에 { "profiles": { "${reviewer}": { "engine": "codex", "model": "<id>" } } } 를 두거나 있는 프로필 이름으로 재실행`,
        alternatives: ['프로필 없이 만들려면 `--reviewer` 를 뺀다 — 엔진을 생략한 review 는 개인 설정 → reviewers.json default → claude/opus 를 쓴다'],
        safeDefault: 'task 디렉터리도 meta 도 .harness/active.json 도 바뀌지 않는다',
        stop: '없는 프로필을 spec 에 쓰지 말 것',
      }));
    }
  }

  // `clean` 의 시작점. 템플릿 파일을 쓰기 **전** HEAD 다 — 생성 1회만 찍고 재활성화·reopen 은 meta 를 펼쳐 쓰므로 밀리지 않는다.
  const baseSha = await headSha(ctx.targetDir);

  await mkdir(dir, { recursive: true });
  await writeText(taskFilePath(ctx.targetDir, user, name, 'spec.md'), taskSpecTemplate(name, { reviewer }));
  await writeText(taskFilePath(ctx.targetDir, user, name, 'plan.md'),
    taskPlanTemplate(name, noReviewGate ? {} : { reviewGateUser: user }));
  await writeText(taskFilePath(ctx.targetDir, user, name, 'handoff.md'), taskHandoffTemplate(name));
  await writeText(taskFilePath(ctx.targetDir, user, name, 'artifact.md'), taskArtifactTemplate(name));

  // 판정 창의 시작점. 생성 시 1회만 찍고 meta에 굳힌다 — 재활성화(위 분기)는 `switchedAt`만
  // 갱신하고 이 값은 건드리지 않는다. 둘이 갈라지는 순간이 done 가드 오탐의 원인이었다.
  const firstActivatedAt = new Date().toISOString();

  await writeActive(ctx.targetDir, {
    user, task: name,
    path: taskDirRel(user, name),
    switchedAt: firstActivatedAt,
  });
  await writeActivationHandoff(ctx.targetDir, user, name, date);

  // Per-task state only. The shared ledger (docs/task_summary.md and the user index)
  // is rendered by `harness-team summary`; writing it here is what made every parallel
  // branch collide on the same line.
  await writeText(taskFilePath(ctx.targetDir, user, name, 'meta.json'), taskMetaTemplate(user, name, date, firstActivatedAt, area, baseSha));

  if (json) {
    emitObservation(buildEnvelope({
      command: 'task',
      status: 'success',
      summary: `created: ${taskDirRel(user, name)}/`,
      nextActions: [`/harness-spec으로 ${taskFileRel(user, name, 'spec.md')} 초안 생성 (또는 직접 작성, Ambiguity 자가진단 포함)`],
      artifacts: ['spec.md', 'plan.md', 'handoff.md', 'artifact.md', 'meta.json']
        .map(kind => taskFileRel(user, name, kind)),
      ...(doneOnMainVerdict ? { extra: { doneOnMain: doneOnMainVerdict } } : {}),
    }));
  } else {
    console.log(`created: ${taskDirRel(user, name)}/`);
    console.log(`active: ${taskLabel(user, name)}`);
    if (reviewer !== undefined) console.log(`reviewer: ${reviewer} (spec Done evidence — 엔진을 생략한 review 가 이 프로필을 쓴다)`);
    if (!noReviewGate) console.log(`review gate: ${taskFileRel(user, name, 'plan.md')} 첫 단계 — 사용자 승인 뒤에만 [x]`);
    printTaskNextActions(user, name);
  }
}

export async function runList(ctx, { branchOnly = listBranchOnlyTasks } = {}) {
  const areaFilter = ctx.flags && ctx.flags.area;
  const local = (await exists(docsPath(ctx.targetDir))) ? await listTaskRefs(ctx.targetDir) : null;
  if (local) await printLocalList(ctx, local, areaFilter);
  else console.log('(no docs/)');
  if (!(ctx.flags && ctx.flags.remote)) return;

  // opt-in 원격 절 — fetch 하지 않는다(마지막 fetch 기준). 실패는 한 줄로 알리고 exit code 에 영향을 주지 않는다.
  const exclude = new Set((local ?? []).map(({ user, task }) => taskLabel(user, task)));
  const result = await branchOnly(ctx.targetDir, { exclude, withMeta: areaFilter !== undefined });
  if (!result.ok) { console.log('branch-only: 원격 스캔 건너뜀 (git·origin 없음 또는 git 오류)'); return; }
  console.log('branch-only (origin, 마지막 fetch 기준):');
  const rows = result.tasks.filter(({ meta }) =>
    areaFilter === undefined || (meta && typeof meta.area === 'string' ? meta.area : null) === areaFilter);
  for (const { user, task, branches } of rows) console.log(`  ${taskLabel(user, task)}  (${branches.join(', ')})`);
  if (!rows.length) console.log('  (none)');
}

async function printLocalList(ctx, refs, areaFilter) {
  const active = await readActive(ctx.targetDir);
  let shown = 0;
  for (const { user, task } of refs) {
    // area 는 meta 에만 산다 — 원장 추론으로 복구할 대상이 아니다.
    const meta = await readTaskMeta(ctx.targetDir, user, task);
    const area = meta && typeof meta.area === 'string' ? meta.area : null;
    if (areaFilter !== undefined && area !== areaFilter) continue;
    const isActive = active && active.user === user && active.task === task;
    console.log(`${isActive ? '*' : ' '} ${taskLabel(user, task)}${area ? `  [${area}]` : ''}`);
    shown++;
  }
  if (!shown) console.log('(no tasks)');
}

// Extract file paths from `git status --porcelain -z` output: strip the 2-char status +
// space prefix and, for a rename/copy, also take the source path from the next NUL field.
// Used by the done-guard to tell real uncommitted work from hook-generated files.
export function parsePorcelainPaths(stdout) {
  // `git status --porcelain -z` 를 읽는다. `-z` 가 아닌 기본 출력은 ASCII 밖 경로를 C-style octal 로
  // **인용**하므로(`"docs/\355\225\234…"`), 바깥 따옴표만 벗기는 파서는 원문과 영영 일치하지 않는다.
  // 그 불일치가 곧 done 가드의 오탐이다 — 훅이 쓴 handoff 경로가 제외 집합과 안 맞아 "실제 dirty" 로
  // 계산돼 종결이 영구히 막힌다. user 이름은 `.harness/config.json` 의 자유 입력으로도 들어오므로
  // (`member.sanitize` 를 거치지 않는 경로다) 비-ASCII 는 가정이 아니라 실제 입력이다. (2026-09-11 codex P2)
  //
  // `-z` 형식: 항목마다 `XY <path>`, rename/copy 는 그 다음 필드가 **원본**이다 (`R  new\0old\0`).
  // rename 은 두 경로 모두 돌려준다 — 목적지만 남기면 `src/real.md -> docs/<u>/<u>-handoff.md` 같은
  // staged rename 이 handoff 제외에 통째로 삼켜져 가드가 원본의 삭제를 못 본다.
  const fields = stdout.split('\0');
  const out = [];
  for (let i = 0; i < fields.length; i++) {
    const entry = fields[i];
    if (entry.length <= 3) continue;
    const status = entry.slice(0, 2);
    out.push(entry.slice(3));
    if (/[RC]/.test(status) && fields[i + 1]) out.push(fields[++i]);
  }
  return out;
}

// spec의 `## Done evidence` 선언. `boundary check`의 `not-configured` 전례를 따른다 —
// 선언이 없으면 기본값을 쓰고, 깨져 있으면 invalid를 돌려 done이 차단 사유로 보고한다.
// 조용히 기본값으로 폴백하면 선언 자체가 무력해진다.
const DONE_EVIDENCE_RE = /^## Done evidence[ \t]*\r?\n(?:[ \t]*\r?\n)*```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/m;
// 닫는 fence가 없어도 "선언을 쓰려던 흔적"은 invalid로 잡는다 — fail-open 방지.
// (템플릿처럼 섹션 전체가 <!-- --> 주석 안이면 ```json이 heading 바로 다음에 오지 않아 매치하지 않는다.)
const DONE_EVIDENCE_OPEN_RE = /^## Done evidence[ \t]*\r?\n(?:[ \t]*\r?\n)*```json[ \t]*\r?\n/m;

// tests도 기본 OFF(2026-11-02, D11 정정) — 강제는 PR의 task 문서 하나뿐이고, 테스트 가드는 팀이 `required`로 켠다.
// `skip`은 `optional`과 같은 뜻으로 남긴다 — 이미 선언된 spec을 invalid로 만들지 않기 위해서다.
// review는 마커 신뢰 기반이라 부분 검증뿐이고, 전체 강제는 `--force` 훈련이 되므로 기본 OFF.
// verify도 같은 이유로 기본 OFF — review와 달리 검증 프레이밍 kind 접미사 마커만 센다.
export const DONE_EVIDENCE_DEFAULT = { tests: 'optional', review: 'optional', verify: 'optional' };

const DONE_EVIDENCE_VALUES = {
  tests: ['required', 'optional', 'skip'],
  review: ['required', 'optional'],
  verify: ['required', 'optional'],
};

export function parseDoneEvidenceDeclaration(spec) {
  const match = spec.match(DONE_EVIDENCE_RE);
  if (!match) {
    if (DONE_EVIDENCE_OPEN_RE.test(spec)) {
      return { status: 'invalid', reason: '```json 블록이 닫히지 않음' };
    }
    return { status: 'not-configured', ...DONE_EVIDENCE_DEFAULT };
  }

  let declaration;
  try {
    declaration = JSON.parse(match[1]);
  } catch (err) {
    return { status: 'invalid', reason: `JSON 파싱 실패: ${err.message}` };
  }
  if (declaration === null || typeof declaration !== 'object' || Array.isArray(declaration)) {
    return { status: 'invalid', reason: 'object가 아님' };
  }
  if (declaration.version !== 1) {
    return { status: 'invalid', reason: '"version": 1 이 필요함' };
  }

  // `reviewer`(A6-1)는 요건이 아니라 이 task 의 리뷰 프로필 이름이다 — 가드는 값의 모양만 보고 프로필 존재는 `review` 가
  // 실행 때 판정한다(done 가드를 reviewers.json 에 묶지 않는다). 이 키를 모르는 옛 CLI 의 done 은 여기서 막힌다(CHANGELOG).
  const unknown = Object.keys(declaration).filter(k => k !== 'version' && k !== 'scenarios' && k !== 'reviewer' && !(k in DONE_EVIDENCE_VALUES));
  if (unknown.length) {
    return { status: 'invalid', reason: `알 수 없는 키: ${unknown.join(', ')}` };
  }

  const resolved = { ...DONE_EVIDENCE_DEFAULT };
  for (const [key, allowed] of Object.entries(DONE_EVIDENCE_VALUES)) {
    if (declaration[key] === undefined) continue;
    if (!allowed.includes(declaration[key])) {
      return { status: 'invalid', reason: `"${key}"는 ${allowed.join(' | ')} 중 하나여야 함` };
    }
    resolved[key] = declaration[key];
  }
  if (declaration.reviewer !== undefined) {
    if (typeof declaration.reviewer !== 'string' || !declaration.reviewer.trim()) {
      return { status: 'invalid', reason: '"reviewer"는 .harness/reviewers.json 프로필 이름(비어 있지 않은 문자열)이어야 함' };
    }
    resolved.reviewer = declaration.reviewer;
  }
  if (declaration.scenarios !== undefined) {
    const reason = scenariosIssue(declaration.scenarios);
    if (reason) return { status: 'invalid', reason };
    resolved.scenarios = declaration.scenarios;
  }
  return { status: 'configured', ...resolved };
}

// R2 시나리오(harness-cycle §4-1b). 증거가 빠진 시나리오는 선언 자체가 invalid다 — R2 1행
// "모든 시나리오에 증거가 연결돼 있다"를 파서가 판정하므로 `scenario check`와 `done`이 같은 판정을 쓴다.
export const SCENARIO_KEYS = ['id', 'given', 'when', 'then', 'test', 'cmd'];

function scenariosIssue(scenarios) {
  if (!Array.isArray(scenarios) || !scenarios.length) return '"scenarios"는 비어 있지 않은 배열이어야 함';
  const ids = new Set();
  for (const [i, s] of scenarios.entries()) {
    if (s === null || typeof s !== 'object' || Array.isArray(s)) return `scenarios[${i}]가 object가 아님`;
    const label = typeof s.id === 'string' && s.id.trim() ? s.id : `scenarios[${i}]`;
    const unknown = Object.keys(s).filter(k => !SCENARIO_KEYS.includes(k));
    if (unknown.length) return `시나리오 ${label}: 알 수 없는 키 ${unknown.join(', ')}`;
    const missing = SCENARIO_KEYS.filter(k => typeof s[k] !== 'string' || !s[k].trim());
    if (missing.length) return `시나리오 ${label}: ${missing.join(', ')}가 비어 있지 않은 문자열이어야 함 (증거 미연결)`;
    if (ids.has(s.id)) return `시나리오 ${label}: id 중복`;
    ids.add(s.id);
  }
  return null;
}

// 언어 무관 소스 확장자 화이트리스트. 문서(.md)·설정(.json/.yml)만 바뀐 task에서는
// source=false가 되어 테스트 작성 체크가 아예 발동하지 않는다.
const SOURCE_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'tsx', 'jsx', 'py', 'go', 'rb', 'java', 'kt', 'swift',
  'c', 'h', 'cpp', 'cc', 'cs', 'rs', 'sh', 'php', 'scala', 'm', 'mm', 'dart',
]);

// 산문 문서 확장자. `tests/`·`specs/` 아래여도 산문은 테스트 정의가 아니다.
// 기준은 "**문서로만** 쓰이는 포맷인가"다 — `json`/`yml`/`txt`는 `tests/fixtures/expected.txt`처럼
// golden·fixture로도 흔히 쓰이므로 일부러 뺐다. 제외하면 fixture만 고친 정직한 작업이 차단된다.
// `md`는 예외적으로 넣는다: 실제로 막아야 하는 `docs/**/specs/*.md`가 md이기 때문이며,
// 그 대가로 markdown golden fixture는 증거에서 빠진다(통과가 아니라 차단 쪽 대가 — 아래 주석 참조).
const PROSE_EXTENSIONS = new Set([
  'md', 'mdx', 'markdown', 'rst', 'adoc', 'asciidoc', 'textile', 'org', 'tex', 'typ',
]);

// 확장자만 뽑는다. 확장자 없는 파일(`Makefile`)과 dotfile(`.eslintrc`)은 null.
// 끝의 점은 떼고 본다 — `README.md.`이 확장자 없는 파일로 보여 산문 판정을 빠져나가면 안 된다.
function fileExtension(path) {
  const base = path.slice(path.lastIndexOf('/') + 1).replace(/\.+$/, '');
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : null;
}

// dotfile은 도구 설정이지 테스트 정의가 아니다 — `tests/.gitignore`가 테스트 증거로 세어지면 안 된다.
function isDotfile(path) {
  return path.slice(path.lastIndexOf('/') + 1).startsWith('.');
}

// 두 규칙은 신호의 세기가 달라 확장자 조건도 다르다 — 같은 조건을 쓰면 한쪽이 반드시 틀린다.
function isTestPath(path) {
  const ext = fileExtension(path);
  // (1) 디렉터리 규칙 — 경로가 스스로 "테스트"라고 말하는 **강한** 신호다. 여기서는 산문 문서만
  // 걷어낸다. 코드 확장자 화이트리스트로 좁히면 `tests/foo.test.mts`·`tests/run-e2e`처럼
  // 목록 밖 확장자·무확장자 테스트가 증거에서 빠져 **정직한 작업을 차단**한다(codex 리뷰 P2).
  if (/(^|\/)(tests?|__tests__|specs?)(\/|$)/i.test(path)) {
    if (isDotfile(path)) return false;
    return !(ext !== null && PROSE_EXTENSIONS.has(ext));
  }
  // (2) basename 규칙 — 이름의 우연한 일치라 **약한** 신호다. 코드 확장자만 인정한다.
  // 이 조건이 없으면 모든 task가 커밋하는 `<name>-spec.md`가 테스트로 세어져 가드가 죽는다.
  if (ext === null || !SOURCE_EXTENSIONS.has(ext)) return false;
  const base = path.slice(path.lastIndexOf('/') + 1);
  // `foo.test.ts`, `foo_test.go`, `foo-spec.rb`, 그리고 `FooTests.swift` 류.
  return /(^|[._-])(test|spec)s?\.[^.]+$/i.test(base) || /(Test|Tests|Spec|Specs)\.[^.]+$/.test(base);
}

// git이 non-ASCII 경로를 C-quote("...")로 감싸 출력해도 분류가 깨지지 않게 벗긴다.
function normalizeGitPath(raw) {
  const unquoted = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  return unquoted.replace(/\\/g, '/');
}

// 테스트 판정이 소스 판정보다 우선한다 — `foo.test.ts`는 소스 변경으로 세지 않는다.
export function classifyChangedPaths(paths) {
  let source = false;
  let test = false;
  for (const raw of paths) {
    const path = normalizeGitPath(raw);
    if (isTestPath(path)) { test = true; continue; }
    const ext = fileExtension(path);
    if (ext !== null && SOURCE_EXTENSIONS.has(ext)) source = true;
  }
  return { source, test };
}

// `git log --reverse --name-status -M` 출력을 경로별 **창 끝 상태**로 접는다. 경로 목록만 보면 삭제된 테스트도
// "테스트 변경"으로 세어져, 실패하던 테스트를 지운 커밋이 증거가 됐다(2026-10-17). 커밋 단위로 보면 "고친 뒤 지움"이
// 앞 커밋의 수정으로 증거가 남으므로 마지막 상태로 판정한다. 삭제 = 창 이전부터 있던 테스트 경로가 창 끝에 없고,
// 그 내용이 이름 변경으로 옮겨 가 살아 있지도 않은 것. 출신은 경로 이름이 아니라 이름 변경을 따라가는 내용으로 본다 —
// 이름으로 보면 창 안에서 만들고 지운 이름을 기존 테스트가 이어받아 지워질 때 놓친다(codex 리뷰 P2). 복사본은 새 파일이다.
// live는 테스트 증거, live+deleted는 소스 판정(삭제한 소스도 소스 변경 — 종전 그대로), deletedTests는 차단 사유로 간다.
const BORN_IN_WINDOW = new Set(['A', 'R+', 'C+']);

export function foldNameStatus(stdout) {
  const first = new Map();   // 경로 → 첫 등장 상태. BORN_IN_WINDOW면 창 안에서 생긴 경로다.
  const last = new Map();    // 경로 → 창 끝 상태('D' 삭제, 'R-' 이름 변경으로 떠남)
  const carries = new Map(); // 현재 경로 → 그 경로가 실어 나르는 창 이전 경로
  const see = (path, state) => {
    if (!first.has(path)) {
      first.set(path, state);
      if (!BORN_IN_WINDOW.has(state)) carries.set(path, path);
    }
    last.set(path, state);
  };
  for (const line of stdout.split('\n')) {
    const [status = '', from, to] = line.split('\t');
    if (!status || !from) continue;
    const code = status[0];
    if (code === 'R' && to) {
      see(from, 'R-');
      const origin = carries.get(from);
      carries.delete(from);
      see(to, 'R+');
      if (origin === undefined) carries.delete(to); else carries.set(to, origin);
    } else if (code === 'C' && to) {
      see(to, 'C+');
    } else {
      see(from, code);
      if (code === 'D' || code === 'A') carries.delete(from);
    }
  }
  const live = [];
  const deleted = [];
  for (const [path, state] of last) {
    if (state === 'D') deleted.push(path);
    else if (state !== 'R-') live.push(path);
  }
  const survivors = new Set(live.map(p => carries.get(p)).filter(Boolean));
  const deletedTests = [];
  for (const [raw, state] of first) {
    if (BORN_IN_WINDOW.has(state) || !['D', 'R-'].includes(last.get(raw)) || survivors.has(raw)) continue;
    const path = normalizeGitPath(raw);
    if (isTestPath(path)) deletedTests.push(path);
  }
  return { live, deleted, deletedTests };
}

// 계약은 ISO8601 — Date.parse는 '1'(→2000-12-31)이나 '9999'(→9999년) 같은 비계약 값도
// 시각으로 받아들인다. 형태를 먼저 보지 않으면 깨진 값이 degrade가 아니라 엉뚱한 창이 된다.
const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

// 문자열만 시각 후보다. 손으로 고친 meta 의 `{"toString": 1}` 같은 객체는 정규식의 문자열 변환에서 TypeError 를 던져
// done 가드·pr-check 를 통째로 죽였고, 배열(`["2026-…"]`)은 문자열로 변환돼 시각으로 통과했다(codex 리뷰 P2, ship-review-nudge).
function parseIsoInstant(value) {
  return typeof value === 'string' && ISO_INSTANT_RE.test(value) ? Date.parse(value) : NaN;
}

// artifact에 남는 리뷰 마커: <!-- harness:review kind=codex scope=worktree tip=<sha> at=<ISO> -->
// 섹션 파싱은 취약하므로 파일 전체를 스캔한다. 형식이 깨진 마커는 없는 것과 같이 취급한다.
// 줄 맨 앞(열 0)에 단독으로 있고 열 0 에서 연 코드 fence 밖인 것만 기록이다 — CLI 가 쓰는 형태다. 리뷰 블록 안 엔진
// 출력(shipcheck S4 근거 등)이 인용한 마커가 기록으로 세지던 누수를 막는다(ship-review-nudge). 산문·표·목록·인용 안
// 마커는 열 0 조건에서 빠지므로 중첩 fence 를 해석하지 않는다. 한계: 들여 연 fence 안의 열 0 마커는 센다.
const REVIEW_MARKER_LINE_RE = /^<!--\s*harness:review\s+([^>]*?)-->\s*$/;
// 백틱 fence 의 info string 에는 백틱이 없다 — "```npm test```" 한 줄은 fence 가 아니다.
const FENCE_OPEN_RE = /^(`{3,}(?=[^`]*$)|~{3,})/;
const FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

// verify 증거로 인정되는 검증 프레이밍 kind 접미사. 열거의 정본은 commands/harness-review.md
// 5단계다 — src 상수와의 동기화는 pin 테스트가 강제한다. 엔진 자리는 custom 엔진 이름이 올 수
// 있어 열거할 수 없으므로 접미사만 대조한다. 일반 review 증거는 현행대로 kind 비대조다.
export const VERIFY_KIND_SUFFIXES = ['adversarial', 'testcritic', 'shipcheck', 'contrarian', 'simplifier', 'scenario'];
const VERIFY_KIND_RE = new RegExp(`-(?:${VERIFY_KIND_SUFFIXES.join('|')})$`);

// 가드 밖에서도 같은 판정이 필요하다 — `migrate --adopt-reviews` 가 "채택하면 잃는 검증 증거"를
// 셀 때 이 함수를 쓴다. 정규식을 복제하면 접미사 열거가 바뀔 때 사용자가 보는 수와 가드가 세는 수가 갈라진다.
// 아직 **추적 중인** user handoff(전환 전 저장소). 무시 목록에 올려도 git 은 추적 중인 파일을 계속 추적하므로
// `git rm --cached` 전까지 병렬 PR 충돌은 그대로다 — doctor 가 경고하고 migrate 가 안내하는 근거다.
// 경로는 targetDir 기준이다(`-C targetDir` 의 pathspec·출력 모두 cwd 기준). git 이 없거나 저장소가 아니면 [].
// glob 은 같은 깊이의 다른 `*-handoff.md` 도 맞으므로 파일명이 정확히 `<user>-handoff.md` 인 것만 남긴다 —
// 무관한 추적 파일을 `git rm --cached` 하라고 안내하면 안 된다(2026-09-27 codex P2).
export async function trackedUserHandoffs(targetDir) {
  try {
    const { stdout } = await pexec('git', ['-C', targetDir, 'ls-files', '-z', '--', `:(glob)${USER_HANDOFF_IGNORE}`], { maxBuffer: 1024 * 1024 });
    return stdout.split('\0').filter(Boolean)
      .filter(p => { const [, user, file] = p.split('/'); return file === `${user}-handoff.md`; })
      .sort();
  } catch {
    return [];
  }
}

// user handoff 가 이 설치의 무시 규칙에 걸리는가. 추적 해제만 하고 무시 줄이 없으면 다음 `git add -A` 가 다시
// 추적한다(2026-09-27 codex P2). 실제 user 이름과 무관하게 깊이 2 probe 경로로 판정한다. 저장소가 아니면(128) null.
export async function userHandoffIgnored(targetDir) {
  const probe = userHandoffRel('harness-probe');
  try {
    await pexec('git', ['-C', targetDir, 'check-ignore', '-q', '--no-index', probe]);
    return true;
  } catch (err) {
    return err && err.code === 1 ? false : null;
  }
}

// `done` 가드와 scope 판정이 dirty 로 세지 않는 handoff 두 파일. user handoff 는 활성화·종결이 쓰는 로컬 렌더링이다.
// task handoff 는 옛 CLI 의 post-commit 훅이 아직 쓴다 — PATH CLI 와 플러그인의 갱신 주체가 달라 버전이 갈리면 막히고,
// 빠져나오는 길이 handoff 만 담는 커밋뿐이다. 임시 제외다: 옛 훅을 쓰는 설치가 없다고 판단되는 릴리스에서 지운다.
export function handoffRelPaths(user, task) {
  return new Set([
    taskFileRel(user, task, 'handoff.md'),
    userHandoffRel(user),
  ]);
}

// git 이 내는 경로(`status --porcelain`·`diff-tree`)는 저장소 **루트** 기준이고 handoff·plan 경로는 targetDir
// 기준이다. 하네스를 하위 디렉터리(모노레포 패키지)에 설치하면 둘이 영영 일치하지 않으므로, 비교 집합 쪽에
// targetDir 의 루트 기준 접두를 붙인다(git 이 직접 계산 — realpath·symlink 차이를 타지 않는다).
// dirty 범위를 targetDir 아래로 좁히지 않는다: 설치 밖의 미커밋 변경도 종전대로 가드가 본다.
// 읽지 못하면 빈 접두 — 루트 설치본의 종전 동작이다.
export async function repoPrefix(targetDir) {
  try {
    const { stdout } = await pexec('git', ['-C', targetDir, 'rev-parse', '--show-prefix'], { maxBuffer: 1024 * 1024 });
    return stdout.replace(/\n$/, '');
  } catch { return ''; }
}

export function isVerifyKind(kind) {
  return VERIFY_KIND_RE.test(kind ?? '');
}

// spec 선언에 따라 verify 증거로 세는 kind. 시나리오를 선언한 task는 R2 루브릭(-scenario)만 센다 —
// 다른 프레이밍은 "증거가 Then을 검증하는가"를 묻지 않으므로 R2를 증명하지 않는다.
// 가드와 `migrate --adopt-reviews`가 같은 판정을 써야 사용자가 보는 수와 가드가 세는 수가 갈라지지 않는다.
export function verifyEvidencePredicate(evidence) {
  return evidence && evidence.scenarios ? (kind => /-scenario$/.test(kind ?? '')) : isVerifyKind;
}

// `meta.reviews[]` 항목을 마커와 같은 형태 `{ kind, at, scope, tip }`로 정규화한다. 손으로 고쳐
// 깨진 항목(kind 없음·at 비ISO)은 마커 파서와 같은 규약으로 없는 것 취급 — fail-open 이 아니라
// "그 항목은 증거가 아니다"이므로 verify 가드는 더 엄격해진다.
export function parseMetaReviews(reviews) {
  const out = [];
  for (const r of Array.isArray(reviews) ? reviews : []) {
    if (!r || typeof r !== 'object' || typeof r.kind !== 'string' || !r.kind) continue;
    // 실패한 실행은 증거가 아니다 — 쓰는 쪽(runReview)이 이미 거르지만 읽는 쪽도 같은 규약을 지킨다.
    if (r.exitCode !== undefined && r.exitCode !== 0) continue;
    const at = parseIsoInstant(r.at);
    if (Number.isNaN(at)) continue;
    out.push({ kind: r.kind, at, scope: r.scope ?? null, tip: r.tip ?? null });
  }
  return out;
}

export function parseReviewMarkers(artifact) {
  const markers = [];
  let fence = null;
  for (const line of artifact.split(/\r?\n/)) {
    if (fence) {
      const close = line.match(FENCE_CLOSE_RE);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = line.match(FENCE_OPEN_RE);
    if (open) { fence = open[1]; continue; }
    const match = line.match(REVIEW_MARKER_LINE_RE);
    if (!match) continue;
    const attrs = {};
    for (const kv of match[1].matchAll(/([a-z][a-z0-9-]*)=("[^"]*"|\S+)/gi)) {
      attrs[kv[1].toLowerCase()] = kv[2].replace(/^"|"$/g, '');
    }
    const at = parseIsoInstant(attrs.at);
    if (!attrs.kind || Number.isNaN(at)) continue;
    markers.push({ kind: attrs.kind, at, scope: attrs.scope ?? null, tip: attrs.tip ?? null });
  }
  return markers;
}

// 판정 창(evidence window) — "이 task의 작업 구간"의 시작.
// active.json의 `switchedAt`은 *마지막 활성화* 시각이라 재활성화·task 전환이 창을 초기화하고,
// 이미 만족된 증거를 창 밖으로 밀어냈다. `meta.firstActivatedAt`은 생성 시 1회만 기록되므로
// 몇 번을 오가도 창이 움직이지 않는다.
// 완료가 만료(reopen)되면 창은 그 만료 시각에서 다시 시작한다 — 새 라운드의 완료는 새 증거로
// 재야 하고, 옛 firstActivatedAt을 그대로 쓰면 `--since`가 지난 라운드까지 훑어 가드가 통과 전용이 된다.
// `reopenedAt`이 없으면(한 번도 만료되지 않은 task) 종전대로 firstActivatedAt이 창의 시작이다.
// 후보를 좁은 것부터 늘어놓고 **처음 유효한 값**을 창으로 쓴다. 값이 깨졌다고 창을 통째로
// 버리면 리뷰 마커 신선도·커밋·테스트 시각 가드가 전부 꺼져(fail-open) 손상된 기계 상태가
// 가드를 무력화한다 — 더 넓지만 유효한 창이 남아 있으면 그쪽으로 내려간다.
// 유효한 후보가 하나도 없을 때만(구 task 등) 시각 비교를 포기한다. (2026-09-06 Codex 리뷰 P2)
//
// 가드 밖에서도 이 창을 쓴다 — `migrate --adopt-reviews`가 "채택하면 잃는 증거"를 셀 때 가드와
// **같은 창·같은 파서**를 써야 사용자가 보는 수와 가드가 세는 수가 갈라지지 않는다. 그래서 추출했다.
export function evidenceWindowStart(meta) {
  for (const candidate of [meta && meta.reopenedAt, meta && meta.firstActivatedAt]) {
    const parsed = parseIsoInstant(candidate);
    if (Number.isNaN(parsed)) continue;
    return { at: parsed, iso: candidate };
  }
  return { at: null, iso: null };
}

// 통과 출력의 보장 범위 한 줄. `done:`은 "테스트가 통과했다"로 읽히기 쉽지만 가드는 문서·커밋·(선언 시)
// 파일 변경만 본다 — 이번 실행에서 실제로 돈 가드와 꺼진 가드를 나눠 적어 과신을 막는다. 차단하지 않는다(D11).
export function describeDoneScope({ evidence, isGitRepo, windowKnown, hasReviewEvidence = false, hasCommitGates = false }) {
  const checked = ['plan 체크박스', 'artifact 작성'];
  const unchecked = [];
  if (isGitRepo) checked.push('미커밋 변경');
  else unchecked.push('git 신호(저장소 아님)');
  const timed = isGitRepo && windowKnown;
  if (isGitRepo && !windowKnown) unchecked.push('커밋·테스트 시각 가드(판정 창 없음)');
  if (timed) checked.push('task 이후 커밋');
  const labels = { tests: '테스트 파일 변경', review: '리뷰 실행 기록', verify: '검증 리뷰 기록' };
  for (const [key, label] of Object.entries(labels)) {
    const value = evidence[key] ?? DONE_EVIDENCE_DEFAULT[key];
    if (value !== 'required') unchecked.push(`${label}(${key}: ${value})`);
    else if (key !== 'tests' || timed) checked.push(label);
  }
  unchecked.push('테스트 실행 결과·리뷰 내용');
  return `보장 범위 — 확인: ${checked.join(' · ')} | 확인 안 함: ${unchecked.join(' · ')}`
    + ` | 정보: 리뷰 증거 ${hasReviewEvidence ? '있음' : '없음'} · 커밋 게이트 ${GATES_REL} ${hasCommitGates ? '있음' : '없음'}`;
}

// `done` 가드의 판정 한 곳 — `done`(활성 task)과 `pr-check --pre-push`(plan 이 전부 체크된 변경 task)가 공유한다.
// 작업 트리·`git log` 를 읽으므로 작업 트리가 판정 대상 커밋과 같을 때만 의미가 있다.
export async function collectDoneIssues(targetDir, active) {
  const { user, task } = active;
  const issues = [];

  const meta = await readTaskMeta(targetDir, user, task);
  const { at: windowStart, iso: windowStartIso } = evidenceWindowStart(meta);

  // spec 선언 — 없으면 기본값(tests·review·verify 모두 미검사), 깨져 있으면 그 자체가 차단 사유.
  let evidence = { status: 'not-configured', ...DONE_EVIDENCE_DEFAULT };
  try {
    const specPath = taskFilePath(targetDir, user, task, 'spec.md');
    evidence = parseDoneEvidenceDeclaration(await readFile(specPath, 'utf8'));
  } catch { /* spec.md 없음 → 기본값 유지 */ }
  if (evidence.status === 'invalid') {
    issues.push(`spec의 \`## Done evidence\` 선언이 올바르지 않음 (${evidence.reason})`);
  }

  // plan.md: unchecked boxes remaining
  try {
    const planPath = taskFilePath(targetDir, user, task, 'plan.md');
    const planContent = await readFile(planPath, 'utf8');
    // Match only line-leading checkboxes, so inline/prose mentions of `- [ ]`
    // (e.g. text describing the guard itself) don't trigger a false positive.
    // 빈 plan 은 미완 체크박스가 없어 통과했다 — 미완 단계를 남긴 plan 이 0바이트로 커밋된 실례(bb93755, task empty-doc-guard).
    if (!planContent.trim()) {
      issues.push('plan.md가 비어 있음 (단계 없음)');
    } else if (planHasOpenBoxes(planContent)) {
      issues.push('plan.md에 미완 체크박스(`- [ ]`)가 남아 있음');
    } else if (!closureFromContent({ plan: planContent, meta: null }).closed) {
      // 종결은 plan 에서 파생된다(done-derive R1) — 체크된 단계가 없으면 머지해도 닫히지 않는다.
      issues.push('plan.md에 체크된 단계(`- [x]`)가 없음');
    }
  } catch {
    // 종결은 plan 에서 파생된다(done-derive R1) — plan 이 없으면 머지해도 닫히지 않으므로 `done` 통과가 거짓 약속이 된다(codex 리뷰 P2, 2026-11-19).
    issues.push('plan.md가 없음 (종결 판정 불가 — 단계를 적고 체크)');
  }

  // artifact.md: missing or still the untouched template
  const artifactPath = taskFilePath(targetDir, user, task, 'artifact.md');
  let artifactContent = null;
  if (!(await exists(artifactPath))) {
    issues.push('artifact.md가 없음 (결과/학습 미기록)');
  } else {
    artifactContent = await readFile(artifactPath, 'utf8');
    if (!artifactContent.trim()) {
      issues.push('artifact.md가 비어 있음 (결과/학습 미기록)');
    } else if (artifactContent.trim() === taskArtifactTemplate(task).trim()) {
      issues.push('artifact.md가 템플릿 그대로임 (내용 없음)');
    }
  }

  // 리뷰·검증 증거 — 존재는 통과 출력에도 쓰되, required를 선언한 task만 차단한다.
  // 증거 출처는 둘이다. (1) `meta.reviews[]` — `harness-team review`가 성공한 실행마다 쓰는
  // harness 소유 기록. (2) artifact 마커 — 에이전트가 손으로 남기던 종전 방식.
  // meta에 `reviews` 키가 있으면(CLI가 한 번이라도 썼거나 새 템플릿) verify는 (1)만 센다 —
  // "리뷰를 안 돌리고 마커만 쓰기"를 절차 안의 지름길에서 harness 상태를 손대는 고의로 옮긴다.
  // 키가 없는 구 task는 종전대로 (2)로 판정한다. review는 어느 쪽이든 인정한다(손으로 돌린
  // 리뷰의 산문 기록을 계속 받는다). 리뷰 "품질"은 여전히 검증하지 않는다 — 실행됐다는 사실뿐이다.
  const markers = artifactContent ? parseReviewMarkers(artifactContent) : [];
  const cliOwned = Boolean(meta && Array.isArray(meta.reviews));
  const cliReviews = cliOwned ? parseMetaReviews(meta.reviews) : [];
  // 창을 모르면(구 task) 시각 비교를 포기하고 존재만 본다.
  const inWindow = m => windowStart === null || m.at >= windowStart;
  const freshMarkers = markers.filter(inWindow);
  const freshCli = cliReviews.filter(inWindow);
  const hasReviewEvidence = freshMarkers.length > 0 || freshCli.length > 0;
  if (evidence.review === 'required' || evidence.verify === 'required') {
    if (evidence.review === 'required' && !hasReviewEvidence) {
      issues.push('spec이 `review: required`인데 이 task 기간의 리뷰 마커가 artifact에 없음 (meta.reviews에도 없음 — `harness-team review` 실행)');
    }
    // verify는 검증 프레이밍 kind만 센다 — 검증 마커는 review도 겸하지만 역은 성립하지 않는다.
    // 가드는 존재·kind·시각만 읽는다(D6: finding 내용 판정은 결정론 게이트 밖).
    const verifySource = cliOwned ? freshCli : freshMarkers;
    const scenarioTask = Boolean(evidence.scenarios);
    const counts = verifyEvidencePredicate(evidence);
    if (evidence.verify === 'required' && !verifySource.some(m => counts(m.kind))) {
      const where = cliOwned
        ? '검증 항목이 meta.reviews에 없음 (`harness-team review <engine> --framing <접미사>` 실행, testcritic 은 `--rubric` 추가 — 손으로 쓴 artifact 마커는 세지 않는다)'
        : '검증 마커가 artifact에 없음 (검증 프레이밍 리뷰 실행 후 기록)';
      const allowed = scenarioTask
        ? 'scenarios 선언 task는 -scenario 만 — `--framing scenario`'
        : `kind 접미사 ${VERIFY_KIND_SUFFIXES.map(s => `-${s}`).join('·')}`;
      issues.push(`spec이 \`verify: required\`인데 이 task 기간의 ${where} (${allowed})`);
    }
  }

  // git signals — degrade gracefully when this isn't a git repo (or git is absent):
  // skip the git checks entirely. Inside a real repo, an empty/HEAD-less log means
  // zero commits (which IS the problem we want to catch), not a reason to skip.
  let isGitRepo = false;
  try {
    await pexec('git', ['-C', targetDir, 'rev-parse', '--is-inside-work-tree'], { maxBuffer: 1024 * 1024 });
    isGitRepo = true;
  } catch { /* not a git repo / git absent → leave isGitRepo=false, skip all git checks */ }

  if (isGitRepo) {
    try {
      const { stdout } = await pexec('git', ['-C', targetDir, 'status', '--porcelain', '-z'], { maxBuffer: 1024 * 1024 });
      const prefix = await repoPrefix(targetDir);
      const handoffRels = new Set([...handoffRelPaths(user, task)].map(p => prefix + p));
      let realDirty = parsePorcelainPaths(stdout).filter(p => !handoffRels.has(p));
      // 체크박스만 켠 plan.md는 종결 커밋에 함께 담는다(isCheckboxOnlyChange). index와 작업 트리를
      // **둘 다** 본다 — 작업 트리만 보면 산문을 stage한 뒤 작업 트리를 되돌려 가드를 우회할 수 있다.
      // `show`·`diff`의 `./<planRel>`은 cwd(targetDir) 기준이라 접두 없이 맞다.
      const planRel = taskFileRel(user, task, 'plan.md');
      const planRootRel = prefix + planRel;
      if (realDirty.includes(planRootRel)) {
        try {
          const show = async rev => (await pexec('git', ['-C', targetDir, 'show', `${rev}:./${planRel}`], { maxBuffer: 1024 * 1024 })).stdout;
          const committed = await show('HEAD');
          const staged = await show('');
          const current = await readFile(taskFilePath(targetDir, user, task, 'plan.md'), 'utf8');
          const ok = c => c === committed || isCheckboxOnlyChange(committed, c);
          // 내용 비교는 mode·파일 유형(chmod·symlink 교체)을 못 본다 — raw diff의 양쪽 mode가 일반 파일로 같아야 한다.
          const raw = async args => (await pexec('git', ['-C', targetDir, 'diff', ...args, '--raw', '--', `./${planRel}`], { maxBuffer: 1024 * 1024 })).stdout;
          const sameRegularMode = out => out.split('\n').filter(Boolean).every(l => /^:100644 100644 /.test(l));
          if (ok(staged) && ok(current) && sameRegularMode(await raw(['--cached'])) && sameRegularMode(await raw([]))) {
            realDirty = realDirty.filter(p => p !== planRootRel);
          }
        } catch { /* HEAD·index에 plan 없음(신규·미추적·삭제) → 면제하지 않는다 */ }
      }
      if (realDirty.length) issues.push('커밋되지 않은 변경이 있음');
    } catch { /* transient git error → don't fabricate a problem */ }

    // 창을 모르는 구 task에서는 이 두 가드를 통째로 건너뛴다. 대체 시각을 지어내면 창이 넓어져
    // `git log --since`가 *다른* task의 커밋까지 세게 되고, 가드가 "이 task를 했는가"가 아니라
    // "리포가 활발했는가"를 재게 된다.
    if (windowStartIso) {
      try {
        const { stdout } = await pexec('git', ['-C', targetDir, 'log', `--since=${windowStartIso}`, '--oneline'], { maxBuffer: 1024 * 1024 });
        if (!stdout.trim()) issues.push('task 시작 이후 커밋이 0개임');
      } catch {
        // HEAD-less repo (no commits at all) → git log throws → that IS zero commits.
        issues.push('task 시작 이후 커밋이 0개임');
      }

      // 테스트 작성 체크 — 커밋 훅(pre-commit-check.sh)은 config 게이트를 *실행*하지만
      // *작성*은 강제하지 못하고, Claude Code 세션 밖(다른 에이전트 등)에서는 아예 걸리지 않는다.
      // 여기서는 git 이력만으로 판정하므로 어떤 드라이버가 커밋했든 동일하게 적용된다.
      // `-M`을 명시한다 — 사용자 `diff.renames=false`면 테스트 파일 이동이 삭제+추가로 보여 정직한 이동을 막는다.
      if (evidence.tests === 'required') {
        try {
          const { stdout } = await pexec(
            'git',
            ['-C', targetDir, '-c', 'core.quotepath=false', 'log', `--since=${windowStartIso}`, '--reverse', '--name-status', '-M', '--pretty=format:'],
            { maxBuffer: 8 * 1024 * 1024 },
          );
          const { live, deleted, deletedTests } = foldNameStatus(stdout);
          const { source } = classifyChangedPaths([...live, ...deleted]);
          const { test } = classifyChangedPaths(live);
          if (source && !test) {
            issues.push('소스는 바뀌었는데 테스트 파일 변경이 없음 (테스트 미작성 — 불필요하면 spec의 `"tests"`를 `"optional"`로)');
          }
          if (deletedTests.length) {
            const shown = deletedTests.slice(0, 5).join(', ') + (deletedTests.length > 5 ? ` 외 ${deletedTests.length - 5}개` : '');
            issues.push(`기존 테스트 파일이 삭제됨: ${shown} (삭제된 테스트는 증거가 아니다 — 의도한 삭제면 \`harness-team done --force\`로 종결하고 사유를 artifact.md에 남길 것)`);
          }
        } catch { /* transient git error → don't fabricate a problem */ }
      }
    }
  }

  const hasCommitGates = await exists(join(targetDir, GATES_REL));
  return { issues, scope: describeDoneScope({ evidence, isGitRepo, windowKnown: Boolean(windowStartIso), hasReviewEvidence, hasCommitGates }) };
}

export async function runDone(ctx) {
  const active = await readActive(ctx.targetDir);
  if (!active || !active.task) { console.log('no active task'); return; }

  const force = !!(ctx.flags && ctx.flags.force);
  const { issues, scope } = await collectDoneIssues(ctx.targetDir, active);

  if (issues.length && !force) {
    process.exitCode = 1;
    console.log(`✗ done: 종결 가드에 걸림 (${issues.length}개)`);
    // 배열 cause로 issue별 줄을 보존한다(text 전용). --force는 우회 경로이므로
    // stop_condition이 아니라 alternatives에 둔다.
    const packet = buildErrorPacket({
      cause: issues,
      retry: '위 항목을 해소한 뒤 다시 `harness-team done` 실행',
      alternatives: ['`harness-team done --force` 로 가드를 무시하고 종결한다 — 무시한 사유를 artifact.md 에 남길 것'],
      safeDefault: 'task는 활성으로 남고 handoff·artifact 어느 파일도 바뀌지 않는다',
      stop: '가드가 지적한 증거가 실제로 없으면 종결하지 말 것',
    });
    for (const line of renderErrorPacket(packet)) console.log(line);
    return;
  }
  if (issues.length && force) {
    for (const i of issues) console.log(`⚠️ ${i}`);
    console.log(`(--force: 경고만 하고 진행)`);
  }

  const { user, task } = active;
  const ts = new Date().toISOString();

  // 우회 감사 흔적. 판정 기준은 플래그가 아니라 **실제로 무시된 issue**다 — issue 가 없는
  // 종결에 `--force` 만 붙은 경우는 우회한 것이 없으므로 흔적을 남기지 않는다.
  // 우회가 아닐 때 `...meta` 를 그대로 두는 것도 의도다: 한 번 우회한 task 를 reopen 해서
  // 깨끗하게 다시 닫는 것으로 흔적을 지울 수 있으면 감사 흔적이 아니게 된다.
  //
  // 두 필드의 의미는 **가장 최근 우회 1건**이다(이력이 아니다). reopen 후 다시 우회하면
  // 이전 값을 덮어쓴다 — 이 스키마가 답하는 질문은 "이 task 에 우회가 있었는가"이지
  // "몇 번 있었는가"가 아니다. 전체 이력이 필요해지면 배열 필드를 새로 도입할 일이며,
  // 두 필드의 의미를 조용히 바꾸지 말 것 (2026-09-08 codex P2 — 범위 밖으로 판별).
  //
  // 종결은 기록하지 않는다(done-derive R3) — 기본 브랜치의 plan 에서 파생되므로(`src/task-closure.mjs`) 여기서
  // `status`·`closedAt` 을 쓰면 머지 뒤 종결 커밋이 다시 생긴다. 쓰는 것은 우회 흔적뿐이고, 이것은 사용자가
  // 같은 MR 에 커밋한다 — 미완 단계를 남긴 채 닫은 task 의 종결 판정 근거가 이 흔적이다.
  if (force && issues.length) {
    const meta = (await readTaskMeta(ctx.targetDir, user, task)) || { user, task, created: today() };
    await writeTaskMeta(ctx.targetDir, user, task, { ...meta, user, task, forcedAt: ts, forcedIssues: issues });
  }

  // 사용자 handoff 는 AGENTS.md 가 규정한 **세션 진입점**이다. 갱신하지 않고 활성만 비우면
  // 이 파일이 종결된 task 를 계속 "Active Task" 로 가리킨 채 얼어붙는다 — 이후 커밋에서
  // `runHandoffAuto` 는 활성이 null 이라 즉시 반환하므로 되살릴 경로가 없다.
  // 상태 전이를 아는 유일한 지점이 여기이므로 여기서 1회 종결 형태로 쓴다. 훅에서 매 커밋
  // 쓰게 하지 않는 이유: 활성 없는 기간의 모든 커밋이 이 파일을 재작성해 diff 소음이 된다.
  // 차단 경로는 위에서 이미 반환했으므로 이 쓰기는 실제로 종결될 때만 일어난다.
  await writeFile(userHandoffPath(ctx.targetDir, user), renderUserHandoff({
    user, task, date: ts.slice(0, 10), closed: true,
  }));

  await writeActive(ctx.targetDir, null);
  console.log(`done: ${taskLabel(user, task)}`);
  console.log(scope);
  console.log(`handoff updated: ${userHandoffRel(user)}`);
  console.log('next: plan·artifact 변경을 커밋해 push — 종결은 기본 브랜치에 머지될 때 성립한다 (머지 뒤 종결 커밋 불필요)');
}

export async function runRetro(ctx) {
  const json = !!(ctx.flags && ctx.flags.json);
  const active = await readActive(ctx.targetDir);
  if (!active || !active.task) {
    process.exitCode = 1;
    const packet = buildErrorPacket({
      cause: '.harness/active.json 에 활성 task가 없어 append 대상 artifact.md를 찾을 수 없음',
      retry: '`harness-team task <name>` 로 task를 활성화한 뒤 다시 실행',
      alternatives: ['학습을 잃고 싶지 않으면 대상 task의 artifact.md 를 직접 열어 `## Learnings` 에 손으로 추가한다'],
      safeDefault: 'artifact.md 는 어느 것도 바뀌지 않고 학습은 기록되지 않는다',
      stop: 'task가 하나도 없으면 먼저 task를 생성하라',
    });
    if (json) {
      emitObservation(buildEnvelope({
        command: 'retro',
        status: 'error',
        summary: 'retro 실패: 활성 task 없음',
        error: packet,
      }));
    } else {
      console.log(`✗ retro: 활성 task 없음`);
      for (const line of renderErrorPacket(packet)) console.log(line);
    }
    return;
  }

  const { user, task } = active;
  const artifactPath = taskFilePath(ctx.targetDir, user, task, 'artifact.md');

  if (!(await exists(artifactPath))) {
    await writeText(artifactPath, taskArtifactTemplate(task));
  }

  const date = today();
  const text = (ctx.taskArgs || []).join(' ');
  const section = text
    ? `\n## Learnings (${date})\n\n- ${text}\n`
    : `\n## Learnings (${date})\n\n-\n`;

  await appendFile(artifactPath, section);

  const relPath = taskFileRel(user, task, 'artifact.md');
  if (json) {
    emitObservation(buildEnvelope({
      command: 'retro',
      status: 'success',
      summary: `${relPath} 에 ## Learnings (${date}) 추가`,
      nextActions: ['artifact.md를 열어 학습 내용을 채우거나, 추가 메모는 `harness-team retro "<메모>"` 재실행'],
      artifacts: [relPath],
    }));
  } else {
    console.log(`✓ retro: ${relPath} 에 ## Learnings (${date}) 추가`);
    console.log(`next: artifact.md를 열어 학습 내용을 채우거나, 추가 메모는 \`harness-team retro "<메모>"\` 재실행`);
  }
}

// post-commit 훅. **git 이 보는 파일을 쓰지 않는다** — 커밋 직후 트리가 깨끗해야 handoff 만 담은 커밋이 생길 이유가 없다.
// 쓰는 것은 gitignore 된 user handoff 하나이고, 구 저장소처럼 그 파일이 추적 중이거나 무시 줄이 없으면 그것도 쓰지 않는다
// (doctor 가 경고하고 migrate 가 무시 줄과 추적 해제를 맡는다). 저장소가 아니면(null) 쓴다.
export async function runHandoffAuto(ctx) {
  const active = await readActive(ctx.targetDir);
  if (!active || !active.task) return;

  const { user, task } = active;

  const tracked = (await trackedUserHandoffs(ctx.targetDir)).includes(userHandoffRel(user));
  if (!tracked && (await userHandoffIgnored(ctx.targetDir)) !== false) {
    let commitMsg = '';
    try {
      const { stdout } = await pexec('git', ['-C', ctx.targetDir, 'log', '-1', '--oneline'], { maxBuffer: 1024 * 1024 });
      commitMsg = stdout.trim();
    } catch { /* continue with empty commitMsg */ }

    await writeFile(userHandoffPath(ctx.targetDir, user), renderUserHandoff({
      user, task, date: new Date().toISOString().slice(0, 10), commitMsg, closed: false,
    }));
  }

  try {
    const planPath = taskFilePath(ctx.targetDir, user, task, 'plan.md');
    const planContent = await readFile(planPath, 'utf8');
    const hasUnchecked = planContent.includes('- [ ]');
    const hasChecked = planContent.includes('- [x]');
    if (!hasUnchecked && hasChecked) {
      process.stdout.write('PLAN_COMPLETE\n');
    }
  } catch {}
}
