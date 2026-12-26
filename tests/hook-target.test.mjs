import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findHookTarget, hookMarker } from '../src/hook-target.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLI = join(ROOT, 'bin/harness-team.mjs');

const GATES = '.harness/gates.json';

async function project(t) {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'harness-hook-target-')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, '.git'));
  await mkdir(join(dir, 'docs/deep'), { recursive: true });
  await gates(dir);
  return dir;
}
async function gates(dir) {
  await mkdir(join(dir, '.harness'), { recursive: true });
  await writeFile(join(dir, '.harness/gates.json'), JSON.stringify({
    commit: ['pwd -P > ran.txt', 'false'],
    format: { '*.md': ['touch formatted.txt; true'] },
  }));
}

test('findHookTarget: 하위 폴더에서 가장 가까운 표식 파일을 찾는다', async (t) => {
  const dir = await project(t);
  assert.equal(findHookTarget(dir, GATES), dir);
  assert.equal(findHookTarget(join(dir, 'docs/deep'), GATES), dir);
  await gates(join(dir, 'docs'));
  assert.equal(findHookTarget(join(dir, 'docs/deep'), GATES), join(dir, 'docs'), 'git 루트가 아닌 하위 프로젝트');
});

test('findHookTarget: 표식 없는 중첩 worktree는 바깥 checkout으로 올라가지 않는다', async (t) => {
  const dir = await project(t);
  const nested = join(dir, '.claude/worktrees/b');
  await mkdir(join(nested, 'src'), { recursive: true });
  await writeFile(join(nested, '.git'), 'gitdir: elsewhere');
  assert.equal(findHookTarget(join(nested, 'src'), GATES), join(nested, 'src'));
  await gates(nested);
  assert.equal(findHookTarget(join(nested, 'src'), GATES), nested);
});

test('findHookTarget: 하위 폴더의 다른 .harness는 루트의 gates.json을 가리지 않는다', async (t) => {
  const dir = await project(t);
  await mkdir(join(dir, 'docs/.harness'));
  await writeFile(join(dir, 'docs/.harness/active.json'), '{}');
  assert.equal(findHookTarget(join(dir, 'docs/deep'), GATES), dir);
});

test('findHookTarget: git 저장소 밖에서는 위 폴더의 표식을 쓰지 않는다', async (t) => {
  const dir = await project(t);
  await rm(join(dir, '.git'), { recursive: true });
  assert.equal(findHookTarget(join(dir, 'docs'), GATES), join(dir, 'docs'));
  assert.equal(findHookTarget(dir, GATES), dir);
});

test('hookMarker: 훅이 부르는 명령만 대상이다', () => {
  const marker = (...args) => hookMarker(...args);
  assert.equal(marker('gate', 'commit'), GATES);
  assert.equal(marker('gate', 'format'), GATES);
  assert.equal(marker('boundary', 'checkpoint'), '.harness/active.json');
  assert.equal(marker('session-context', undefined), '.harness/active.json');
  for (const args of [['gate', 'suggest'], ['gate', undefined], ['boundary', 'check'], ['task', 'commit']]) assert.equal(marker(...args), null);
});

test('session-context: 하위 폴더에서도 루트의 활성 task를 알린다', async (t) => {
  const dir = await project(t);
  const run = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, USER: 'tester' } });
  assert.equal(run(['task', 'demo-task'], dir).status, 0);
  const deep = run(['session-context'], join(dir, 'docs/deep'));
  assert.match(deep.stdout, /demo-task/);
  assert.equal(deep.stdout, run(['session-context'], dir).stdout);
});

test('gate format: 하위 폴더 기준 상대 파일을 프로젝트 루트에서 포맷한다', async (t) => {
  const dir = await project(t);
  await writeFile(join(dir, 'docs/a.md'), '');
  const r = spawnSync(process.execPath, [CLI, 'gate', 'format', 'a.md'], { cwd: join(dir, 'docs'), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  await readFile(join(dir, 'formatted.txt'));
});

test('--target을 주면 탐색하지 않는다', async (t) => {
  const dir = await project(t);
  const r = spawnSync(process.execPath, [CLI, 'gate', 'commit', '--target', '.'], { cwd: join(dir, 'docs'), encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /커밋 게이트 미설정/);
});

test('템플릿 훅은 하위 폴더에서도 차단하고 커밋 게이트를 현재 트리에서 돌린다', async (t) => {
  const dir = await project(t);
  await cp(join(ROOT, 'templates/.claude/hooks'), join(dir, '.claude/hooks'), { recursive: true });
  await mkdir(join(dir, 'bin'));
  await symlink(CLI, join(dir, 'bin/harness-team'));
  const settings = JSON.parse(await readFile(join(ROOT, 'templates/.claude/settings.json'), 'utf8'));
  const command = script => Object.values(settings.hooks).flat().flatMap(g => g.hooks).map(h => h.command).find(c => c.includes(script));
  const run = (script, cwd, tool_input) => spawnSync('/bin/sh', ['-c', command(script)], {
    cwd, encoding: 'utf8', input: JSON.stringify({ tool_name: 'Bash', tool_input }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, HARNESS_TEAM_BIN: join(dir, 'bin/harness-team') },
  });
  const deep = join(dir, 'docs/deep');
  await writeFile(join(dir, 'docs/a.md'), '');
  assert.equal(run('auto-format.sh', deep, { file_path: join(dir, 'docs/a.md') }).status, 0);
  await readFile(join(dir, 'formatted.txt'));
  assert.equal(run('block-dangerous-bash.sh', deep, { command: 'rm -rf /' }).status, 2);
  assert.equal(run('block-dangerous-git.sh', deep, { command: 'git push --force' }).status, 2);
  assert.equal(run('protect-files.sh', deep, { file_path: join(dir, '.env') }).status, 2);
  assert.equal(run('pre-commit-check.sh', deep, { command: 'git commit -m x' }).status, 2);
  assert.equal((await readFile(join(dir, 'ran.txt'), 'utf8')).trim(), dir);

  const worktree = join(dir, '.claude/worktrees/b');
  await mkdir(join(worktree, 'src'), { recursive: true });
  await writeFile(join(worktree, '.git'), 'gitdir: elsewhere');
  await gates(worktree);
  assert.equal(run('pre-commit-check.sh', join(worktree, 'src'), { command: 'git commit -m x' }).status, 2);
  assert.equal((await readFile(join(worktree, 'ran.txt'), 'utf8')).trim(), worktree, 'CLAUDE_PROJECT_DIR가 아니라 worktree');
});

test('boundary checkpoint: 하위 폴더에서도 루트의 활성 task를 검사한다', async (t) => {
  const dir = await project(t);
  const env = { ...process.env, USER: 'tester' };
  assert.equal(spawnSync(process.execPath, [CLI, 'task', 'demo-task'], { cwd: dir, env }).status, 0);
  const { user } = JSON.parse(await readFile(join(dir, '.harness/active.json'), 'utf8'));
  const base = join(dir, 'docs', user, 'demo-task/demo-task');
  await writeFile(`${base}-spec.md`, '## Boundary contracts\n```json\n{ not json\n```\n');
  await writeFile(`${base}-plan.md`, '## 단계\n- [ ] one\n');
  const input = JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: `${base}-plan.md`, old_string: '- [ ] one', new_string: '- [x] one' } });
  const run = cwd => spawnSync(process.execPath, [CLI, 'boundary', 'checkpoint'], { cwd, env, input, encoding: 'utf8' });
  assert.equal(run(dir).status, 2, '루트에서 잘못된 선언을 막는다');
  assert.equal(run(join(dir, 'docs/deep')).status, 2);
});
