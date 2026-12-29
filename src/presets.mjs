// Commit-gate presets: language and tool knowledge lives in templates/presets/*.json as data,
// never in hook or CLI code (D11). This module only interprets that data — it picks a preset by
// stack id, evaluates its conditions against the project, and turns it into a proposal the
// developer confirms before anything is written to .harness/gates.json (D8).
import { readFile, readdir, access, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

// Team state, committed with the repo — unlike .harness/config.json, which init gitignores per
// user. A per-user gate would leave every teammate but the one who confirmed it ungated.
export const GATES_REL = '.harness/gates.json';

// Shipped with the package (`files` includes templates) but never copied into a consumer —
// init copies only the .claude/{hooks,rules,skills} and docs subtrees.
const PRESET_DIR = new URL('../templates/presets/', import.meta.url);

export async function loadPresets() {
  const names = (await readdir(PRESET_DIR)).filter(n => n.endsWith('.json')).sort();
  return Promise.all(names.map(async n => JSON.parse(await readFile(new URL(n, PRESET_DIR), 'utf8'))));
}

// Rules presets: which shipped `.claude/rules` files suit which stack. The files themselves stay
// in templates/.claude/rules — moving them would break the stock-sha history migrate relies on.
const RULE_PRESET_DIR = new URL('rules/', PRESET_DIR);

export async function loadRulePresets() {
  const names = (await readdir(RULE_PRESET_DIR)).filter(n => n.endsWith('.json')).sort();
  return Promise.all(names.map(async n => JSON.parse(await readFile(new URL(n, RULE_PRESET_DIR), 'utf8'))));
}

// → [{ dir, preset, files }]. Without a workspace shape the one target is the project root,
// judged by the effective stack id (explicit --stack, else detection) exactly as the old fixed
// RN gate did. With one, each *app* workspace is judged by its own stack id — a package that
// merely depends on react-native gets nothing (spec G4) — and the root app by the effective id.
export async function planRuleInstalls(shape, effectiveStackId) {
  const targets = shape && shape.shape !== 'single'
    ? shape.workspaces.filter(w => w.kind === 'app').map(w => ({ dir: w.dir, stackId: w.dir === '.' ? effectiveStackId : w.stackId }))
    : [{ dir: '.', stackId: effectiveStackId }];
  const presets = await loadRulePresets();
  const out = [];
  for (const t of targets) {
    for (const p of presets) if (t.stackId && p.match?.stackIds?.includes(t.stackId)) out.push({ dir: t.dir, preset: p.id, files: p.files });
  }
  return out;
}

export function describeRuleInstalls(installs) {
  if (!installs.length) return '';
  return ['rules 프리셋:', ...installs.map(i => `  ${i.dir === '.' ? '(루트)' : i.dir} → ${i.preset} rules ${i.files.length}종${i.dir === '.' ? '' : ` (paths: ${i.dir}/…)`}`)].join('\n');
}

export function selectPreset(presets, stackId) {
  return presets.find(p => p.match?.stackIds?.includes(stackId)) ?? presets.find(p => p.id === 'generic');
}

async function readText(p) { try { return await readFile(p, 'utf8'); } catch { return null; } }
async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function readJson(p) { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return null; } }

const nonEmpty = v => (Array.isArray(v) ? v.length > 0
  : v && typeof v === 'object' ? Object.keys(v).length > 0
  : typeof v === 'string' && v.length > 0);

// The condition kinds are generic data lookups; which file or script means what is known
// only to the preset JSON. An array is any-of.
export async function holds(dir, pkg, cond) {
  if (Array.isArray(cond)) {
    for (const c of cond) if (await holds(dir, pkg, c)) return true;
    return false;
  }
  if (cond.file) return exists(join(dir, cond.file));
  if (cond.script) return Boolean(pkg?.scripts?.[cond.script]);
  if (cond.dependency) return Object.hasOwn({ ...pkg?.dependencies, ...pkg?.devDependencies }, cond.dependency);
  // Apps ship their framework in `dependencies`; libraries keep it in peer/dev dependencies.
  if (cond.runtimeDependency) return Object.hasOwn(pkg?.dependencies ?? {}, cond.runtimeDependency);
  if (cond.fileContains) return (await readText(join(dir, cond.fileContains[0])))?.includes(cond.fileContains[1]) ?? false;
  // A substring cannot tell `"dependencies": {}` from a real list, and pnpm keeps a one-line package.json as it was.
  // [file, ...keys] walks nested keys — `engines` holding only `npm` is not a runtime version.
  if (cond.nonEmptyKey) {
    const [file, ...keys] = cond.nonEmptyKey;
    return nonEmpty(keys.reduce((v, k) => v?.[k], await readJson(join(dir, file))));
  }
  throw new Error(`unknown preset condition: ${JSON.stringify(cond)}`);
}

// First entry whose `when` holds, read top-down like a commit list. The env rules (D12) use it:
// which lockfile means which package manager or bootstrap command is known only to the preset.
export async function firstHolding(dir, pkg, rules = []) {
  for (const rule of rules) if (await holds(dir, pkg, rule.when)) return rule;
  return null;
}

// The file a single-file condition reads. A report points at the declaration's path, never its
// content (D12); a condition that names no single file is a preset authoring error, not "no lockfile".
// `script` reads package.json, as holds() does.
function condFile(cond) {
  if (cond?.file) return cond.file;
  if (cond?.fileContains) return cond.fileContains[0];
  if (cond?.nonEmptyKey) return cond.nonEmptyKey[0];
  if (cond?.script) return 'package.json';
  throw new Error(`preset condition needs a single file: ${JSON.stringify(cond)}`);
}

// What a reader would add to answer a blank: the file, or the key inside it.
function condHint(cond) {
  if (cond?.nonEmptyKey) return `${cond.nonEmptyKey[0]}#${cond.nonEmptyKey.slice(1).join('.')}`;
  if (cond?.script) return `package.json#scripts.${cond.script}`;
  return condFile(cond);
}

// D12 정정의 자기 서술 계약 Q1–Q4. When a question is asked is the harness's (D12 "해당 없으면 묻지 않는다");
// which file answers it is the preset's `env.declare`. Q1 covers only the runtime-version half — the tools a
// repo needs have no closed set of declaration formats. Q3 is never reported blank: whether a repo needs
// services cannot be read off its declarations, so it is pointed at only when declared.
export const DECLARATION_QUESTIONS = [
  { key: 'runtimeVersion', question: 'Q1', label: '런타임 버전', asks: 'always' },
  { key: 'lockfile', question: 'Q2', label: 'lockfile', asks: 'hasDependencies' },
  { key: 'serviceFiles', question: 'Q3', label: '서비스·환경 변수 계약 파일', asks: 'whenDeclared' },
  { key: 'bootstrap', question: 'Q4', label: 'bootstrap', asks: 'hasDependencies' },
];

// Q4's machine-readable answer is the pm's lockfile-keeping bootstrap rule (env-describe), so its `when`s
// come first; scripts and files the preset names answer it too.
function answers(env, key, pm) {
  const own = env.declare[key] ?? [];
  return key === 'bootstrap' ? [...(env.bootstrap?.[pm] ?? []).map(r => r.when), ...own] : own;
}

// Role ① of the D12 correction: per question, the paths of the declarations that answer it, `blank` when it is
// asked and nothing does, null when it is not asked. null overall = the preset declares nothing (go, generic).
export async function detectDeclarations(dir, stack) {
  const { env } = selectPreset(await loadPresets(), stack.id);
  if (!env?.declare) return null;
  const pkg = await readPkg(dir);
  const hasDependencies = await holds(dir, pkg, env.declare.hasDependencies ?? []);
  const out = {};
  for (const { key, question, asks } of DECLARATION_QUESTIONS) {
    const paths = [];
    for (const cond of answers(env, key, stack.packageManager)) if (await holds(dir, pkg, cond)) paths.push(condFile(cond));
    const unique = [...new Set(paths)];
    const asked = asks === 'always' || (asks === 'hasDependencies' && hasDependencies) || (asks === 'whenDeclared' && unique.length);
    out[key] = asked ? { question, state: unique.length ? 'declared' : 'blank', paths: unique } : null;
  }
  return out;
}

// key → the declarations that would answer it, for a blank's report.
export async function declarationHints(stack) {
  const { env } = selectPreset(await loadPresets(), stack.id);
  if (!env?.declare) return null;
  return Object.fromEntries(DECLARATION_QUESTIONS.map(({ key }) => [key, [...new Set(answers(env, key, stack.packageManager).map(condHint))]]));
}

// Q5's install axis (D12): does the install the lockfile declares exist on disk? Which lockfile
// leaves which trace is the preset's `env.installTrace.<pm>`; any one trace path present counts.
// null = no rule applies (no lockfile, or poetry, whose venv lives outside the repo). `present`
// says only that an install happened, not that it matches the lockfile.
export async function detectInstallTrace(dir, stack) {
  const preset = selectPreset(await loadPresets(), stack.id);
  const pkg = await readPkg(dir);
  const rule = await firstHolding(dir, pkg, preset.env?.installTrace?.[stack.packageManager]);
  if (!rule) return null;
  const present = await holds(dir, pkg, rule.trace.map(file => ({ file })));
  return { state: present ? 'present' : 'absent', lockfile: condFile(rule.when), trace: rule.trace };
}

// null when absent; throws on malformed JSON or a non-object top level so callers can tell
// "not configured" from "configured wrong".
export async function readGates(targetDir) {
  let text;
  try { text = await readFile(join(targetDir, GATES_REL), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let parsed;
  try { parsed = JSON.parse(text); }
  catch (e) { throw new Error(`${GATES_REL} 이 malformed JSON 입니다: ${e.message}`); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${GATES_REL} 이 malformed 입니다: 최상위가 객체가 아님`);
  }
  return parsed;
}

async function readPkg(dir) {
  const text = await readText(join(dir, 'package.json'));
  try { return text ? JSON.parse(text) : null; } catch { return null; /* a broken package.json satisfies no condition */ }
}

// Runs one preset's commit/format items against one directory. `tag` prefixes signals and
// deferred entries so a workspace's conditions stay apart from its siblings'; `wrap` turns a
// command into the form that runs inside that workspace.
async function evaluate(preset, dir, vars, { unattended, signals, tag = '', wrap = c => c }) {
  const pkg = await readPkg(dir);
  const label = tag ? `${tag} ` : '';
  const fill = cmd => cmd.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  // true = take it, null = holds but deferred, false = condition not met.
  const take = async item => {
    if (item.when && !(await holds(dir, pkg, item.when))) return false;
    if (unattended && item.confirm) return null;
    if (item.when) signals.add(tag + JSON.stringify(item.when));
    return true;
  };
  const commit = [], format = {}, deferred = [], commandOptions = {};
  for (const item of preset.commit ?? []) {
    const t = await take(item);
    if (t) {
      const cmd = wrap(fill(item.run));
      commit.push(cmd);
      // Copied as data under the filled command string: which files and output lines matter is the preset's.
      const opt = Object.fromEntries(['changed', 'baseline'].filter(k => item[k] !== undefined).map(k => [k, item[k]]));
      if (Object.keys(opt).length) commandOptions[cmd] = opt;
    }
    else if (t === null) deferred.push(label + wrap(fill(item.run)));
  }
  for (const item of preset.format ?? []) {
    const t = await take(item);
    if (t) format[item.glob] = item.run.map(fill);
    else if (t === null) deferred.push(`${label}format ${item.glob} → ${item.run.map(fill).join(' ; ')}`);
  }
  return { commit, format, deferred, commandOptions };
}

// turbo·nx compute the affected set themselves; which tool and which task names exist is
// preset data. The first entry whose tool is present wins, and only tasks whose own
// condition holds are named — turbo fails on a task its config does not define.
async function delegateCommand(preset, dir, vars, { unattended, signals }) {
  for (const d of preset.delegate ?? []) {
    if (!(await holds(dir, null, d.when))) continue;
    const names = [], taskSignals = [];
    for (const t of d.tasks ?? []) {
      if (t.when && !(await holds(dir, null, t.when))) continue;
      names.push(t.name);
      if (t.when) taskSignals.push(JSON.stringify(t.when));
    }
    if (!names.length) continue;
    const cmd = d.run.replace(/\{(\w+)\}/g, (m, k) => (k === 'tasks' ? names.join(' ') : vars[k] ?? m));
    if (unattended && d.confirm) return { commit: [], deferred: [cmd] };
    for (const sig of [JSON.stringify(d.when), ...taskSignals]) signals.add(sig);
    return { commit: [cmd], deferred: [] };
  }
  return null;
}

const shellDir = d => (/^[\w./-]+$/.test(d) ? d : `'${d.replace(/'/g, `'\\''`)}'`);

// `stack` is a resolveStack() profile — only `id` and `packageManager` are used.
// The fingerprint keeps just the conditions that held, so a change that cannot alter the
// proposal (say, a new `build` script) never shows up as drift.
// `unattended` (init/migrate --yes) holds back entries a preset marks `confirm` — commands the
// old hook never ran — so nobody's commits start failing on a step no human looked at. They are
// listed as `deferred` and left out of the fingerprint, which lets doctor surface them later.
// `shape` is the *confirmed* repo shape (detectRepoShape, or { shape: 'single' } when the
// developer rejected a detected one). Without it — no workspaces found — the proposal and its
// fingerprint are exactly what they were before shapes existed.
export async function buildProposal(dir, stack, { unattended = false, shape = null } = {}) {
  const presets = await loadPresets();
  const preset = selectPreset(presets, stack.id);
  const pm = stack.packageManager;
  const vars = preset.pm?.[pm] ?? {};
  const signals = new Set();
  const opts = { unattended, signals };
  const workspaces = shape && shape.shape !== 'single' ? shape.workspaces : null;

  // commandOptions ride along only here: workspace and delegate shapes get none (keys there would
  // name `cd <ws> && …` commands and per-workspace baseline files nobody has designed yet).
  // They are not signals, so the fingerprint — and doctor's drift check — is what it was without them.
  if (!workspaces) {
    const { commit, format, deferred, commandOptions } = await evaluate(preset, dir, vars, opts);
    const fingerprint = { preset: preset.id, pm, ...(shape ? { shape: 'single' } : {}), signals: [...signals].sort() };
    return { commit, format, fingerprint, deferred, ...(Object.keys(commandOptions).length ? { commandOptions } : {}) };
  }

  const fingerprint = () => ({
    preset: preset.id, pm, shape: shape.shape,
    workspaces: workspaces.map(w => w.dir).sort(), signals: [...signals].sort(),
  });
  const delegated = await delegateCommand(preset, dir, vars, opts);
  if (delegated?.commit.length) return { commit: delegated.commit, format: {}, fingerprint: fingerprint(), deferred: delegated.deferred };
  if (delegated) {
    // Unattended and the delegate needs a human: keep what the old hook ran (the root list)
    // instead of leaving the repo ungated. The delegate's conditions are not in the
    // fingerprint, so doctor raises it again until `gate suggest` confirms it.
    const root = await evaluate(preset, dir, vars, opts);
    return { commit: root.commit, format: root.format, fingerprint: fingerprint(), deferred: [...delegated.deferred, ...root.deferred] };
  }

  // No tool: one list per workspace, run from inside it so every package manager works
  // without its own workspace flag. The root app is the "." key (spec R6·G3).
  const commit = {}, format = {}, deferred = [];
  for (const ws of workspaces) {
    const wsPreset = selectPreset(presets, ws.stackId);
    const inRoot = ws.dir === '.';
    const r = await evaluate(wsPreset, inRoot ? dir : join(dir, ws.dir), wsPreset.pm?.[pm] ?? {}, {
      ...opts,
      tag: `${ws.dir}:`,
      wrap: inRoot ? c => c : c => `cd ${shellDir(ws.dir)} && ${c}`,
    });
    if (r.commit.length) commit[ws.dir] = r.commit;
    for (const [glob, cmds] of Object.entries(r.format)) format[glob] ??= cmds;
    deferred.push(...r.deferred);
  }
  return { commit, format, fingerprint: fingerprint(), deferred };
}

// The whole file is harness-owned — callers decide whether replacing it is allowed.
export async function applyProposal(targetDir, { commit, format, fingerprint, commandOptions }) {
  await mkdir(join(targetDir, '.harness'), { recursive: true });
  const gates = { commit, format, fingerprint, ...(commandOptions && Object.keys(commandOptions).length ? { commandOptions } : {}) };
  await writeFile(join(targetDir, GATES_REL), `${JSON.stringify(gates, null, 2)}\n`);
}

export function describeProposal({ commit, format, fingerprint, deferred = [], commandOptions = {} }) {
  const shapeNote = fingerprint.shape ? `, 모양: ${fingerprint.shape}` : '';
  const lines = [`커밋 게이트 제안 (프리셋: ${fingerprint.preset}, 패키지 매니저: ${fingerprint.pm}${shapeNote}) → ${GATES_REL}`];
  if (Array.isArray(commit)) for (const c of commit) lines.push(`  commit: ${c}`);
  else for (const [key, cmds] of Object.entries(commit)) for (const c of cmds) lines.push(`  commit [${key}]: ${c}`);
  for (const [glob, cmds] of Object.entries(format)) lines.push(`  format: ${glob} → ${cmds.join(' ; ')}`);
  for (const [cmd, opt] of Object.entries(commandOptions)) {
    const parts = [];
    if (opt.changed) parts.push(`바뀐 파일이 ${opt.changed.join(' ')} 에 맞을 때만 실행`);
    if (opt.baseline) parts.push(`기준선 ${opt.baseline.file} 이 있으면 그 밖의 진단 줄만 실패`);
    lines.push(`  commandOptions [${cmd}]: ${parts.join(' · ')}`);
  }
  if (lines.length === 1) lines.push('  (제안할 명령 없음 — 게이트는 아무것도 실행하지 않습니다)');
  if (deferred.length) {
    lines.push('  추가 제안 (확인 필요 — 예전 훅에 없던 명령이라 자동 기록하지 않음, `harness-team gate suggest`로 검토):');
    for (const d of deferred) lines.push(`    ${d}`);
  }
  return lines.join('\n');
}

const isWorkspaceShape = shape => shape === 'app-packages' || shape === 'monorepo';

// Shape names that differ only by app count (app-packages ↔ monorepo) are not drift — the
// gate is generated the same way for both. Moving between single and a workspace shape is,
// and so is any change in the set of workspace directories.
export function fingerprintDrift(stored, now) {
  const parts = [];
  if (stored?.preset !== now.preset) parts.push(`프리셋 ${stored?.preset} → ${now.preset}`);
  if (stored?.pm !== now.pm) parts.push(`패키지 매니저 ${stored?.pm} → ${now.pm}`);
  if (isWorkspaceShape(stored?.shape) !== isWorkspaceShape(now.shape)) {
    parts.push(`모양 ${stored?.shape ?? 'single'} → ${now.shape ?? 'single'}`);
  }
  const wsBefore = new Set(stored?.workspaces ?? []);
  const wsAfter = new Set(now.workspaces ?? []);
  for (const w of wsAfter) if (!wsBefore.has(w)) parts.push(`+workspace ${w}`);
  for (const w of wsBefore) if (!wsAfter.has(w)) parts.push(`-workspace ${w}`);
  const before = new Set(stored?.signals ?? []);
  const after = new Set(now.signals);
  for (const s of after) if (!before.has(s)) parts.push(`+${s}`);
  for (const s of before) if (!after.has(s)) parts.push(`-${s}`);
  return parts.length ? parts.join(', ') : null;
}
