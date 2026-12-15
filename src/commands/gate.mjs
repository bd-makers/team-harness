// `harness-team gate commit|format|suggest` — runs only what .harness/gates.json declares.
// The hooks are thin wrappers around these verbs, so no language or package-manager branch
// lives in hook code (D11); what to run is the developer's confirmed preset proposal.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, matchesGlob, normalize, posix, relative, resolve, sep } from 'node:path';
import { resolveStack } from '../detect-stack.mjs';
import { resolveShape } from '../repo-shape.mjs';
import { loadRenderState } from '../render-state.mjs';
import { confirm } from '../prompt.mjs';
import { applyProposal, buildProposal, describeProposal, detectInstallTrace, readGates, GATES_REL } from '../presets.mjs';

const CONFIG_HINT = `${GATES_REL} 의 commit 을 고치거나 \`harness-team gate suggest\` 를 실행하세요.`;
// A failing command's output can be large (a whole-repo type check, ~460 KB measured); spawnSync's 1 MiB default would kill it.
const MAX_OUTPUT = 64 * 1024 * 1024;
const SHOW_NEW = 50;
const SHOW_TAIL = 40;

export async function runGate(ctx) {
  const [verb, ...rest] = ctx.taskArgs || [];
  if (verb === 'commit' && rest.length === 0) return gateCommit(ctx);
  if (verb === 'baseline' && rest.length === 0) return gateBaseline(ctx);
  if (verb === 'format' && rest.length === 1) return gateFormat(ctx, rest[0]);
  if (verb === 'suggest' && rest.length === 0) return gateSuggest(ctx);
  console.error('usage: harness-team gate commit | baseline | format <file> | suggest');
  process.exitCode = 2;
}

function block(msg) {
  console.error(`❌ ${msg}\n   커밋을 중단합니다.`);
  process.exitCode = 2;
}

async function gateCommit(ctx) {
  let gates;
  try { gates = await readGates(ctx.targetDir); }
  catch (e) { return block(`설정 오류: ${e.message}`); }
  if (gates === null) {
    // Only a missing file means "not configured". A hook that exits 0 has its stderr hidden, so
    // the notice goes out as a hook systemMessage on stdout — the channel the user actually sees.
    console.log(JSON.stringify({ systemMessage: `ℹ️ 커밋 게이트 미설정 — ${GATES_REL} 이 없습니다. \`harness-team gate suggest\` 로 만들고 커밋하세요.` }));
    return;
  }
  // A present but wrong-shaped file is a config error, never "unconfigured": init/migrate treat
  // an existing file as confirmed, so failing open here would keep the gate off for good.
  let options;
  try { options = readCommandOptions(gates); }
  catch (e) { return block(`설정 오류: ${e.message}`); }
  const files = lazyChangedFiles(ctx.targetDir);
  const commit = gates.commit;
  const all = allCommitCommands(commit);
  if (!all) {
    return block(`설정 오류: ${GATES_REL} 의 commit 은 비어 있지 않은 문자열 배열이거나 {"<디렉터리>": 그런 배열} 객체여야 합니다 — ${CONFIG_HINT}`);
  }
  const warning = strayOptionsWarning(all, options);
  let list = commit;
  if (isCommandMap(commit)) {
    list = selectByChange(commit, files);
    if (!list.length) {
      console.error('ℹ️ 바뀐 workspace 없음 — 커밋 게이트에서 실행할 목록이 없습니다.');
      return;
    }
  }
  console.error(`🔍 커밋 전 검증 실행 중... (${list.length}개)`);
  const ran = [], skipped = [];
  let accepted = 0, shrinkable = 0;
  for (const cmd of list) {
    const opt = options[cmd] ?? {};
    if (opt.changed && !touches(files(), opt.changed)) {
      console.error(`⏭️ 건너뜀 — changed glob에 맞는 변경 없음: ${cmd}`);
      skipped.push(cmd);
      continue;
    }
    ran.push(cmd);
    let known = null;
    try { known = opt.baseline && await readBaseline(ctx.targetDir, opt.baseline.file); }
    catch (e) { return block(`설정 오류: 기준선 파일을 읽지 못했습니다 — ${opt.baseline.file} (${e.code ?? e.message})`); }
    if (!known) {
      // Command output goes to stderr: that is the channel Claude reads when a PreToolUse hook exits 2.
      const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: ctx.targetDir, stdio: ['ignore', 2, 2] });
      if (r.status === 127) return block(`설정 오류: 명령을 찾을 수 없습니다 — ${cmd}\n   → ${CONFIG_HINT}`);
      if (r.status !== 0) return block(`커밋 게이트 실패: ${cmd} (exit ${r.status ?? r.signal})${await installHint(ctx.targetDir)}`);
      continue;
    }
    // Judged against the recorded baseline: output is captured, never streamed — only lines the
    // baseline does not hold reach the agent. A baseline turns a failure into a pass, never the reverse.
    const r = runCaptured(ctx.targetDir, cmd, opt.baseline);
    if (r.status === 127) return block(`설정 오류: 명령을 찾을 수 없습니다 — ${cmd}\n   → ${CONFIG_HINT}`);
    if (r.status !== 0 && r.status !== null && r.diagnostics.length) {
      const { added, gone } = multisetDiff(r.diagnostics.map(d => d.key), known);
      if (added.length) {
        const shown = added.slice(0, SHOW_NEW).map(i => `   ${r.diagnostics[i].raw}`).join('\n');
        const more = added.length > SHOW_NEW ? `\n   … 외 ${added.length - SHOW_NEW}줄` : '';
        return block(`커밋 게이트 실패: ${cmd} (exit ${r.status}) — 기준선(${opt.baseline.file})에 없는 진단 ${added.length}줄:\n${shown}${more}${await installHint(ctx.targetDir)}`);
      }
      console.error(`ℹ️ 기준선 안의 실패 ${r.diagnostics.length}줄 — ${cmd} 는 통과로 판정합니다.`);
      accepted += r.diagnostics.length;
      shrinkable += gone;
      continue;
    }
    if (r.status === 0) {
      shrinkable += multisetDiff(r.diagnostics.map(d => d.key), known).gone;
      continue;
    }
    // Killed, truncated, or failing without one line the baseline can judge (a crash, a config
    // error, another output format): it cannot be attributed, so it blocks exactly as before.
    const why = r.error ? `출력을 끝까지 받지 못했습니다(${r.error.code ?? r.error.message})`
      : r.status === null ? `신호로 종료됐습니다(${r.signal})`
      : '기준선과 비교할 진단 줄이 없습니다(baseline.match에 맞는 줄 0개)';
    const tail = r.lines.slice(-SHOW_TAIL).map(l => `   ${l}`).join('\n');
    return block(`${tail ? `${tail}\n` : ''}커밋 게이트 실패: ${cmd} (exit ${r.status ?? r.signal}) — ${why}${await installHint(ctx.targetDir)}`);
  }
  console.error('✅ 검증 통과. 커밋을 진행합니다.');
  // 위 줄은 stderr라 exit 0 훅에서 사용자에게 보이지 않는다 — 보장 범위는 미설정 안내와 같은 stdout systemMessage로 낸다.
  // 명령 출력은 전부 stderr로 보냈으므로 stdout에는 이 JSON 한 줄만 남는다.
  const shown = ran.slice(0, 3).join(', ') + (ran.length > 3 ? ` 외 ${ran.length - 3}개` : '');
  const notes = [
    skipped.length && `건너뜀 ${skipped.length}개(변경 없음)`,
    accepted && `기준선 통과 ${accepted}줄`,
    shrinkable && `기준선 축소 가능 ${shrinkable}줄(기준선에만 있고 지금은 없는 진단)`,
  ].filter(Boolean).map(n => ` · ${n}`).join('');
  console.log(JSON.stringify({ systemMessage: `✅ 커밋 게이트 통과 — ${GATES_REL} 선언 ${ran.length}개 실행${ran.length || !skipped.length ? `(${shown})` : ''}${notes} · 이 머신 환경 기준, 선언 밖 검사는 없음${warning ? ` · ${warning}` : ''}` }));
}

// `gate baseline` — the one writer of baseline files, run by a person and committed by the team.
// The hook-driven `gate commit` only ever reads them. Nothing is written unless every declared
// command produced output a baseline can describe.
async function gateBaseline(ctx) {
  const fail = msg => { console.error(`gate baseline: ${msg}`); process.exitCode = 1; };
  let gates, options;
  try {
    gates = await readGates(ctx.targetDir);
    if (gates === null) return fail(`${GATES_REL} 이 없습니다.`);
    options = readCommandOptions(gates);
  } catch (e) { return fail(e.message); }
  const all = allCommitCommands(gates.commit);
  if (!all) return fail(`${GATES_REL} 의 commit 형태가 틀렸습니다.`);
  strayOptionsWarning(all, options);
  const targets = all.filter(cmd => options[cmd]?.baseline);
  if (!targets.length) return fail(`commit 명령 가운데 commandOptions 에 baseline 이 선언된 것이 없습니다.`);
  const results = [];
  for (const cmd of targets) {
    console.error(`🔍 ${cmd}`);
    const r = runCaptured(ctx.targetDir, cmd, options[cmd].baseline);
    if (r.status === 127) return fail(`명령을 찾을 수 없습니다 — ${cmd} (아무것도 기록하지 않았습니다)`);
    if (r.error || r.status === null) return fail(`${cmd} 가 끝까지 실행되지 않았습니다(${r.error?.code ?? r.signal}) — 아무것도 기록하지 않았습니다.`);
    if (r.status !== 0 && !r.diagnostics.length) {
      const tail = r.lines.slice(-SHOW_TAIL).map(l => `   ${l}`).join('\n');
      return fail(`${cmd} 가 exit ${r.status}로 실패했는데 baseline.match에 맞는 줄이 0개입니다 — 크래시를 빈 기준선으로 굳히지 않도록 아무것도 기록하지 않았습니다.${tail ? `\n${tail}` : ''}`);
    }
    results.push({ file: options[cmd].baseline.file, keys: r.diagnostics.map(d => d.key).sort() });
  }
  // Every existing file is read before any is written, so an unreadable one stops the run with nothing changed.
  for (const res of results) {
    try { res.before = await readBaseline(ctx.targetDir, res.file) ?? []; }
    catch (e) { return fail(`${res.file} 을 읽지 못했습니다 — ${e.code ?? e.message} (아무것도 기록하지 않았습니다)`); }
  }
  for (const { file, keys, before } of results) {
    try {
      const { added, gone } = multisetDiff(keys, before);
      const abs = join(ctx.targetDir, file);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, keys.map(k => `${k}\n`).join(''));
      console.log(`${file}: ${keys.length}줄 (이전 ${before.length}줄, +${added.length} −${gone})`);
    } catch (e) { return fail(`${file} 을 기록하지 못했습니다 — ${e.code ?? e.message}`); }
  }
  console.log('기준선 파일은 팀이 리뷰하는 추적 파일입니다 — 늘어난 줄은 MR diff에서 확인하고 커밋하세요.');
}

// commandOptions: { "<exact commit command>": { changed?: [glob], baseline?: { file, match: [re], normalize?: [[re, repl]] } } }.
// A sibling of `commit`, so a CLI that predates it ignores it and gates exactly as before.
// Which globs and patterns fit which tool is preset data (D11); here they are only shapes.
// Throws on a wrong shape — a present but broken option is a config error, not "no option".
// Keys that match no commit command are ignored: that command is then judged as it always was
// (strayOptionsWarning says so in one line — a warning, never a block).
function readCommandOptions(gates) {
  const raw = gates.commandOptions;
  if (raw === undefined) return Object.create(null);
  const where = `${GATES_REL} 의 commandOptions`;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const strings = v => Array.isArray(v) && v.length > 0 && v.every(x => typeof x === 'string' && x.length > 0);
  const regex = (src, at) => {
    try { return new RegExp(src, at.endsWith('normalize') ? 'g' : ''); }
    catch (e) { throw new Error(`${where}${at} 정규식이 깨졌습니다 — ${e.message}`); }
  };
  if (!isObj(raw)) throw new Error(`${where} 는 {"<commit 명령>": {...}} 객체여야 합니다.`);
  const out = Object.create(null), files = new Map();
  for (const [cmd, opt] of Object.entries(raw)) {
    const at = `[${JSON.stringify(cmd)}]`;
    if (!isObj(opt)) throw new Error(`${where}${at} 는 객체여야 합니다.`);
    const o = {};
    if (opt.changed !== undefined) {
      if (!strings(opt.changed)) throw new Error(`${where}${at}.changed 는 비어 있지 않은 glob 문자열 배열이어야 합니다.`);
      o.changed = opt.changed;
    }
    if (opt.baseline !== undefined) {
      const b = opt.baseline;
      if (!isObj(b)) throw new Error(`${where}${at}.baseline 은 객체여야 합니다.`);
      const file = typeof b.file === 'string' ? normalize(b.file) : '';
      if (!file || isAbsolute(file) || file === '..' || file.startsWith(`..${sep}`) || file === '.') {
        throw new Error(`${where}${at}.baseline.file 은 저장소 안의 상대 경로 문자열이어야 합니다.`);
      }
      if (files.has(file)) throw new Error(`${where}${at}.baseline.file 이 ${files.get(file)} 와 겹칩니다 — 명령마다 다른 파일을 쓰세요.`);
      files.set(file, at);
      if (!strings(b.match)) throw new Error(`${where}${at}.baseline.match 는 비어 있지 않은 정규식 문자열 배열이어야 합니다.`);
      const normalizeList = b.normalize ?? [];
      if (!Array.isArray(normalizeList) || !normalizeList.every(p => Array.isArray(p) && p.length === 2
        && typeof p[0] === 'string' && p[0].length > 0 && typeof p[1] === 'string')) {
        throw new Error(`${where}${at}.baseline.normalize 는 [정규식, 치환 문자열] 쌍의 배열이어야 합니다.`);
      }
      o.baseline = {
        file: b.file,
        match: b.match.map(m => regex(m, `${at}.baseline.match`)),
        normalize: normalizeList.map(([re, to]) => [regex(re, `${at}.baseline.normalize`), to]),
      };
    }
    out[cmd] = o;
  }
  return out;
}

// Diagnostic lines are the output lines a `match` pattern picks; their key is the line after every
// `normalize` replacement (say, a line:column that shifts with unrelated edits). Everything else —
// banners with machine paths and timings, continuation lines — is never compared.
// Before `normalize`, the checkout's own absolute path becomes `<root>`: a tool may print it inside a
// message (tsc: `typeof import("/abs/src/bar")`), and the same line must key the same in another
// checkout — a teammate's machine or another worktree (D5). Knowing where the repo sits is not
// language knowledge (D11). Both the given path and its realpath (macOS /tmp → /private/tmp), longest
// first so one never leaves a piece of the other. Only a whole path: the root must be followed by `/`,
// a quote or the end of the line — with root /x/proj, /x/proj2 is another directory and stays as it is.
function runCaptured(dir, cmd, { match, normalize: rules }) {
  const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: dir, encoding: 'utf8', maxBuffer: MAX_OUTPUT, stdio: ['ignore', 'pipe', 'pipe'] });
  // Joined on a newline: a stdout that ends mid-line must not fuse its last line with stderr's first.
  const lines = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split(/\r?\n/).filter(l => l.length > 0);
  const roots = [...new Set([resolve(dir), realpathSync(dir)])].sort((a, b) => b.length - a.length);
  const rootRe = new RegExp(`(?:${roots.map(RegExp.escape).join('|')})(?=[/"']|$)`, 'g');
  const keyOf = raw => rules.reduce((k, [re, to]) => k.replace(re, to), raw.replace(rootRe, '<root>'));
  const diagnostics = lines
    .filter(raw => match.some(re => re.test(raw)))
    .map(raw => ({ raw, key: keyOf(raw) }))
    .filter(d => d.key.length > 0);
  // A spawn error (ENOBUFS past maxBuffer) means truncated output: reported as "not finished", never judged.
  return { status: r.error ? null : r.status, signal: r.signal, error: r.error, lines, diagnostics };
}

// Changed relative to HEAD, computed at most once per run and only when something asks.
function lazyChangedFiles(dir) {
  let files;
  return () => (files === undefined ? (files = changedFiles(dir)) : files);
}

// null (no HEAD, no git) means "everything may have changed": the command runs.
function touches(files, globs) {
  if (files === null) return true;
  return files.some(f => globs.some(g => matchesGlob(g.includes('/') ? f : posix.basename(f), g)));
}

// Missing file → null: the command is judged exactly as it was before baselines existed.
async function readBaseline(dir, file) {
  let text;
  try { text = await readFile(join(dir, file), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  return text.split(/\r?\n/).filter(l => l.length > 0);
}

// Multiset difference, counts included: one more copy of a baselined line is a new line.
// `added` holds indexes into `current` (the copies beyond the baseline's count, in order);
// `gone` counts baseline copies the current run no longer produces.
function multisetDiff(current, baseline) {
  const left = new Map();
  for (const k of baseline) left.set(k, (left.get(k) ?? 0) + 1);
  const added = [];
  current.forEach((k, i) => {
    const n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
    else added.push(i);
  });
  let gone = 0;
  for (const n of left.values()) gone += n;
  return { added, gone };
}

// A failing gate looks like a code defect even when the install is missing (heliosent-profile,
// 2026-10-11: no node_modules in a fresh worktree, tsc failed). The `stack` skill says to check
// installTrace first, but that text is not loaded when the hook fires — so the block says it.
// Only a hint: any error here leaves the block message as it was.
async function installHint(targetDir) {
  try {
    const { stack: pin } = await loadRenderState(targetDir);
    const stack = await resolveStack(targetDir, pin);
    const trace = await detectInstallTrace(targetDir, stack);
    if (trace?.state !== 'absent') return '';
    const how = stack.cmdBootstrap !== '(configure)' ? `\`${stack.cmdBootstrap}\`` : '저장소의 설치 방법';
    return `\n   ℹ️ 환경 원인일 수 있습니다 — ${trace.lockfile}은 있는데 설치 흔적(${trace.trace.join('|')})이 없습니다. 코드를 고치기 전에 ${how}로 준비하세요.`;
  } catch { return ''; }
}

// Every command `commit` declares, whatever its shape; null when the shape is wrong.
function allCommitCommands(commit) {
  return isCommandList(commit) ? commit : isCommandMap(commit) ? [...new Set(Object.values(commit).flat())] : null;
}

// An option whose key is not, character for character, one of those commands silently drops out.
// Printed here (stderr) and returned, so a passing `gate commit` can also carry it in its systemMessage.
function strayOptionsWarning(commands, options) {
  const stray = Object.keys(options).filter(k => !commands.includes(k));
  if (!stray.length) return '';
  const warning = `⚠️ ${GATES_REL} 의 commandOptions 키 ${stray.length}개가 어떤 commit 명령과도 글자까지 같지 않아 무시됩니다: ${stray.map(k => JSON.stringify(k)).join(', ')}`;
  console.error(warning);
  return warning;
}

function isCommandList(list) {
  return Array.isArray(list) && list.every(c => typeof c === 'string' && c.trim());
}

function isCommandMap(commit) {
  return commit && typeof commit === 'object' && !Array.isArray(commit)
    && Object.entries(commit).every(([key, cmds]) => key.trim() && isCommandList(cmds));
}

// Changed relative to HEAD: staged, unstaged and untracked. The hook fires before
// `git add && git commit` has staged anything, so the index alone can be empty (spec R7).
// null — no HEAD yet, or git unavailable — means "treat everything as changed".
function changedFiles(dir) {
  const git = args => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (git(['rev-parse', '--verify', '-q', 'HEAD']).status !== 0) return null;
  // --no-renames: a move between workspaces must count against both sides, not just the destination.
  const diff = git(['diff', '-z', '--name-only', '--no-renames', '--relative', 'HEAD']);
  const others = git(['ls-files', '-z', '--others', '--exclude-standard']);
  if (diff.status !== 0 || others.status !== 0) return null;
  return `${diff.stdout}${others.stdout}`.split('\0').filter(Boolean);
}

// A key names a directory (glob allowed); a file belongs to it when any of its parent
// directories matches. "." is the leftover bucket: it runs when some change matched no other key.
function selectByChange(commit, changed) {
  const keys = Object.keys(commit);
  const files = changed();
  let selected = keys;
  if (files !== null) {
    const norm = k => k.replace(/^\.\//, '').replace(/\/+$/, '');
    const under = (key, file) => {
      for (let d = posix.dirname(file); d !== '.'; d = posix.dirname(d)) if (matchesGlob(d, norm(key))) return true;
      return false;
    };
    const hit = new Set();
    let stray = false;
    for (const file of files) {
      const owners = keys.filter(k => k !== '.' && under(k, file));
      owners.forEach(k => hit.add(k));
      if (!owners.length) stray = true;
    }
    selected = keys.filter(k => (k === '.' ? stray : hit.has(k)));
  }
  return [...new Set(selected.flatMap(k => commit[k]))];
}

// A convenience, not a control: every failure ends quietly with exit 0.
async function gateFormat(ctx, file) {
  let gates, root, abs;
  try {
    gates = await readGates(ctx.targetDir);
    // realpath both sides: on macOS the cwd resolves to /private/var while the edited path
    // may arrive as /var, and a lexical relative() would then place the file outside the project.
    root = await realpath(ctx.targetDir);
    abs = await realpath(isAbsolute(file) ? file : join(ctx.targetDir, file));
  } catch { return; }
  const format = gates?.format;
  if (!format || typeof format !== 'object' || Array.isArray(format)) return;
  const rel = relative(root, abs);
  if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return;
  for (const [glob, cmds] of Object.entries(format)) {
    if (!Array.isArray(cmds) || !matchesGlob(glob.includes('/') ? rel : basename(rel), glob)) continue;
    for (const cmd of cmds) {
      if (typeof cmd !== 'string' || !cmd.trim()) continue;
      // The path rides in as "$1", never spliced into the command string, so spaces and quotes are safe.
      spawnSync('/bin/sh', ['-c', `${cmd} "$@"`, 'sh', file], { cwd: ctx.targetDir, stdio: 'ignore' });
    }
  }
}

// Re-applies the current detection as a proposal. The one place that may replace confirmed
// gates — and only after an explicit yes (the default flips to "no" when it would overwrite).
async function gateSuggest(ctx) {
  let existing;
  try { existing = await readGates(ctx.targetDir); }
  catch (e) { console.error(`gate suggest: ${e.message}`); process.exitCode = 1; return; }
  const { stack: pin } = await loadRenderState(ctx.targetDir);   // same stack resolution as init
  // No `stored` here: suggest is where a confirmed shape is deliberately re-confirmed.
  const shape = await resolveShape(ctx.targetDir, { yes: Boolean(ctx.flags.yes) });
  const proposal = await buildProposal(ctx.targetDir, await resolveStack(ctx.targetDir, pin), { shape });
  console.log(describeProposal(proposal));
  const overwriting = existing !== null;
  if (overwriting) {
    const opts = existing.commandOptions && typeof existing.commandOptions === 'object' ? ` · 현재 commandOptions 키: ${JSON.stringify(Object.keys(existing.commandOptions))}` : '';
    console.log(`  현재 commit: ${JSON.stringify(existing.commit ?? null)}${opts} — 기록하면 ${GATES_REL} 전체(commit·format·fingerprint·commandOptions)를 덮어씁니다.`);
  }
  const ok = ctx.flags.yes || await confirm(`이 제안을 ${GATES_REL} 에 기록할까요?`, { defaultYes: !overwriting });
  if (!ok) { console.log('기록하지 않았습니다.'); return; }
  await applyProposal(ctx.targetDir, proposal);
  console.log(`✓ ${GATES_REL} 갱신 — 팀과 공유하려면 커밋하세요.`);
}
