// Guards the /harness-ship contract. The command exists to close the gap between
// the task documents and the moment a reviewer reads them (the PR), so the two
// things that make it safe are exactly the two a future edit could silently drop:
// it must never open the PR itself, and it must never hard-depend on a diagram
// tool that is installed per machine. Neither is expressible in the CLI, so it is
// asserted on the shipped contracts instead — the same way agent-files.test.mjs
// pins the AGENTS.md wording that D4 depends on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFile(join(ROOT, path), 'utf8');

test('ship: the command stops before creating the PR/MR', async () => {
  const command = await read('commands/harness-ship.md');
  assert.match(command, /PR\/MR을 만들지 않는다/, '커맨드가 PR을 만들지 않는다는 제약을 명시해야');
  assert.match(command, /준비 완료 보고에서 멈춘다/, '멈추는 지점이 명시돼야');
});

// done owns task completion and this repo releases by pushing a bump to main
// directly — a ship that ran done would fold a PR step into that flow.
test('ship: the command neither replaces nor runs harness-team done', async () => {
  const command = await read('commands/harness-ship.md');
  assert.match(command, /`harness-team done`을 대체하지 않는다/);
  assert.match(command, /이 명령 안에서 done을 실행하지 않는다/);
});

// The diagram tool is an external plugin installed per machine (it is not
// Claude Code-only — the upstream repo ships .codex-plugin/plugin.json too), so a
// hard dependency breaks ship on whichever machine has not installed it.
test('ship: the diagram step is opt-in and degrades instead of failing', async () => {
  const command = await read('commands/harness-ship.md');
  assert.match(command, /다이어그램은 옵트인이고 하드 의존이 아니다/);
  assert.match(command, /\*\*Probe\*\*/);
  assert.match(command, /\*\*Degrade\*\*/);
  assert.match(command, /\*\*Record\*\*/);
  assert.match(command, /ship을 실패로 만들지 않는다/, 'degrade 경로는 실패가 아니어야');
  assert.match(command, /미실행/, "건너뛴 사실을 artifact에 남기는 계약");
});

// AGENTS.md is read by Codex, Cursor and OpenCode too, so a Claude-only plugin
// skill named there would be an instruction those agents cannot follow.
test('ship: AGENTS.md carries the step tool-neutrally, in both halves of the pair', async () => {
  for (const path of ['AGENTS.md', 'templates/AGENTS.md.hbs']) {
    const body = await read(path);
    assert.match(body, /- \*\*PR\/MR 직전\(ship\)\*\*:/, `${path}: ship 단계 한 줄`);
    assert.doesNotMatch(body, /diagram-design/, `${path}: 특정 도구 이름 금지 (도구 중립 SSOT)`);
    assert.doesNotMatch(body, /\/harness-ship/, `${path}: Claude 전용 슬래시 호출 금지`);
  }
});

// The command is agent judgement, not a CLI wrapper. manifest-sync fails a
// documented `harness-team <sub>` with no router case, but only for commands/ —
// this covers the skill wrapper too, where the same invention would go unnoticed.
test('ship: no command or skill invents a harness-team ship subcommand', async () => {
  const dirs = [['commands', (f) => f.endsWith('.md')], ['skills', null]];
  const bodies = [];
  for (const [dir, filter] of dirs) {
    const entries = await readdir(join(ROOT, dir), { withFileTypes: true });
    for (const entry of entries) {
      if (filter && entry.isFile() && filter(entry.name)) bodies.push(await read(`${dir}/${entry.name}`));
      else if (!filter && entry.isDirectory()) bodies.push(await read(`${dir}/${entry.name}/SKILL.md`));
    }
  }
  assert.ok(bodies.length > 0, '스캔 대상이 비어 있으면 안 됨');
  for (const body of bodies) assert.doesNotMatch(body, /harness-team\s+ship\b/);
});

// ship 은 pr-check 의 세 호출처 중 하나다(D11). 실패면 준비 완료를 선언하지 않고, 다이어그램 안내는 막지 않는다.
test('ship: 준비 보고 전에 pr-check 를 돌리고, 실패면 준비 완료를 선언하지 않는다 (command·skill 둘 다)', async () => {
  const command = await read('commands/harness-ship.md');
  assert.match(command, /harness-team pr-check --base "\$BASE"/);
  assert.match(command, /exit 1[^\n]*"준비 완료"를 선언하지 않는다/);
  assert.match(command, /다이어그램·코드 리뷰는 권장/);
  const skill = await read('skills/harness-ship/SKILL.md');
  assert.match(skill, /harness-team pr-check/);
  assert.match(skill, /do not declare the PR ready/);
});

// ship-review-nudge: 코드 리뷰는 중요도와 무관하게 권장이고 막지 않는다 — 다만 기록이 없으면 조용히 넘어가지 않는다.
// pr-check note(결정론)와 ship 절차(에이전트)가 같은 기준을 말해야 한다 (command·skill 둘 다).
test('ship: 코드 리뷰 기록이 없으면 리뷰를 먼저 권하고, 건너뛰면 막지 않되 미실행을 보고한다 (command·skill 둘 다)', async () => {
  const command = await read('commands/harness-ship.md');
  assert.match(command, /코드 리뷰는 권장이고, 없으면 반드시 알린다/);
  assert.match(command, /변경의 중요도와 무관하게 이 task의 코드 리뷰 기록이 있는지 본다/);
  assert.match(command, /`-shipcheck`·`-contrarian`·`-simplifier`\)과 코드를 보지 않는 scope\(`diff`·`worktree`·옛 `branch`·없음이 아닌 `task-docs` 등\) 기록은 코드 리뷰로 세지 않는다/);
  assert.match(command, /`\/harness-review`를 먼저\s+돌릴까요\(권장\), 건너뛰고 ship을 계속할까요\?/);
  assert.match(command, /코드 리뷰: 미실행 \(사용자 선택\)/);
  assert.match(command, /조용히 넘어가지 않는다/);
  assert.match(command, /`· 권장: 코드 리뷰 기록 없음`/, '8번 pr-check note 와 같은 기준');
  const skill = await read('skills/harness-ship/SKILL.md');
  assert.match(skill, /Code review is recommended for every change/);
  assert.match(skill, /never skip silently/);
  assert.match(skill, /code review status/);
});
