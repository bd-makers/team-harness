import { mirrorCursorRules } from '../harness.mjs';
import { ensureUsername } from '../user-config.mjs';
import { installPostCommitHook, installPrePushHook } from '../git-hooks.mjs';

export async function runSync(ctx) {
  console.log(`harness-team sync → ${ctx.targetDir}`);
  await ensureUsername(ctx.targetDir, ctx.flags);
  const results = await mirrorCursorRules(ctx);
  // A hook manager (lefthook, husky) that already runs pr-check owns these files: inserting the harness
  // block there runs pr-check twice and its "skip when the CLI is missing" overrides the manager's policy.
  if (ctx.flags['no-hooks']) {
    console.log('  hooks: skipped (--no-hooks) — post-commit·pre-push untouched');
  } else {
    await installPostCommitHook(ctx.targetDir);
    await installPrePushHook(ctx.targetDir);
  }
  const mirrored = results.filter(r => r.action === 'mirror');
  const pruned = results.filter(r => r.action === 'prune');
  console.log(`✓ Mirrored ${mirrored.length} cursor rule(s)`);
  if (pruned.length) console.log(`✓ Pruned ${pruned.length} stale cursor rule(s) (source removed)`);
  console.log(`  (agent files are real files now — no symlinks to re-create; run \`init\` to refresh AGENTS/CLAUDE)`);
}
