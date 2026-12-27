#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { resolveInvocation } from '../src/cli-args.mjs';
import { runInit } from '../src/commands/init.mjs';
import { runSync } from '../src/commands/sync.mjs';
import { runDoctor } from '../src/commands/doctor.mjs';
import { runStack } from '../src/commands/stack.mjs';
import { runScope } from '../src/commands/scope.mjs';
import { runPrCheck } from '../src/commands/pr-check.mjs';
import { runConfig } from '../src/commands/config.mjs';
import { runGate } from '../src/commands/gate.mjs';
import { runDiagram } from '../src/commands/diagram.mjs';
import { runBrief } from '../src/commands/brief.mjs';
import { runTask, runReopen, runList, runDone, runHandoffAuto, runRetro } from '../src/commands/task.mjs';
import { runClean } from '../src/commands/clean.mjs';
import { runMigrate } from '../src/commands/migrate.mjs';
import { runRelease } from '../src/commands/release.mjs';
import { runSessionContext } from '../src/commands/session-context.mjs';
import { runBoundary } from '../src/commands/boundary.mjs';
import { runScenario } from '../src/commands/scenario.mjs';
import { runSummary } from '../src/commands/summary.mjs';
import { runObserve } from '../src/commands/observe.mjs';
import { runRules } from '../src/commands/rules.mjs';
import { runReview } from '../src/commands/review.mjs';
import { runWiki } from '../src/commands/wiki.mjs';
import { findHookTarget, hookMarker } from '../src/hook-target.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

async function main() {
  const argv = process.argv.slice(2);

  // Resolve what the invocation is before anything can act on it. `--help`
  // anywhere, `--version`, an unknown command, and an unrecognized flag all
  // return here without reaching the router below — see src/cli-args.mjs for
  // why that ordering is the whole point.
  const invocation = resolveInvocation(argv);
  if (invocation.kind === 'help') {
    console.log(invocation.text);
    return;
  }
  if (invocation.kind === 'version') {
    const pkg = JSON.parse(await readFile(resolve(ROOT, 'package.json'), 'utf8'));
    console.log(pkg.version);
    return;
  }
  if (invocation.kind === 'error') {
    console.error(`${invocation.message}\n`);
    console.error(invocation.text);
    process.exit(invocation.code);
  }

  const { cmd, positional, flags } = invocation;

  const taskCmds = new Set(['task', 'reopen', 'list', 'summary', 'done', 'clean', 'handoff', 'retro', 'release', 'context', 'boundary', 'scenario', 'session-context', 'observe', 'rules', 'review', 'config', 'diagram', 'brief', 'gate', 'wiki']);
  const marker = hookMarker(cmd, positional[0]);
  const hookRoot = !flags.target && marker ? findHookTarget(process.cwd(), marker) : null;
  // The target may move above the cwd, so pin a relative `gate format <file>` to the cwd first.
  if (hookRoot && cmd === 'gate' && positional[1]) positional[1] = resolve(process.cwd(), positional[1]);
  const target = flags.target || hookRoot || (taskCmds.has(cmd) ? process.cwd() : positional[0]) || process.cwd();
  const ctx = {
    root: ROOT,
    targetDir: resolve(process.cwd(), target),
    flags,
    taskArgs: (cmd === 'task' || cmd === 'reopen' || cmd === 'clean' || cmd === 'retro' || cmd === 'release' || cmd === 'context' || cmd === 'boundary' || cmd === 'scenario' || cmd === 'rules' || cmd === 'review' || cmd === 'config' || cmd === 'diagram' || cmd === 'brief' || cmd === 'gate' || cmd === 'wiki') ? positional : [],
  };

  switch (cmd) {
    case 'init': return runInit(ctx);
    case 'migrate': return runMigrate(ctx);
    case 'sync': return runSync(ctx);
    case 'doctor': return runDoctor(ctx);
    case 'stack': return runStack(ctx);
    case 'scope': return runScope(ctx);
    case 'pr-check': return runPrCheck(ctx);
    case 'config': return runConfig(ctx);
    case 'gate': return runGate(ctx);
    case 'diagram': return runDiagram(ctx);
    case 'brief': return runBrief(ctx);
    case 'wiki': return runWiki(ctx);
    case 'task': return runTask(ctx);
    case 'reopen': return runReopen(ctx);
    case 'list': return runList(ctx);
    case 'summary': return runSummary(ctx);
    case 'observe': return runObserve(ctx);
    case 'done': return runDone(ctx);
    case 'clean': return runClean(ctx);
    case 'handoff': return runHandoffAuto(ctx);
    case 'boundary': return runBoundary(ctx);
    case 'scenario': return runScenario(ctx);
    case 'session-context': return runSessionContext(ctx);
    case 'retro': return runRetro(ctx);
    case 'rules': return runRules(ctx);
    case 'review': return runReview(ctx);
    case 'release': return runRelease(ctx);
    // Unreachable: resolveInvocation answers help/version, rejects unknown
    // commands, and only returns `run` for a name listed in COMMANDS. A miss
    // here means the table and the router drifted apart.
    default:
      throw new Error(`Unrouted command: ${cmd}`);
  }
}

main().catch(err => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
