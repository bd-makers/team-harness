import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mergeClaudeSettings, settingsHasBoundaryCheckpoint, upgradeHookPaths } from '../src/harness.mjs';

const protect = { type: 'command', command: './.claude/hooks/protect-files.sh', timeout: 10 };
const boundary = { type: 'command', command: './.claude/hooks/boundary-checkpoint.sh', timeout: 10 };

test('mergeClaudeSettings upgrades the known default Edit|Write group without duplicating protect-files', () => {
  const existing = { hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [protect] }] } };
  const incoming = { hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [protect, boundary] }] } };
  const result = mergeClaudeSettings(existing, incoming);
  assert.deepEqual(result.hooks.PreToolUse, [{ matcher: 'Edit|Write', hooks: [protect, boundary] }]);
});

test('mergeClaudeSettings preserves a customized Edit|Write group while adding the template group', () => {
  const custom = { type: 'command', command: './custom-hook.sh', timeout: 10 };
  const existing = { hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [protect, custom] }] } };
  const incoming = { hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [protect, boundary] }] } };
  const result = mergeClaudeSettings(existing, incoming);
  assert.deepEqual(result.hooks.PreToolUse, [
    { matcher: 'Edit|Write', hooks: [protect, custom] },
    { matcher: 'Edit|Write', hooks: [protect, boundary] },
  ]);
});

test('mergeClaudeSettings preserves protect-files hooks with customized settings', () => {
  for (const customizedProtect of [
    { ...protect, timeout: 30 },
    { ...protect, continueOnError: true },
  ]) {
    const existingGroup = { matcher: 'Edit|Write', hooks: [customizedProtect] };
    const existing = { hooks: { PreToolUse: [existingGroup] } };
    const incoming = { hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [protect, boundary] }] } };
    const result = mergeClaudeSettings(existing, incoming);
    assert.deepEqual(result.hooks.PreToolUse, [
      existingGroup,
      { matcher: 'Edit|Write', hooks: [protect, boundary] },
    ]);
  }
});

test('settingsHasBoundaryCheckpoint requires both Edit and Write in the matcher', () => {
  const cmd = { type: 'command', command: './.claude/hooks/boundary-checkpoint.sh' };
  assert.equal(settingsHasBoundaryCheckpoint({ hooks: { PreToolUse: [{ matcher: 'Edit', hooks: [cmd] }] } }), false, 'Edit만 배선된 설치는 Write 완료를 놓친다');
  assert.equal(settingsHasBoundaryCheckpoint({ hooks: { PreToolUse: [{ matcher: 'Write|Edit', hooks: [cmd] }] } }), true);
  assert.equal(settingsHasBoundaryCheckpoint({ hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [cmd] }] } }), true);
});

test('settingsHasBoundaryCheckpoint ignores malformed custom hook groups', () => {
  const settings = { hooks: { PreToolUse: [{ matcher: 'Edit', hooks: {} }] } };
  assert.equal(settingsHasBoundaryCheckpoint(settings), false);
});

const template = JSON.parse(await readFile(new URL('../templates/.claude/settings.json', import.meta.url), 'utf8'));
const mapCommands = (settings, fn) => {
  const copy = structuredClone(settings);
  for (const hook of Object.values(copy.hooks).flat().flatMap(g => g.hooks)) hook.command = fn(hook.command);
  return copy;
};
const toRelative = command => command.replace(/^"\$\{CLAUDE_PROJECT_DIR\}\/(.+\.sh)"$/, './$1');

test('init 재실행은 상대 경로 설치본을 중복 없이 템플릿과 같게 만든다', () => {
  const old = mapCommands(template, toRelative);
  assert.notDeepEqual(old, template, 'fixture가 옛 경로를 담는다');
  assert.deepEqual(mergeClaudeSettings(old, template), template);
});

test('init 재실행은 새 경로와 상대 경로가 섞인 설치본도 중복시키지 않는다', () => {
  const mixed = mapCommands(template, c => (c.includes('boundary-checkpoint') ? toRelative(c) : c));
  assert.notDeepEqual(mixed, template);
  assert.deepEqual(mergeClaudeSettings(mixed, template), template);
});

test('settingsHasBoundaryCheckpoint는 CLAUDE_PROJECT_DIR 경로도 배선으로 본다', () => {
  assert.equal(settingsHasBoundaryCheckpoint(template), true);
  const other = mapCommands(template, c => c.replace('boundary-checkpoint.sh', 'not-boundary-checkpoint.sh'));
  assert.equal(settingsHasBoundaryCheckpoint(other), false);
});

test('템플릿의 모든 셸 훅은 CLAUDE_PROJECT_DIR 기준으로 배선한다', () => {
  const shell = Object.values(template.hooks).flat().flatMap(g => g.hooks).map(h => h.command).filter(c => c.includes('.sh'));
  assert.equal(shell.length, 6);
  for (const command of shell) assert.match(command, /^"\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/[\w-]+\.sh"$/);
});

test('args가 있는 훅은 셸 없이 실행되므로 경로를 바꾸지 않는다', () => {
  const group = { matcher: 'Bash', hooks: [{ type: 'command', command: './.claude/hooks/block-dangerous-bash.sh', args: [] }] };
  assert.deepEqual(upgradeHookPaths({ hooks: { PreToolUse: [group] } }, template).hooks.PreToolUse, [group]);
});
