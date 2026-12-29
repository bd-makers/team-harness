// Argument contract for `bin/harness-team.mjs`.
//
// This module exists because the CLI used to answer `--help` only when it sat in
// the command slot: `harness-team release --help` parsed `help` as an ordinary
// boolean flag, fell through to the router, and performed a real patch release.
// Every agent and human who probes an unfamiliar CLI with `--help` triggered it,
// and the same hole made a typo (`--dryrun`) a live release too, because unknown
// flags were silently accepted as `true`.
//
// The fix is to resolve the whole invocation up front and answer help/version or
// reject bad flags *before* the caller builds a context or touches the router.
// `resolveInvocation` is pure, so the guard can be tested by asserting on its
// return value instead of spawning a command that would mutate the repo if the
// guard ever regressed.

import { KNOWN_STACK_IDS } from './detect-stack.mjs';

export const VALUE_FLAGS = new Set(['stack', 'shape', 'member', 'target', 'days', 'name', 'paths', 'framing', 'rubric', 'prompt-file', 'scope', 'base', 'area', 'pr', 'model', 'reviewer', 'view', 'stage', 'reason']);

// Accepted on every command: they change where the harness looks or how it
// reports, not what it does. Keeping them global means a hook can pass --target
// to any subcommand without the registry having to enumerate it per command.
export const GLOBAL_FLAGS = ['target', 'member', 'yes', 'json'];

export const SCOPES = ['worktree', 'diff', 'task-docs'];

// 다이어그램 뷰 — 파일 하나가 관점 하나다(`<name>-diagram-<view>.svg`). 이름 없는 레거시 뷰(`<name>-diagram.html`)는
// 여기에 넣지 않는다 — `--view` 를 주지 않은 것이 레거시다. diagram·pr-check 가 이 목록을 읽는다.
export const DIAGRAM_VIEWS = ['sequence', 'module'];

// 값 계약은 커맨드가 아니라 플래그 이름에 묶는다. 커맨드마다 가드를 두면 플래그를 복제할 때 가드만 빠졌다 —
// `stack --stack 오타`와 `scope --scope 오타`가 각각 성공한 판정으로 나왔다. 여기 있으면 COMMANDS 에 선언만 해도 검사된다.
// 브리프 단계 — `spec` 만 있다. 설계의 `ship`(plan 단계·artifact 결과)은 후순위라 첫 PR 에서 뺐다(task-brief R1) —
// 하는 일 없는 값을 광고하지 않는다. 더하면 하위 호환이다(플래그 없음 = spec).
export const BRIEF_STAGES = ['spec'];

export const FLAG_CHOICES = { stack: KNOWN_STACK_IDS, scope: SCOPES, view: DIAGRAM_VIEWS, stage: BRIEF_STAGES };

const INIT_FLAGS = ['stack', 'shape'];

// Single source for the command table: `--help` renders from `summary`, flag
// validation reads `flags`. A flag that is not listed here cannot be passed,
// so an accepted flag and a documented flag are the same thing by construction.
export const COMMANDS = [
  // init is also the re-run verb: agent files are marker-merged and static assets
  // skip existing files, so applying it to a project that already has the harness
  // refreshes managed sections without touching user text.
  { name: 'init', args: '[dir]', summary: 'Scaffold the harness, or refresh an existing install (non-destructive)', flags: INIT_FLAGS },
  // `--adopt-reviews` is opt-in on purpose: it flips legacy tasks to CLI-owned review
  // evidence, which drops their hand-written verify markers from the guard's count.
  // Every other migrate step is a structure move that is safe unattended; this one is not,
  // so it never runs from a bare `migrate` (or from `--yes` alone).
  { name: 'migrate', args: '[dir] [--adopt-reviews]', summary: 'Migrate to latest: task structure (→0.6, →0.7 artifact.md split); --adopt-reviews moves legacy tasks to CLI-owned review evidence',
    flags: ['adopt-reviews'] },
  { name: 'sync', args: '[dir]', summary: 'Mirror .claude/rules → .cursor/rules and reinstall the post-commit and pre-push hooks (--no-hooks: mirror only)', flags: ['no-hooks'] },
  { name: 'doctor', args: '[dir]', summary: 'Diagnose harness integrity', flags: [] },
  // Read-only. Owns the dependency lookup that the three test commands' 0단계 used to
  // describe in prose three times over; the judgment steps (convention sampling, the
  // missing-runner branch, the Docker branch) stay in those documents.
  { name: 'stack', args: '[dir]', summary: 'Report the detected stack + testing profile (read-only)', flags: ['stack'] },
  // Read-only. Owns the base/scope ladder that harness-ship.md used to make the agent run by
  // hand; the rule itself still lives in harness-review.md (doc is 정본, review.mjs mirrors it).
  { name: 'scope', args: '[dir]', summary: 'Resolve the review/ship scope and base ref (read-only)', flags: ['scope', 'base'] },
  // Read-only. The one thing the harness enforces (D11): the task docs a PR carries. ship, the git
  // pre-push hook (`--pre-push` reads git's ref lines from stdin) and a team's CI all call this.
  { name: 'pr-check', args: '[dir] [--base <ref>] [--pre-push]', summary: 'Check that the branch carries its task docs (spec/plan/artifact; diagram is advisory) for a PR (read-only; exit 1 when missing)', flags: ['base', 'pre-push'] },
  // Owns the read-modify-write that harness-spec.md 4단계 used to describe in prose (preserve `user`,
  // refuse malformed JSON). Values are always strings; the judgment of *what* to ask stays in the doc.
  { name: 'config', args: 'get [<key>] | set <key> <value>', summary: 'Read or set one dotted key in .harness/config.json (read-modify-write; refuses malformed JSON)', flags: [] },
  // Runs only what .harness/config.json declares (the hooks are thin wrappers around it), and
  // proposes those lists from templates/presets — language knowledge stays in preset data (D11).
  { name: 'gate', args: 'commit | baseline | format <file> | suggest', summary: 'Run the commit gate / format commands declared in .harness/gates.json, record the baselines its commandOptions declare, or propose them from a preset', flags: [] },
  // Owns the diagram opt-in's *record* step (artifact line + plan checkbox) that three command docs
  // used to describe in three different wordings. Probe/degrade (session-only judgment) stay in prose.
  // `--view` picks one per-view diagram (standalone SVG + plan step); without it the legacy single HTML diagram is recorded as before.
  { name: 'diagram', args: `record [--view ${DIAGRAM_VIEWS.join('|')}] [--skipped] [note ...]`, summary: "Record the diagram outcome in the active task's artifact and close its plan step (--view: one per-view SVG, rejected unless self-contained; --skipped needs a reason)", flags: ['view', 'skipped'] },
  // Renders fixed spec sections verbatim — no agent writes the deck, so it carries no fact the spec lacks (decision A3-1).
  // The review gate in commands/harness-task.md calls it; there is no slash command of its own.
  { name: 'brief', args: `[--stage ${BRIEF_STAGES.join('|')}]`, summary: "Render the active task's spec sections (purpose, scope, R1 findings, design, ontology, open items, scenarios) verbatim as a review slide deck <name>-brief.html, plus its self-contained view SVGs as image slides after the design section (no script, no external assets)", flags: ['stage'] },
  // Read-only. Owns the deterministic inputs of the wiki compile (/harness-wiki): provenance (PR · introducing
  // commit · author), the exact provenance marker, where the task is already compiled, and the project's rule files.
  // The compile itself (what goes where) is LLM judgment and stays in commands/harness-wiki.md.
  { name: 'wiki', args: 'sources [<user>/<task>] [--pr <N>] | sources --all', summary: "Report a merged task's wiki compile inputs: provenance, marker, existing compiles, wiki/90_system rules; --all lists every task as compilable, compiled or blocked (read-only)", flags: ['pr', 'all'] },
  // `--reviewer` writes the spec's Done evidence block, so it is accepted only when the task is created —
  // the CLI never edits a spec a human already owns (runTask rejects it for an existing task).
  // `--no-review-gate` is creation-only for the same reason: the gate is a plan line, and an existing plan is human-owned.
  { name: 'task', args: '<name> [--area <area>] [--reviewer <profile>] [--no-review-gate]', summary: 'Create or activate a task (--area records its monorepo app/service in meta; --reviewer records a .harness/reviewers.json profile in a new spec; a new plan starts with a human spec-review step unless --no-review-gate)', flags: ['area', 'reviewer', 'no-review-gate'] },
  // `--remote` reads local refs/remotes/origin/* only (no fetch): tasks on unmerged origin branches
  // that the checked-out branch does not have. Opt-in so plain `list` stays filesystem-only.
  { name: 'list', args: '[--area <area>] [--remote]', summary: 'List all tasks (--area filters by meta.area; --remote adds tasks only on unmerged origin branches, as of the last fetch)', flags: ['area', 'remote'] },
  { name: 'summary', args: '[--write|--check] [--force]',
    summary: 'Render the task ledger from task dirs (--write is default-branch only)',
    flags: ['write', 'check', 'force'] },
  // done-derive R6: `task <name>` 이 하는 재개 전이와 같지만 종결된 task 에만 동작한다(아니면 exit 1·무쓰기).
  { name: 'reopen', args: '<name> [--reason <text>]', summary: "Reopen a task closed on the default branch: records reopenedAt and adds '- [ ] 재개: <reason>' to its plan (exit 1 if not closed)", flags: ['reason'] },
  { name: 'done', args: '[--force]', summary: 'Complete the active task (--force bypasses the completion guard)',
    flags: ['force'] },
  { name: 'clean', args: '[<name>] [--base <ref>] [--yes]', summary: 'Roll a task back to before it started: dry-run by default, --yes backs up to refs/harness/trash then resets (local only)',
    flags: ['base'] },
  { name: 'handoff', args: '', summary: 'Update the user handoff from the latest commit (post-commit hook)', flags: [] },
  { name: 'boundary', args: 'check', summary: 'Compare declared JSON Schema producer/consumer boundaries', flags: [] },
  { name: 'scenario', args: 'check', summary: "Run each Done evidence scenario's evidence command and require exit 0 (R2 machine rows)", flags: [] },
  // `--codex-hook` wraps the same text in Codex's SessionStart envelope. Codex does not inject a
  // hook's plain stdout (measured 2026-09-12); only hookSpecificOutput.additionalContext reaches
  // the model. Claude reads plain stdout, so the default output is unchanged.
  { name: 'session-context', args: '[--codex-hook]', summary: 'Emit SessionStart active-task breadcrumb and current plan step, or no-task nudge (--codex-hook wraps it in Codex\'s additionalContext envelope)', flags: ['codex-hook'] },
  { name: 'retro', args: '[text]', summary: "Append a dated Learnings entry to the active task's artifact.md", flags: [] },
  { name: 'review', args: '[codex|claude|custom] [--model <id>] [--framing <suffix>] [--rubric unit|component|integration] [--prompt-file <path>] [--scope worktree|diff|task-docs] [--base <ref>] [--propose] [focus ...]',
    summary: "Run a read-only review engine and record the evidence in the active task's meta.reviews + artifact (only exit 0 counts); engine omitted → task reviewer profile → personal config reviewer → reviewers.json default → claude/opus (official default); --propose only reports the pick",
    flags: ['model', 'framing', 'rubric', 'prompt-file', 'scope', 'base', 'propose'] },
  { name: 'rules', args: 'promote [<n>] [--name <slug>] [--paths <a,b>]',
    summary: "Promote a Learnings entry from the active task's artifact.md into .claude/rules/<slug>.md (lists entries when <n> is omitted)",
    flags: ['name', 'paths'] },
  { name: 'observe', args: '[--days <1..14>]',
    summary: 'Scorecard + trip wires from .harness/observability logs (read-only; exit 1 when a trip wire fires)',
    flags: ['days'] },
  { name: 'release', args: '[patch|minor|major|x.y.z] [--dry-run] [--skip-cache]',
    summary: 'Bump 4 manifests + sync plugin cache/marketplace/installed_plugins.json',
    flags: ['dry-run', 'skip-cache'] },
  { name: 'help', args: '[command]', summary: 'Show this help, or one command’s usage', flags: [] },
];

const BY_NAME = new Map(COMMANDS.map(command => [command.name, command]));

export function findCommand(name) {
  return BY_NAME.get(name) ?? null;
}

const OPTIONS_HELP = `Options:
  --help, -h           Show usage for the CLI or a command — never runs the command
  --version, -v        Print the installed harness-team version
  --stack <name>       Force stack (${KNOWN_STACK_IDS.join('|')})
  --shape single       init: treat a detected workspace repo as a single app (reject the detected shape)
  --yes                Non-interactive
  --member <name>      Override member (default: git config user.name, else $USER)
  --target <dir>       Target directory (default: cwd)
  --json               Structured JSON envelope output for drive commands (task/retro/release/doctor/summary/observe/rules/stack/scope/pr-check/config/diagram/brief/wiki)`;

// `doctor` proves the hook CLI is reachable by matching `session-context` and
// `handoff` at the start of a line in this output, so the two-space indent is a
// contract, not cosmetics (tests/doctor.test.mjs).
function commandLine(command) {
  const invocation = command.args ? `${command.name} ${command.args}` : command.name;
  return `  ${invocation.padEnd(32)}${invocation.length > 32 ? '   ' : '  '}${command.summary}`;
}

export function renderHelp() {
  return `harness-team — Claude-led team harness for multi-agent projects

Usage:
  harness-team <command> [options]

Commands:
${COMMANDS.map(commandLine).join('\n')}

${OPTIONS_HELP}
`;
}

export function renderCommandHelp(command) {
  const accepted = [...command.flags, ...GLOBAL_FLAGS].sort();
  const invocation = command.args ? `${command.name} ${command.args}` : command.name;
  return `harness-team ${invocation}

  ${command.summary}

Flags:
${accepted.map(flag => `  --${flag}`).join('\n')}
  --help, -h
`;
}

export function parseArgs(argv) {
  const out = { cmd: argv[0], positional: [], flags: {}, helpRequested: false, error: null };
  let literal = false;
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    // `--` ends flag parsing so free text can start with a dash — `retro --
    // --help` records the words, it does not print usage.
    if (literal) { out.positional.push(token); continue; }
    if (token === '--') { literal = true; continue; }
    if (token === '--help' || token === '-h') { out.helpRequested = true; continue; }
    if (!token.startsWith('--')) {
      out.positional.push(token);
      continue;
    }
    const separator = token.indexOf('=');
    const name = separator === -1 ? token.slice(2) : token.slice(2, separator);
    const inline = separator === -1 ? undefined : token.slice(separator + 1);
    if (VALUE_FLAGS.has(name)) {
      // A value flag left dangling used to become `true`, which then reached
      // path resolution as a boolean and crashed with an unrelated TypeError.
      // The next token is never swallowed when it is itself a flag, so
      // `--target --help` records the error and still reaches the help check.
      const next = inline ?? argv[i + 1];
      if (next === undefined || (inline === undefined && next.startsWith('--'))) {
        out.error ??= `--${name} requires a value`;
        continue;
      }
      if (inline === undefined) i++;
      out.flags[name] = next;
    } else {
      out.flags[name] = inline ?? true;
    }
  }
  return out;
}

export function unknownFlags(command, flags) {
  const accepted = new Set([...command.flags, ...GLOBAL_FLAGS]);
  return Object.keys(flags).filter(flag => !accepted.has(flag));
}

// Returns what the invocation *is* without performing it. `kind: 'run'` is the
// only outcome that reaches the router.
export function resolveInvocation(argv) {
  const head = argv[0];
  if (argv.length === 0 || head === '--help' || head === '-h') return { kind: 'help', text: renderHelp() };
  if (head === '--version' || head === '-v') return { kind: 'version' };
  if (head === 'help') {
    const requested = findCommand(argv[1]);
    return requested && requested.name !== 'help'
      ? { kind: 'help', text: renderCommandHelp(requested) }
      : { kind: 'help', text: renderHelp() };
  }

  const command = findCommand(head);
  // An unknown command exits 1 whether or not `--help` follows. Nothing can run
  // either way, and one code for "no such command" beats a code that depends on
  // the rest of the argv.
  if (!command) {
    return { kind: 'error', code: 1, message: `Unknown command: ${head}`, text: renderHelp() };
  }

  const parsed = parseArgs(argv);
  // Help is answered wherever it appears in the argv — `release --help` is a
  // request for usage, not a release — and it outranks parse and flag errors,
  // because asking how to use a command has to work while the argv is wrong.
  // Only a `--help` consumed as a flag counts: after `--`, or as the value of
  // `--target`, it is data.
  if (parsed.helpRequested) return { kind: 'help', text: renderCommandHelp(command) };
  if (parsed.error) {
    return { kind: 'error', code: 2, message: `${command.name}: ${parsed.error}`, text: renderCommandHelp(command) };
  }

  const unknown = unknownFlags(command, parsed.flags);
  if (unknown.length > 0) {
    // Exit before dispatch: a mistyped flag on `release` or `delete` would
    // otherwise run the command with its defaults, which is destructive.
    return {
      kind: 'error',
      code: 2,
      message: `${command.name}: unknown flag ${unknown.map(flag => `--${flag}`).join(', ')}`,
      text: renderCommandHelp(command),
    };
  }

  for (const [flag, choices] of Object.entries(FLAG_CHOICES)) {
    const value = parsed.flags[flag];
    if (value === undefined || choices.includes(value)) continue;
    return {
      kind: 'error',
      code: 2,
      message: `${command.name}: unknown --${flag} "${value}" (expected one of ${choices.join('|')})`,
      text: renderCommandHelp(command),
    };
  }

  return { kind: 'run', cmd: command.name, positional: parsed.positional, flags: parsed.flags };
}
