// Claude Code runs hooks in the session's current directory, which `cd` moves into subfolders.
// CLAUDE_PROJECT_DIR is no substitute here: it stays at the launch directory when a session
// enters a worktree mid-way, so the gate would check the wrong tree.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// The file each hook-invoked command reads. Looking for the file rather than `.harness` keeps a
// stray subfolder `.harness` (e.g. from `task` run there) from hiding the root's gates.
const GATES = '.harness/gates.json';
const ACTIVE = '.harness/active.json';

export function hookMarker(cmd, verb) {
  if (cmd === 'gate' && (verb === 'commit' || verb === 'format')) return GATES;
  if (cmd === 'boundary' && verb === 'checkpoint') return ACTIVE;
  if (cmd === 'session-context') return ACTIVE;
  return null;
}

// Nearest ancestor holding the marker, not the git root: a project may live in a subfolder of its
// repo. The search never leaves the git tree, so a nested worktree does not fall back to the
// checkout that contains it, and outside a repo (`/tmp`) nobody else's gates.json is executed.
export function findHookTarget(cwd, marker) {
  let found = null;
  for (let dir = cwd; ; dir = dirname(dir)) {
    if (!found && existsSync(join(dir, marker))) found = dir;
    if (existsSync(join(dir, '.git'))) return found ?? cwd;
    if (dirname(dir) === dir) return cwd;
  }
}
