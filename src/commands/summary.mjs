import { join, dirname, resolve } from 'node:path';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { exists, writeText } from '../fsx.mjs';
import { buildEnvelope, buildErrorPacket, emitObservation, renderErrorPacket } from '../observation.mjs';
import { hasDoneMarker } from '../handoff-marker.mjs';
import { readOriginHead } from '../git-default-branch.mjs';
import { userNameError } from '../user-config.mjs';
import { SUMMARY_REL, userIndexRel, metaRel, taskLabel, docsPath, taskFilePath, listTaskRefs } from '../task-paths.mjs';
import { closureFromContent, forcedIsValid } from '../task-closure.mjs';

const pexec = promisify(execFile);

// The two aggregate files. Historically `task`/`done` edited these on every task,
// which made every parallel branch collide on the same line: the summary row is
// appended at EOF and the index entry is inserted right under a fixed header.
// They are rendered from the task directories now — nothing writes them per task.
// 경로 조립의 정본은 src/task-paths.mjs 다 — 기존 import 경로를 위해 re-export 한다.
export { SUMMARY_REL, userIndexRel, metaRel };

// 우회 종결 표시. 렌더와 역파싱이 **같은 상수**를 쓰게 해 두 곳이 갈라지는 것을 막는다.
// ⚠️ 는 U+26A0 + U+FE0F 두 코드포인트라 한쪽에서 손으로 다시 타이핑하면 변이 선택자가
// 빠지기 쉽고, 그러면 정규식이 그 칸을 놓쳐 원장 재읽기에서 행이 통째로 사라진다.
export const DONE_CELL = '✅ done';
export const FORCED_MARK = '⚠️';
const doneCell = (forced) => (forced ? `${DONE_CELL} ${FORCED_MARK}` : DONE_CELL);

// meta 의 `forcedAt` 이 정본이지만, meta 가 사라진 task 는 원장이 마지막 출처다(`created` 와 같은 이유).
// `forcedRecovered` 는 거기서 복구한 "우회가 있었다(시각 불명)" 로, 시각을 모르는 채 `forcedAt` 을
// 지어내지 않기 위한 별도 키다. 복구 산물이라 새 task 의 템플릿에는 없다.
// 두 렌더러가 같은 판정을 쓰게 해 한쪽만 표시가 빠지는 것을 막는다.
// 시각이 있는 `forcedAt` 은 재개 뒤에도 meta 에 남는다(done 이 더 이상 meta 를 지우지 않는다) — 유효한 것만 센다.
const isForced = (t) => Boolean(forcedIsValid(t) || t.forcedRecovered);

// Machine-owned per-task state. Lives beside the four SSOT files but is not one of
// them: agents rewrite spec.md wholesale, so it cannot hold data the harness must be
// able to read back.
// `firstActivatedAt`은 done 가드의 판정 창 시작점이다. 생성 시 1회만 기록하고 이후 누구도
// 덮어쓰지 않는다 — active.json의 `switchedAt`은 재활성화마다 갱신되므로 창 기준이 될 수 없다.
// 없이 쓰인 meta(구 task·migrate 복원분)는 키가 빠지고, 가드는 시각 비교를 포기한다.
// `forcedAt`/`forcedIssues`는 `done --force`로 **무시된 issue가 1개 이상**일 때만 채워지는
// 감사 흔적이다. 차단하지 않으며 가드의 판정과 무관하다 — 우회는 계속 합법이고, 바뀌는 것은
// 그 사실이 종결 후에도 기계 판독 가능하게 남는가 하나다. 플래그만 붙고 무시한 것이 없으면
// 우회가 아니므로 null 로 남는다. 키가 아예 없는 구 task 는 "우회 아님"이 아니라 "알 수 없음"이다.
// `reviews[]`는 `harness-team review`가 성공(exit 0)한 실행마다 append하는 리뷰 증거다 —
// `{ kind, engine, model, scope, base, mergeBase, tip, at, exitCode, outputBytes, durationMs, sessionId?, costUsd? }`(base·mergeBase 는
// git scope 만, sessionId·costUsd 는 claude 만 — 실행 기록이라 가드는 읽지 않는다). 키가 있으면 done 가드의
// `verify: required`는 이 배열만 읽고 artifact 마커를 세지 않는다. 키가 없는 구 meta는
// 종전대로 마커로 판정한다(소급하면 이미 닫힌 증거가 무효가 돼 가드가 `--force` 훈련기가 된다).
// `area`는 `task --area`로 만든 task에만 있다 — 키 부재가 "area 없음"이다(무설정 설치본의 meta 바이트 불변).
// `baseSha`는 생성 시점 HEAD — `clean`이 되돌아갈 시작점이다. git 이 아니거나 unborn HEAD 면 키가 없다(키 부재 = merge-base 폴백).
export function taskMetaTemplate(user, task, created, firstActivatedAt, area, baseSha) {
  return JSON.stringify(
    { user, task, ...(area === undefined ? {} : { area }), created, firstActivatedAt, ...(baseSha ? { baseSha } : {}), status: 'open', closedAt: null, forcedAt: null, forcedIssues: null, reviews: [] },
    null, 2,
  ) + '\n';
}

export async function readTaskMeta(targetDir, user, task) {
  try {
    const raw = await readFile(join(targetDir, metaRel(user, task)), 'utf8');
    const meta = JSON.parse(raw);
    if (meta && typeof meta === 'object') return meta;
  } catch { /* missing or unparseable → fall back to inference below */ }
  return null;
}

export async function writeTaskMeta(targetDir, user, task, meta) {
  await writeText(join(targetDir, metaRel(user, task)), JSON.stringify(meta, null, 2) + '\n');
}

// user/task both match ^[\w.-]+$ (enforced by runTask), so `/` cannot appear inside
// either half and the joined key stays unambiguous.
const key = taskLabel;

// Recover a pre-meta.json task's facts from whatever the older harness left behind.
// Order matters: the committed ledger is the ONLY surviving source of `created` for a
// completed task, because `done` used to overwrite `- <name> (created …)` with `- ✅ <name>`.
export async function inferLegacyMeta(targetDir, user, task, ledger) {
  const summaryRow = ledger.summaryRows.get(key(user, task));
  const handoff = await readTextOrNull(taskFilePath(targetDir, user, task, 'handoff.md'));

  const done = Boolean(
    (handoff && hasDoneMarker(handoff)) ||
    (summaryRow && summaryRow.done) ||
    ledger.completedNames.has(key(user, task))
  );

  // 우회 **시각과 issue 원문**은 meta 와 함께 사라졌으므로 두 필드는 null 로 둔다 — 없는 정보를
  // 지어내지 않는다. 그러나 우회가 **있었다는 사실**은 원장이 아직 들고 있으므로 복구한다.
  // 이 복구값을 여기서 굳히지 않으면 reopen 이 흔적을 지운다: 열린 행(`🔄 open`)은 표시를 담을
  // 자리가 없어서, 열린 구간에 원장을 한 번만 재생성해도 유일한 출처가 사라지고 이후 clean close
  // 가 정상 종결로 잘못 표시된다 (2026-09-08 codex 재검토 P2).
  return {
    user,
    task,
    created: summaryRow ? summaryRow.created : (ledger.openCreated.get(key(user, task)) || ''),
    status: done ? 'done' : 'open',
    closedAt: null,
    forcedAt: null,
    forcedIssues: null,
    forcedRecovered: ledger.forcedNames.has(key(user, task)),
  };
}

async function readTextOrNull(p) {
  try { return await readFile(p, 'utf8'); } catch { return null; }
}

// 상태 칸 패턴을 렌더가 쓰는 상수에서 조립한다. 리터럴로 다시 적으면 표시를 바꿀 때
// 한쪽만 고치게 되고, 그러면 그 행은 매치에 실패해 조용히 사라진다 —
// `inferLegacyMeta` 가 그 task 의 created·done 을 복구할 마지막 출처가 원장이라 손실이 영구적이다.
// 5번째 칸(Area)은 선택이다 — 4열 원장의 매치 결과는 칸을 더하기 전과 같다.
const SUMMARY_ROW_RE = new RegExp(
  `^\\|\\s*([^|]+?)\\s*\\|\\s*([^|]+?)\\s*\\|\\s*(${DONE_CELL}(?: ${FORCED_MARK})?|🔄 (?:open|active))\\s*\\|\\s*([^|]*?)\\s*\\|(?:\\s*([^|]*?)\\s*\\|)?`,
);

// `task_summary.md` 행의 유일한 파서. summary·done-on-main·list --remote·task 이름 가드가 공유한다 —
// task 폴더가 지워진 뒤에는 이 행이 그 task 의 마지막 사실이다(task-folder-removal).
export function parseSummaryRows(text) {
  const rows = [];
  for (const line of (text || '').split('\n')) {
    const m = line.match(SUMMARY_ROW_RE);
    if (!m || m[1] === 'User') continue;
    const done = m[3].startsWith(DONE_CELL);
    rows.push({
      user: m[1], task: m[2], done, forced: done && m[3].includes(FORCED_MARK), created: m[4], area: m[5] || null,
    });
  }
  return rows;
}

// Parse the committed ledger so legacy facts survive the switch to meta.json.
export async function readLedger(targetDir) {
  const summaryRows = new Map();
  const completedNames = new Set();
  const openCreated = new Map();
  const forcedNames = new Set();

  for (const row of parseSummaryRows(await readTextOrNull(join(targetDir, SUMMARY_REL)))) {
    summaryRows.set(key(row.user, row.task), { done: row.done, created: row.created });
    if (row.forced) forcedNames.add(key(row.user, row.task));
  }

  const docs = docsPath(targetDir);
  if (await exists(docs)) {
    for (const entry of await readdir(docs, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const user = entry.name;
      const index = await readTextOrNull(join(targetDir, userIndexRel(user)));
      if (!index) continue;
      for (const line of index.split('\n')) {
        const doneMatch = line.match(/^-\s*✅\s*(\S+)/);
        if (doneMatch) {
          completedNames.add(key(user, doneMatch[1]));
          if (line.includes(FORCED_MARK)) forcedNames.add(key(user, doneMatch[1]));
          continue;
        }
        const openMatch = line.match(/^-\s*(\S+)\s*\(created\s+([^)]+)\)/);
        if (openMatch) openCreated.set(key(user, openMatch[1]), openMatch[2]);
      }
    }
  }

  return { summaryRows, completedNames, openCreated, forcedNames };
}

// A directory is a task when it carries the `<name>-spec.md` marker — the same rule
// `list` uses, so docs/superpowers/{plans,specs} and similar non-task dirs stay out.
//
// `includeLedgerOnly`: 폴더가 없는 task 의 `✅ done` 원장 행도 이어받는다 — 폴더를 지운 뒤에도 원장 행이
// 사라지지 않게 한다(task-folder-removal). summary 렌더만 켠다. migrate 가 켜면 meta 를 새로 써서 지운 폴더를
// 되살린다. `🔄 open` 행 + 폴더 없음은 손으로 버린 task 라 종전대로 빠진다.
const isTaskSegment = (name) => /^[\w.-]+$/.test(name) && name !== '.' && name !== '..';

export async function collectTasks(targetDir, { includeLedgerOnly = false } = {}) {
  if (!(await exists(docsPath(targetDir)))) return [];

  const ledger = await readLedger(targetDir);
  const tasks = [];

  if (includeLedgerOnly) {
    const folders = new Set((await listTaskRefs(targetDir)).map(r => key(r.user, r.task)));
    for (const row of parseSummaryRows(await readTextOrNull(join(targetDir, SUMMARY_REL)))) {
      if (!row.done || folders.has(key(row.user, row.task))) continue;
      // 원장 텍스트는 폴더 이름과 달리 `/`·`..` 를 담을 수 있고, user 는 `docs/<user>/<user>-task.md` 경로가 된다 —
      // `task` 생성과 같은 경로 규칙을 어기는 행은 이어받지 않는다(R3 P2, 2026-10-09 codex).
      if (userNameError(row.user) || !isTaskSegment(row.task)) continue;
      tasks.push({
        user: row.user, task: row.task, status: 'done', created: row.created,
        ...(row.area ? { area: row.area } : {}), forcedRecovered: row.forced, ledgerOnly: true,
      });
    }
  }

  for (const { user, task } of await listTaskRefs(targetDir)) {
    const meta = (await readTaskMeta(targetDir, user, task))
      || await inferLegacyMeta(targetDir, user, task, ledger);
    // meta 가 정본이다. 원장 복구값은 meta 에 기록이 없을 때만 얹는다 —
    // 그러지 않으면 원장의 낡은 표시가 meta 를 이긴다. meta 에 이미 굳어 있는 복구값
    // (reopen 이 써 둔 것)은 원장이 그 사실을 잊은 뒤에도 그대로 살아남는다.
    const forcedRecovered = Boolean(meta.forcedRecovered)
      || (!meta.forcedAt && ledger.forcedNames.has(key(user, task)));
    // 상태는 기록이 아니라 판정이다(done-derive R1) — 작업 트리 plan + meta(레거시 추론값 포함)로 계산한다.
    // `taskClosure` 가 아니라 순수 판정을 쓴다: closedAt 용 `git log` 를 task 마다 띄울 이유가 렌더에는 없다.
    const plan = await readTextOrNull(taskFilePath(targetDir, user, task, 'plan.md'));
    const status = closureFromContent({ plan, meta }).closed ? 'done' : 'open';
    tasks.push({ ...meta, user, task, status, forcedRecovered });
  }

  return tasks;
}

// Deterministic order or every regeneration churns the diff. The summary table keeps
// creation order (what the old append produced); the per-user index keeps newest-first
// (what the old header-insert produced).
function byCreatedAscThenName(a, b) {
  return (a.created || '').localeCompare(b.created || '') || a.user.localeCompare(b.user) || a.task.localeCompare(b.task);
}

function byCreatedDescThenName(a, b) {
  return (b.created || '').localeCompare(a.created || '') || a.task.localeCompare(b.task);
}

// `Area` 열은 area 를 가진 task 가 하나라도 있을 때만, 그리고 **맨 뒤에** 붙는다 — 없으면 원장이 종전과
// 바이트 단위로 같고, 맨 뒤라 앞 4칸만 읽는 `SUMMARY_ROW_RE` 역파싱이 그대로 맞는다.
export function renderTaskSummary(tasks) {
  const withArea = tasks.some(t => typeof t.area === 'string' && t.area);
  const rows = [...tasks].sort(byCreatedAscThenName)
    .map(t => `| ${t.user} | ${t.task} | ${t.status === 'done' ? doneCell(isForced(t)) : '🔄 open'} | ${t.created || ''} |`
      + (withArea ? ` ${t.area || ''} |` : ''));
  const head = withArea
    ? '| User | Task | Status | Created | Area |\n|------|------|--------|---------|------|'
    : '| User | Task | Status | Created |\n|------|------|--------|---------|';
  return `# Task Summary

${head}
${rows.join('\n')}${rows.length ? '\n' : ''}`;
}

export function renderUserIndex(user, tasks) {
  const mine = tasks.filter(t => t.user === user);
  const open = mine.filter(t => t.status !== 'done').sort(byCreatedDescThenName)
    .map(t => `- ${t.task}${t.created ? ` (created ${t.created})` : ''}`);
  const done = mine.filter(t => t.status === 'done').sort(byCreatedDescThenName)
    .map(t => `- ✅ ${t.task}${isForced(t) ? ` ${FORCED_MARK}` : ''}`);
  return `# ${user} — Tasks

## Open
${open.join('\n')}${open.length ? '\n' : ''}
## Completed
${done.join('\n')}${done.length ? '\n' : ''}`;
}

export function renderAll(tasks) {
  const files = new Map();
  files.set(SUMMARY_REL, renderTaskSummary(tasks));
  for (const user of [...new Set(tasks.map(t => t.user))].sort()) {
    files.set(userIndexRel(user), renderUserIndex(user, tasks));
  }
  return files;
}

// Four outcomes: branch, detached, error, none. "not a git repository" is safe to write in — there are no
// branches to collide across. Any other git failure (git missing, repo unreadable) must
// NOT be read as "no branches": that silently turns the guard off exactly when we cannot
// tell where we are.
//
// `branch --show-current` rather than `rev-parse --abbrev-ref HEAD`: the latter fails on
// an unborn HEAD (a fresh repo with no commits), which is a perfectly ordinary place to
// render the ledger. `--show-current` names the branch there, and prints nothing when
// HEAD is detached. Detached is its own outcome, not an error: it has no name to match,
// so it is treated like a non-default branch — refused unless `isSyncedWithDefault`.
//
// Repo-ness is decided on the filesystem, not by a second git call, so that a missing or
// broken git binary cannot masquerade as "no repository here".
async function branchState(targetDir) {
  try {
    const { stdout } = await pexec('git', ['-C', targetDir, 'branch', '--show-current']);
    const name = stdout.trim();
    return name ? { kind: 'branch', name } : { kind: 'detached' };
  } catch {
    return (await findGitDir(targetDir)) ? { kind: 'error' } : { kind: 'none' };
  }
}

async function findGitDir(startDir) {
  let dir = resolve(startDir);
  for (;;) {
    if (await exists(join(dir, '.git'))) return true;
    const parent = dirname(dir);
    if (parent === dir) return false;
    dir = parent;
  }
}

// Which branch names count as "the default". Only `origin/HEAD` actually names THIS
// repository's default branch, so it answers alone. With no origin/HEAD — a local-only
// repo, or a clone that never fetched it — both conventional names are accepted:
// refusing a `master` repo would block the legitimate use while protecting nothing,
// since a feature branch is refused either way.
//
// `init.defaultBranch` is deliberately NOT consulted: it is usually global config and
// states which name the user prefers for NEW repos, not what this repo's default is.
// Someone with init.defaultBranch=main working in a master repo would be refused.
// `readOriginHead` 에 넘길 exec 어댑터. summary 는 plain pexec 을 쓴다 — remote-task 의
// GIT_NO_LAZY_FETCH·timeout 정책을 여기로 들여오면 이 파일의 동작이 바뀐다.
const gitArgs = (targetDir) => async (args) => {
  const { stdout } = await pexec('git', ['-C', targetDir, ...args]);
  return stdout;
};

export async function defaultBranchCandidates(targetDir) {
  const name = await readOriginHead(gitArgs(targetDir));
  return name ? [name] : ['main', 'master'];
}

// A branch whose HEAD is the *same commit* as the default branch has no local commits of
// its own: the ledger commit it produces lands directly on top of that branch, which is
// exactly what writing from the default branch produces. The collision this guard exists to
// prevent cannot happen there, so the name alone must not refuse it — a git worktree session
// cannot check out the default branch at all (the primary checkout holds it) and would
// otherwise need `--force` every single time, which turns the guard into noise.
//
// Exact identity only; ancestry is deliberately not accepted. Ahead means real local commits
// — a genuine feature branch, still refused. Behind would render the ledger onto a stale base
// and then fail to push as non-fast-forward, which is more confusing, not less.
//
// `origin/HEAD` alone answers, and its absence closes this path. It is the only ref that names
// THIS repository's default branch; `defaultBranchCandidates` falls back to both conventional
// names, and comparing against all of them would accept a branch sitting on a *stale*
// `origin/master` in a `main` repository — whose ledger commit cannot fast-forward onto the
// real default, which is the very situation `behind` is refused for. Tolerating that looseness
// for NAMES protects nothing (a feature branch is refused either way); tolerating it for
// COMMITS opens a write. So the name path keeps its fallback and this one does not.
//
// Fail-closed throughout: any failure — no `origin/HEAD`, no such remote ref, no commits yet
// (unborn HEAD), git error — returns false and the existing refusal stands. A repository with
// no origin therefore behaves exactly as before.
async function isSyncedWithDefault(targetDir) {
  const rev = async (...args) => {
    const { stdout } = await pexec('git', ['-C', targetDir, ...args]);
    return stdout.trim();
  };
  // No fallback on purpose — see the block comment above. `readOriginHead` answers only what
  // `origin/HEAD` says; its null closes this path, which is the fail-closed behaviour this guard needs.
  const base = await readOriginHead(gitArgs(targetDir));
  if (!base) return false;
  try {
    const head = await rev('rev-parse', 'HEAD');
    if (!head) return false;
    // Spelled back as `refs/remotes/origin/<base>` so that a local branch or tag literally named
    // `origin/main` cannot answer in its place.
    return (await rev('rev-parse', '--verify', `refs/remotes/origin/${base}`)) === head;
  } catch {
    return false;
  }
}

export async function runSummary(ctx) {
  const json = !!(ctx.flags && ctx.flags.json);
  const write = !!(ctx.flags && ctx.flags.write);
  const check = !!(ctx.flags && ctx.flags.check);
  const force = !!(ctx.flags && ctx.flags.force);

  if (write && check) {
    process.exitCode = 1;
    return fail(json, 'summary', '--write와 --check는 함께 쓸 수 없음', {
      cause: '--check는 mutation 없이 검사만 하고 --write는 파일을 고치므로 동시에 성립하지 않음',
      retry: '검사만 하려면 `--check`, 갱신하려면 `--write` 중 하나만 지정',
      alternatives: ['플래그 없이 실행하면 렌더 결과를 stdout으로만 내보낸다 — 파일은 건드리지 않는다'],
      safeDefault: '원장 파일은 하나도 바뀌지 않는다',
    });
  }

  const tasks = await collectTasks(ctx.targetDir, { includeLedgerOnly: true });
  const files = renderAll(tasks);

  if (!write && !check) {
    if (json) {
      emitObservation(buildEnvelope({
        command: 'summary',
        status: 'success',
        summary: `${tasks.length}개 task`,
        artifacts: [...files.keys()],
      }));
    } else {
      process.stdout.write(files.get(SUMMARY_REL));
    }
    return;
  }

  if (check) {
    const stale = [];
    for (const [rel, rendered] of files) {
      const committed = await readTextOrNull(join(ctx.targetDir, rel));
      if (committed !== rendered) stale.push(rel);
    }
    if (stale.length) {
      process.exitCode = 1;
      return fail(json, 'summary', `원장이 task 디렉터리와 어긋남 (${stale.length}개)`, {
        cause: `${stale.join(', ')} 의 내용이 렌더 결과와 다름`,
        retry: '기본 브랜치에서 `harness-team summary --write` 실행 후 커밋',
        alternatives: ['어긋난 내용을 먼저 보려면 플래그 없이 실행해 렌더 결과를 stdout으로 받아 비교한다'],
        safeDefault: '원장은 어긋난 상태 그대로 남는다 — 검사만 했고 아무것도 쓰지 않았다',
      });
    }
    if (json) {
      emitObservation(buildEnvelope({ command: 'summary', status: 'success', summary: '원장이 최신 상태' }));
    } else {
      console.log(`summary: 최신 상태 (${tasks.length}개 task)`);
    }
    return;
  }

  // --write. Guarded to the default branch: writing the shared ledger from a feature
  // branch is exactly the collision this command was built to remove.
  const state = await branchState(ctx.targetDir);
  if (state.kind === 'error' && !force) {
    process.exitCode = 1;
    return fail(json, 'summary', '현재 브랜치를 확인할 수 없어 원장을 쓰지 않음', {
      cause: 'git 저장소로 보이지만 브랜치 조회가 실패함 — feature 브랜치일 수 있고, 그렇다면 병렬 브랜치끼리 충돌이 되살아남',
      retry: 'git 상태를 복구한 뒤 재실행',
      alternatives: ['기본 브랜치임을 확신하면 `--force`로 가드를 무시한다 — 병렬 브랜치 충돌은 사용자 책임이 된다'],
      safeDefault: '원장 파일은 하나도 바뀌지 않는다',
    });
  }
  const bases = await defaultBranchCandidates(ctx.targetDir);
  const offDefault = !force
    && (state.kind === 'detached' || (state.kind === 'branch' && !bases.includes(state.name)));
  if (offDefault && !(await isSyncedWithDefault(ctx.targetDir))) {
    process.exitCode = 1;
    const current = state.kind === 'detached' ? 'detached HEAD' : state.name;
    return fail(json, 'summary', `기본 브랜치가 아니라 원장을 쓰지 않음 (현재: ${current})`, {
      cause: `공유 원장을 feature 브랜치에서 갱신하면 병렬 브랜치끼리 다시 충돌함 (기본 브랜치: ${bases.join(' 또는 ')})`,
      retry: `\`${bases[0]}\` 로 전환한 뒤 \`harness-team summary --write\` 실행`,
      // 우회 경로는 이 명령의 escape hatch(--force)까지만 안내한다 — 어떻게 반영할지(직접 push냐
      // PR이냐)는 프로젝트 정책이라 범용 CLI가 처방하지 않는다.
      alternatives: ['기본 브랜치로 옮기기 어려운 상황이면 `--force`로 가드를 무시한다 — 반영 경로는 프로젝트의 브랜치 정책을 따를 것'],
      safeDefault: '원장 파일은 하나도 바뀌지 않는다',
    });
  }

  const written = [];
  for (const [rel, rendered] of files) {
    const committed = await readTextOrNull(join(ctx.targetDir, rel));
    if (committed === rendered) continue;
    await writeText(join(ctx.targetDir, rel), rendered);
    written.push(rel);
  }

  if (json) {
    emitObservation(buildEnvelope({
      command: 'summary',
      status: 'success',
      summary: written.length ? `${written.length}개 파일 갱신` : '변경 없음',
      artifacts: written,
    }));
  } else {
    if (!written.length) console.log(`summary: 변경 없음 (${tasks.length}개 task)`);
    for (const rel of written) console.log(`updated: ${rel}`);
  }
}

function fail(json, command, summary, { cause, retry, alternatives = [], safeDefault }) {
  const packet = buildErrorPacket({
    cause, retry, alternatives, safeDefault,
    stop: '원인을 해소하기 전에는 재시도하지 말 것',
  });
  if (json) {
    emitObservation(buildEnvelope({
      command,
      status: 'error',
      summary: `summary 실패: ${summary}`,
      error: packet,
    }));
  } else {
    console.log(`✗ ${command}: ${summary}`);
    for (const line of renderErrorPacket(packet)) console.log(line);
  }
}

export { readTextOrNull };
