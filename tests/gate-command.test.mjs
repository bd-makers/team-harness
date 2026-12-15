import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, mkdir, rm, access, realpath, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGate } from '../src/commands/gate.mjs';

// gates는 팀이 커밋하는 .harness/gates.json 에 산다(config.json은 사용자별 gitignore).
async function fixture(gates) {
  const dir = await mkdtemp(join(tmpdir(), 'harness-gate-'));
  await mkdir(join(dir, '.harness'));
  if (gates !== undefined) {
    await writeFile(join(dir, '.harness/gates.json'), typeof gates === 'string' ? gates : JSON.stringify(gates));
  }
  return dir;
}

async function capture(fn) {
  const logs = [], errs = [];
  const origLog = console.log, origErr = console.error;
  const prevExit = process.exitCode;
  process.exitCode = undefined;
  console.log = (...a) => logs.push(a.join(' '));
  console.error = (...a) => errs.push(a.join(' '));
  try { await fn(); }
  finally { console.log = origLog; console.error = origErr; }
  const exitCode = process.exitCode;
  process.exitCode = prevExit;
  return { logs, errs: errs.join('\n'), exitCode };
}

const gate = (dir, args, flags = {}) => runGate({ targetDir: dir, flags, taskArgs: args });
const exists = p => access(p).then(() => true, () => false);

test('gate commit: 모든 명령이 통과하면 exit 0과 통과 문구', async () => {
  const dir = await fixture({ commit: ['node -e ""'] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(r.errs, /커밋 전 검증 실행 중/);
    assert.match(r.errs, /검증 통과/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// exit 0 훅의 stderr는 사용자에게 보이지 않는다 — 통과와 그 보장 범위는 stdout systemMessage 한 줄로 낸다.
test('gate commit: 통과하면 stdout systemMessage로 실행한 선언과 보장 범위를 알린다', async () => {
  const cmds = ['node -e ""', 'node -e "1"', 'node -e "2"', 'node -e "3"'];
  const dir = await fixture({ commit: cmds });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.equal(r.logs.length, 1, 'stdout은 JSON 한 줄뿐');
    const { systemMessage } = JSON.parse(r.logs[0]);
    assert.match(systemMessage, /선언 4개 실행\(node -e "", node -e "1", node -e "2" 외 1개\)/);
    assert.match(systemMessage, /이 머신 환경 기준, 선언 밖 검사는 없음/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: 차단되면 stdout에 통과 systemMessage를 내지 않는다', async () => {
  const dir = await fixture({ commit: ['node -e "process.exit(3)"'] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.deepEqual(r.logs, []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: 첫 실패에서 차단하고 다음 명령은 실행하지 않는다', async () => {
  const dir = await fixture({ commit: ['node -e "process.exit(3)"', 'node -e "require(\'fs\').writeFileSync(\'ran\', \'\')"'] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /커밋 게이트 실패: node -e "process.exit\(3\)" \(exit 3\)/);
    assert.equal(await exists(join(dir, 'ran')), false, '두 번째 명령이 돌면 안 된다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: 실패했는데 lockfile만 있고 설치 흔적이 없으면 환경 원인 단서와 bootstrap을 붙인다', async () => {
  const dir = await fixture({ commit: ['node -e "process.exit(3)"'] });
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'x', dependencies: { a: '1' } }));
    await writeFile(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /환경 원인일 수 있습니다 — pnpm-lock.yaml은 있는데 설치 흔적\(node_modules\)이 없습니다/);
    assert.match(r.errs, /`pnpm install --frozen-lockfile`/);

    await mkdir(join(dir, 'node_modules'));
    const present = await capture(() => gate(dir, ['commit']));
    assert.equal(present.exitCode, 2);
    assert.doesNotMatch(present.errs, /환경 원인/, '설치 흔적이 있으면 단서를 내지 않는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: 명령을 찾을 수 없으면(127) 설정 오류로 차단한다', async () => {
  const dir = await fixture({ commit: ['definitely-not-a-cmd-xyz'] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /설정 오류: 명령을 찾을 수 없습니다 — definitely-not-a-cmd-xyz/);
    assert.match(r.errs, /gate suggest/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: gates.json이 없으면 통과시키고 화면에 보이는 systemMessage로 미설정을 알린다', async () => {
  const dir = await fixture();
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    // 훅이 exit 0일 때 stderr는 사용자에게 보이지 않는다 — stdout JSON systemMessage가 보이는 채널이다.
    const msg = JSON.parse(r.logs.join('\n'));
    assert.match(msg.systemMessage, /커밋 게이트 미설정/);
    assert.match(msg.systemMessage, /gate suggest/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit: gates.json 형태가 틀리거나 깨지면 미설정이 아니라 설정 오류로 차단한다', async () => {
  for (const gates of [{ commit: 'npm test' }, { commit: [''] }, { commit: [1] }, {}, { format: {} }, '["npm test"]', 'null', '{oops']) {
    const dir = await fixture(gates);
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, 2, JSON.stringify(gates));
      assert.match(r.errs, /설정 오류/);
      assert.doesNotMatch(r.errs, /\n\s+at /, '스택 트레이스를 노출하지 않는다');
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

// 로그 명령: 받은 인수 하나를 한 줄로 append — 인수가 쪼개지면 줄이 늘어난다.
const LOGGER = 'node -e "require(\'fs\').appendFileSync(\'fmt.log\', JSON.stringify(process.argv.slice(1)) + \'\\n\')"';

test('gate format: glob이 맞는 파일에만 명령 끝에 경로를 인수 하나로 붙인다 (공백·따옴표 경로 포함)', async () => {
  const dir = await fixture({ commit: [], format: { '*.txt': [LOGGER] } });
  try {
    const spaced = join(dir, 'my "odd" file.txt');
    await writeFile(spaced, 'x');
    await writeFile(join(dir, 'a.md'), 'x');
    const r = await capture(async () => { await gate(dir, ['format', spaced]); await gate(dir, ['format', join(dir, 'a.md')]); });
    assert.equal(r.exitCode, undefined);
    const lines = (await readFile(join(dir, 'fmt.log'), 'utf8')).trim().split('\n');
    assert.deepEqual(lines.map(l => JSON.parse(l)), [[spaced]]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate format: 슬래시가 있는 glob은 프로젝트 상대 경로로 맞춘다', async () => {
  const dir = await fixture({ commit: [], format: { 'src/**/*.txt': [LOGGER] } });
  try {
    await mkdir(join(dir, 'src/a'), { recursive: true });
    await writeFile(join(dir, 'src/a/x.txt'), 'x');
    await writeFile(join(dir, 'top.txt'), 'x');
    await capture(async () => { await gate(dir, ['format', join(dir, 'src/a/x.txt')]); await gate(dir, ['format', join(dir, 'top.txt')]); });
    const lines = (await readFile(join(dir, 'fmt.log'), 'utf8')).trim().split('\n');
    assert.deepEqual(lines.map(l => JSON.parse(l)), [[join(dir, 'src/a/x.txt')]]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate format: 프로젝트 밖 파일·없는 파일·깨진 gates.json은 조용히 끝난다', async () => {
  const dir = await fixture({ commit: [], format: { '*.txt': [LOGGER] } });
  const outside = await mkdtemp(join(tmpdir(), 'harness-gate-out-'));
  try {
    await writeFile(join(outside, 'b.txt'), 'x');
    const r = await capture(async () => {
      await gate(dir, ['format', join(outside, 'b.txt')]);
      await gate(dir, ['format', join(dir, 'missing.txt')]);
    });
    assert.equal(r.exitCode, undefined);
    assert.equal(await exists(join(dir, 'fmt.log')), false);

    await writeFile(join(dir, '.harness/gates.json'), '{oops');
    await writeFile(join(dir, 'c.txt'), 'x');
    const broken = await capture(() => gate(dir, ['format', join(dir, 'c.txt')]));
    assert.equal(broken.exitCode, undefined);
    assert.equal(broken.errs, '');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test('gate: 알 수 없는 동사·인수 개수는 usage와 exit 2', async () => {
  const dir = await fixture();
  try {
    for (const args of [[], ['nope'], ['commit', 'x'], ['format']]) {
      const r = await capture(() => gate(dir, args));
      assert.equal(r.exitCode, 2, JSON.stringify(args));
      assert.match(r.errs, /usage: harness-team gate/);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate suggest --yes: 현재 감지 전체(confirm 항목 포함)를 gates.json에 기록한다', async () => {
  const dir = await fixture();
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'x', scripts: { lint: 'eslint .', test: 'node --test' } }));
    const r = await capture(() => gate(dir, ['suggest'], { yes: true }));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(r.logs.join('\n'), /commit: npm run lint/);
    const gates = JSON.parse(await readFile(join(dir, '.harness/gates.json'), 'utf8'));
    assert.deepEqual(gates.commit, ['npm run lint', 'npm run test']);
    assert.deepEqual(gates.format, {});
    assert.equal(gates.fingerprint.preset, 'node');
    assert.equal(await exists(join(dir, '.harness/config.json')), false, '개인 config는 건드리지 않는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate suggest --yes: 기존 gates.json이 있으면 현재값을 알리고 덮어쓴다', async () => {
  const dir = await fixture({ commit: ['custom'], format: { '*.md': ['x'] } });
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'x', scripts: { test: 'node --test' } }));
    const r = await capture(() => gate(dir, ['suggest'], { yes: true }));
    assert.match(r.logs.join('\n'), /현재 commit: \["custom"\]/);
    const gates = JSON.parse(await readFile(join(dir, '.harness/gates.json'), 'utf8'));
    assert.deepEqual(gates.commit, ['npm run test']);
    assert.deepEqual(gates.format, {});
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate suggest: gates.json이 깨졌으면 exit 1이고 파일을 건드리지 않는다', async () => {
  const dir = await fixture('{oops');
  try {
    const r = await capture(() => gate(dir, ['suggest'], { yes: true }));
    assert.equal(r.exitCode, 1);
    assert.match(r.errs, /malformed/);
    assert.equal(await readFile(join(dir, '.harness/gates.json'), 'utf8'), '{oops');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// --- commit 객체 형식(workspace별 목록) — preset-repo-shape ---
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';

const git = (dir, ...args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, stdio: 'pipe' });
const mark = name => `node -e "require('fs').appendFileSync('ran.log', '${name}\\n')"`;

// files are committed as HEAD (unless commitFirst is false), then `after` is applied to the work tree.
async function gitFixture(gates, after = {}, { commitFirst = true } = {}) {
  const dir = await fixture(gates);
  const base = { 'apps/web/src/a.ts': 'a', 'packages/ui/src/b.ts': 'b', 'README.md': '#' };
  for (const [name, body] of Object.entries(base)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  await writeFile(join(dir, '.gitignore'), 'ran.log\n');
  git(dir, 'init', '-q');
  if (commitFirst) { git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'base'); }
  for (const [name, body] of Object.entries(after)) {
    await mkdir(dirname(join(dir, name)), { recursive: true });
    await writeFile(join(dir, name), body);
  }
  return dir;
}

const ran = async dir => (await readFile(join(dir, 'ran.log'), 'utf8').catch(() => '')).split('\n').filter(Boolean);
const WS_GATES = { commit: { 'apps/web': [mark('web')], 'packages/*': [mark('pkg')], '.': [mark('root')] } };

test('gate commit 객체: 바뀐 파일이 속한 키의 목록만 실행한다 (작업 트리 수정·untracked 포함)', async () => {
  const dir = await gitFixture(WS_GATES, { 'apps/web/src/a.ts': 'changed', 'packages/ui/src/new.ts': 'untracked' });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), ['web', 'pkg'], '"."는 다른 키에 다 걸렸으므로 돌지 않는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit 객체: 어느 키에도 안 걸린 변경이 있을 때만 "."을 실행한다', async () => {
  const dir = await gitFixture(WS_GATES, { 'README.md': 'root change' });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), ['root']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit 객체: 실행할 키가 없으면 아무것도 돌리지 않고 통과한다', async () => {
  const dir = await gitFixture({ commit: { 'apps/web': [mark('web')] } }, { 'README.md': 'x' });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), []);
    assert.match(r.errs, /바뀐 workspace 없음/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit 객체: HEAD가 없으면(첫 커밋) 모든 키를 실행한다', async () => {
  const dir = await gitFixture(WS_GATES, {}, { commitFirst: false });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), ['web', 'pkg', 'root']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit 객체: 같은 명령은 키가 여럿 걸려도 한 번만, 실패하면 차단한다', async () => {
  const dir = await gitFixture({ commit: { 'apps/web': [mark('same'), 'node -e "process.exit(4)"'], 'packages/*': [mark('same')] } },
    { 'apps/web/src/a.ts': 'x', 'packages/ui/src/b.ts': 'y' });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /커밋 게이트 실패: node -e "process.exit\(4\)" \(exit 4\)/);
    assert.deepEqual(await ran(dir), ['same']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('gate commit 객체: 값이 비어 있지 않은 문자열 배열이 아니면 설정 오류로 차단한다', async () => {
  for (const commit of [{ 'apps/web': 'npm test' }, { 'apps/web': [''] }, { '': ['npm test'] }, { 'apps/web': [1] }]) {
    const dir = await fixture({ commit });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, 2, JSON.stringify(commit));
      assert.match(r.errs, /설정 오류/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('gate suggest --yes: workspace 저장소는 확정 모양으로 workspace별 객체를 기록한다', async () => {
  const dir = await fixture();
  try {
    for (const [name, body] of Object.entries({
      'package.json': { name: 'root', workspaces: ['apps/*'] },
      'apps/a/package.json': { name: 'a', scripts: { start: 'node .', test: 'node --test' }, dependencies: { next: '15' } },
      'apps/b/package.json': { name: 'b', scripts: { dev: 'vite', lint: 'eslint .' }, dependencies: { 'react-dom': '19' } },
    })) {
      await mkdir(dirname(join(dir, name)), { recursive: true });
      await writeFile(join(dir, name), JSON.stringify(body));
    }
    const r = await capture(() => gate(dir, ['suggest'], { yes: true }));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(r.logs.join('\n'), /저장소 모양: monorepo/);
    const gates = JSON.parse(await readFile(join(dir, '.harness/gates.json'), 'utf8'));
    assert.deepEqual(gates.commit, { 'apps/a': ['cd apps/a && npm run test'], 'apps/b': ['cd apps/b && npm run lint'] });
    assert.equal(gates.fingerprint.shape, 'monorepo');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('codex P2: workspace 사이로 파일을 옮기면(rename) 원본 workspace도 검사한다', async () => {
  const dir = await gitFixture(WS_GATES);
  try {
    git(dir, 'mv', 'packages/ui/src/b.ts', 'apps/web/src/b.ts');
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), ['web', 'pkg']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// --- commandOptions: 변경 glob(changed)·기록된 기준선(baseline) — gate-commit-baseline ---
// 가짜 진단 명령: out.txt를 stdout으로 내고 code.txt의 exit로 끝난다(bodoc4 yarn+tsc 출력 흉내).
const FAKE = 'node fake.cjs';
const FAKE_SRC = "const fs=require('fs');process.stdout.write(fs.readFileSync('out.txt','utf8'));process.exit(Number(fs.readFileSync('code.txt','utf8')))";
// node 프리셋과 같은 모양의 데이터 — 코드는 이 정규식의 뜻을 모른다(D11).
const BASELINE = {
  file: '.harness/baselines/tsc.txt',
  match: ['^.+\\(\\d+,\\d+\\): error TS\\d+: ', '^error TS\\d+: '],
  normalize: [['\\(\\d+,\\d+\\)', '']],
};
const BANNER = ['yarn run v1.22.22', '$ /Users/someone/app/node_modules/.bin/tsc --noEmit'];
const FOOTER = ['error Command failed with exit code 2.', 'info Visit https://yarnpkg.com/en/docs/cli/run for documentation about this command.'];
const A1 = "src/a.ts(10,5): error TS2322: Type 'x' is not assignable.";
const A2 = "src/a.ts(20,5): error TS2322: Type 'x' is not assignable.";
const B1 = "src/b.ts(3,1): error TS7006: Parameter 'p' implicitly has an 'any' type.";
const KEYS = ["src/a.ts: error TS2322: Type 'x' is not assignable.", "src/a.ts: error TS2322: Type 'x' is not assignable.", "src/b.ts: error TS7006: Parameter 'p' implicitly has an 'any' type."];

async function fakeFixture({ lines, code = 2, baseline = KEYS, options = { [FAKE]: { baseline: BASELINE } }, commit = [FAKE] } = {}) {
  const dir = await fixture({ commit, commandOptions: options });
  await writeFile(join(dir, 'fake.cjs'), FAKE_SRC);
  await setOutput(dir, lines ?? [...BANNER, A1, '  continuation of a.ts', A2, B1, ...FOOTER, 'Done in 7.91s.'], code);
  if (baseline) {
    await mkdir(join(dir, '.harness/baselines'), { recursive: true });
    await writeFile(join(dir, BASELINE.file), baseline.map(l => `${l}\n`).join(''));
  }
  return dir;
}
const setOutput = async (dir, lines, code) => {
  await writeFile(join(dir, 'out.txt'), lines.map(l => `${l}\n`).join(''));
  await writeFile(join(dir, 'code.txt'), String(code));
};
const systemMessage = r => JSON.parse(r.logs[0]).systemMessage;

test('commandOptions S1: changed glob에 맞는 변경이 없으면 건너뛰고, 맞거나 HEAD가 없으면 실행한다', async () => {
  const cmd = mark('tsc');
  const gates = { commit: [cmd], commandOptions: { [cmd]: { changed: ['*.ts'] } } };
  const cases = [
    [{ 'README.md': 'docs only' }, {}, []],
    [{ 'apps/web/src/a.ts': 'changed' }, {}, ['tsc']],
    [{ 'packages/ui/src/new.ts': 'untracked' }, {}, ['tsc']],
    [{}, { commitFirst: false }, ['tsc']],
  ];
  for (const [after, opts, expected] of cases) {
    const dir = await gitFixture(gates, after, opts);
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, undefined, r.errs);
      assert.deepEqual(await ran(dir), expected, JSON.stringify(after));
      if (!expected.length) {
        assert.match(r.errs, /건너뜀 — changed glob에 맞는 변경 없음/);
        assert.match(systemMessage(r), /선언 0개 실행 · 건너뜀 1개\(변경 없음\)/);
      } else {
        assert.doesNotMatch(systemMessage(r), /건너뜀/);
      }
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  // 슬래시가 있는 glob은 gate format과 같이 저장소 상대 경로에 맞춘다.
  const slashed = { commit: [cmd], commandOptions: { [cmd]: { changed: ['packages/**/*.ts'] } } };
  for (const [after, expected] of [[{ 'apps/web/src/a.ts': 'x' }, []], [{ 'packages/ui/src/b.ts': 'y' }, ['tsc']]]) {
    const dir = await gitFixture(slashed, after);
    try {
      await capture(() => gate(dir, ['commit']));
      assert.deepEqual(await ran(dir), expected, JSON.stringify(after));
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('commandOptions: 객체(workspace) 모양에서는 selectByChange가 고른 뒤 changed를 적용한다', async () => {
  const gates = {
    commit: { 'apps/web': [mark('web-tsc'), mark('web-test')] },
    commandOptions: { [mark('web-tsc')]: { changed: ['*.ts'] } },
  };
  const dir = await gitFixture(gates, { 'apps/web/notes.md': 'x' });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(dir), ['web-test']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('commandOptions S2: 기준선 안의 실패는 줄 이동·머리말과 무관하게 통과한다', async () => {
  const dir = await fakeFixture({ lines: [...BANNER, A2.replace('20,5', '42,7'), B1.replace('3,1', '9,9'), A1.replace('10,5', '11,5'), ...FOOTER, 'Done in 0.48s.'] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.equal(r.logs.length, 1, 'stdout은 JSON 한 줄뿐');
    assert.match(systemMessage(r), /선언 1개 실행\(node fake\.cjs\) · 기준선 통과 3줄 ·/);
    assert.doesNotMatch(systemMessage(r), /축소/);
    assert.doesNotMatch(r.errs, /continuation|yarn run/, '통과한 명령의 출력은 흘리지 않는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('commandOptions: 기준선 진단이 사라지면 통과하며 축소 가능한 줄 수를 알린다(exit 0 포함)', async () => {
  for (const [lines, code, shrink] of [[[...BANNER, A1, B1], 2, 1], [[...BANNER, 'Done in 1.00s.'], 0, 3]]) {
    const dir = await fakeFixture({ lines, code });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, undefined, r.errs);
      assert.match(systemMessage(r), new RegExp(`기준선 축소 가능 ${shrink}줄`));
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('commandOptions S3: 기준선에 없는 줄(개수 초과 포함)만 보여 주며 막는다', async () => {
  const NEW = "src/c.ts(1,1): error TS2304: Cannot find name 'q'.";
  const A3 = "src/a.ts(30,5): error TS2322: Type 'x' is not assignable.";
  for (const [extra, label] of [[NEW, '새 진단'], [A3, '같은 진단 한 번 더']]) {
    const dir = await fakeFixture({ lines: [...BANNER, A1, A2, B1, extra, ...FOOTER] });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, 2, label);
      assert.deepEqual(r.logs, []);
      assert.match(r.errs, /커밋 게이트 실패: node fake\.cjs \(exit 2\) — 기준선\(\.harness\/baselines\/tsc\.txt\)에 없는 진단 1줄/);
      const shown = r.errs.split('\n').filter(l => /error TS\d+/.test(l));
      assert.equal(shown.length, 1, `${label}: 신규 줄 하나만 보인다\n${r.errs}`);
      if (extra === NEW) {
        assert.equal(shown[0].trim(), NEW);
        assert.doesNotMatch(r.errs, /src\/b\.ts/);
      } else {
        assert.match(shown[0], /src\/a\.ts\(\d+,5\): error TS2322/, '위치가 있는 원래 줄로 보여 준다');
      }
      assert.doesNotMatch(r.errs, /gate baseline/, '차단 안내는 기준선 재기록을 권하지 않는다(D-5)');
      assert.doesNotMatch(r.errs, /yarn run|continuation/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  const many = Array.from({ length: 60 }, (_, i) => `src/n${i}.ts(1,1): error TS1005: ';' expected.`);
  const dir = await fakeFixture({ lines: [...BANNER, ...many] });
  try {
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /없는 진단 60줄/);
    assert.equal(r.errs.split('\n').filter(l => /error TS1005/.test(l)).length, 50);
    assert.match(r.errs, /… 외 10줄/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('commandOptions S4: 귀속 불가 실패와 기준선 파일 없음은 오늘처럼 막는다', async () => {
  // 진단 줄 없이 실패(크래시): 출력 끝부분과 함께 막는다. 기준선 파일은 그대로다.
  const crash = await fakeFixture({ lines: [...BANNER, 'TypeError: cannot read properties of undefined', '    at main (tsc.js:1:1)'], code: 1 });
  try {
    const r = await capture(() => gate(crash, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /TypeError: cannot read properties of undefined/);
    assert.match(r.errs, /커밋 게이트 실패: node fake\.cjs \(exit 1\) — 기준선과 비교할 진단 줄이 없습니다/);
    assert.doesNotMatch(r.errs, /gate baseline/);
    assert.equal(await readFile(join(crash, BASELINE.file), 'utf8'), KEYS.map(l => `${l}\n`).join(''));
  } finally { await rm(crash, { recursive: true, force: true }); }

  // 신호로 죽으면 출력이 잘렸을 수 있으므로 기준선 안의 줄뿐이어도 막는다.
  const killed = await fakeFixture({ commit: ['node fake.cjs; kill -9 $$'], options: { 'node fake.cjs; kill -9 $$': { baseline: BASELINE } }, lines: [A1], code: 0 });
  try {
    const r = await capture(() => gate(killed, ['commit']));
    assert.equal(r.exitCode, 2);
    assert.match(r.errs, /신호로 종료됐습니다\(SIGKILL\)/);
  } finally { await rm(killed, { recursive: true, force: true }); }

  // 기준선 파일이 없으면 baseline 선언이 없는 것과 같은 판정·같은 안내다. 게이트는 파일을 만들지 않는다.
  const missing = await fakeFixture({ baseline: null });
  const plain = await fakeFixture({ baseline: null, options: {} });
  try {
    const a = await capture(() => gate(missing, ['commit']));
    const b = await capture(() => gate(plain, ['commit']));
    assert.equal(a.exitCode, 2);
    assert.equal(a.errs, b.errs);
    assert.match(a.errs, /커밋 게이트 실패: node fake\.cjs \(exit 2\)\n   커밋을 중단합니다\./);
    assert.equal(await exists(join(missing, BASELINE.file)), false);
    assert.equal(await exists(join(missing, '.harness/baselines')), false);
  } finally {
    await rm(missing, { recursive: true, force: true });
    await rm(plain, { recursive: true, force: true });
  }
});

test('commandOptions S5: 형태가 틀린 옵션은 설정 오류, 맞지 않는 키는 무시한다', async () => {
  const b = extra => ({ [FAKE]: { baseline: { ...BASELINE, ...extra } } });
  const broken = [
    'x', [], null, { [FAKE]: 'x' }, { [FAKE]: [] },
    { [FAKE]: { changed: [] } }, { [FAKE]: { changed: [''] } }, { [FAKE]: { changed: '*.ts' } },
    { [FAKE]: { baseline: 'x' } }, b({ file: '' }), b({ file: '/abs/tsc.txt' }), b({ file: '../out.txt' }), b({ file: 3 }),
    b({ match: [] }), b({ match: ['('] }), b({ match: 'x' }),
    b({ normalize: [['(', '']] }), b({ normalize: [['x']] }), b({ normalize: [['', 'y']] }), b({ normalize: 'x' }),
    { [FAKE]: { baseline: BASELINE }, other: { baseline: BASELINE } },
  ];
  for (const options of broken) {
    const dir = await fakeFixture({ options });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, 2, JSON.stringify(options));
      assert.match(r.errs, /설정 오류: \.harness\/gates\.json 의 commandOptions/, JSON.stringify(options));
      assert.doesNotMatch(r.errs, /\n\s+at /, '스택 트레이스를 노출하지 않는다');
      assert.doesNotMatch(r.errs, /gate baseline/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  // 키가 commit 명령과 글자까지 같지 않으면 옵션이 없는 것처럼 오늘대로 판정한다(실패는 실패, 통과는 통과).
  for (const [code, exitCode] of [[2, 2], [0, undefined]]) {
    const dir = await fakeFixture({ code, options: { 'node fake.cjs ': { baseline: BASELINE }, 'node  fake.cjs': { changed: ['*.nope'] } } });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, exitCode, r.errs);
      if (exitCode) assert.match(r.errs, /커밋 게이트 실패: node fake\.cjs \(exit 2\)\n/);
      else assert.match(systemMessage(r), /선언 1개 실행\(node fake\.cjs\) · 이 머신 환경 기준/);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

test('commandOptions S6: gate baseline은 정규화 다중집합을 기록하고 귀속 불가면 거부한다', async () => {
  const dir = await fakeFixture({ baseline: null, lines: [...BANNER, B1, A2, A1, ...FOOTER, 'Done in 7.91s.'] });
  try {
    const r = await capture(() => gate(dir, ['baseline']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.equal(await readFile(join(dir, BASELINE.file), 'utf8'), [...KEYS].sort().map(l => `${l}\n`).join(''));
    assert.match(r.logs.join('\n'), /^\.harness\/baselines\/tsc\.txt: 3줄 \(이전 0줄, \+3 −0\)$/m);

    // 한 줄이 사라지고 한 줄이 생기면 증감을 따로 센다. 기록한 기준선으로 게이트가 통과한다.
    await setOutput(dir, [...BANNER, A1, B1, "src/c.ts(1,1): error TS2304: Cannot find name 'q'."], 2);
    const again = await capture(() => gate(dir, ['baseline']));
    assert.match(again.logs.join('\n'), /tsc\.txt: 3줄 \(이전 3줄, \+1 −1\)/);
    const pass = await capture(() => gate(dir, ['commit']));
    assert.equal(pass.exitCode, undefined, pass.errs);

    // 진단 줄 없이 실패하면 기록하지 않고 exit 1 — 크래시를 빈 기준선으로 굳히지 않는다.
    const before = await readFile(join(dir, BASELINE.file), 'utf8');
    await setOutput(dir, [...BANNER, 'Segmentation fault'], 1);
    const crash = await capture(() => gate(dir, ['baseline']));
    assert.equal(crash.exitCode, 1);
    assert.match(crash.errs, /match에 맞는 줄이 0개입니다/);
    assert.equal(await readFile(join(dir, BASELINE.file), 'utf8'), before);
  } finally { await rm(dir, { recursive: true, force: true }); }

  // 명령이 없으면(127) 기록하지 않고 exit 1. 여러 명령 중 하나라도 실패하면 아무것도 쓰지 않는다.
  const opts = { [FAKE]: { baseline: BASELINE }, 'no-such-cmd-xyz': { baseline: { ...BASELINE, file: '.harness/baselines/other.txt' } } };
  const missing = await fakeFixture({ baseline: null, commit: [FAKE, 'no-such-cmd-xyz'], options: opts });
  try {
    const r = await capture(() => gate(missing, ['baseline']));
    assert.equal(r.exitCode, 1);
    assert.match(r.errs, /명령을 찾을 수 없습니다 — no-such-cmd-xyz/);
    assert.equal(await exists(join(missing, BASELINE.file)), false);
  } finally { await rm(missing, { recursive: true, force: true }); }

  // baseline이 선언된 commit 명령이 없거나 gates.json이 없으면 exit 1.
  for (const options of [{}, { 'not-in-commit': { baseline: BASELINE } }]) {
    const none = await fakeFixture({ baseline: null, options });
    try {
      const r = await capture(() => gate(none, ['baseline']));
      assert.equal(r.exitCode, 1, JSON.stringify(options));
      assert.match(r.errs, /baseline 이 선언된 것이 없습니다/);
    } finally { await rm(none, { recursive: true, force: true }); }
  }
  const empty = await fixture();
  try {
    const r = await capture(() => gate(empty, ['baseline']));
    assert.equal(r.exitCode, 1);
    assert.match(r.errs, /gates\.json 이 없습니다/);
  } finally { await rm(empty, { recursive: true, force: true }); }
});

test('gate suggest --yes: tsc 제안의 commandOptions를 기록하고 게이트가 그 설정을 받아들인다, 덮어쓸 때 기존 키를 알린다', async () => {
  const dir = await fixture({ commit: ['custom'], commandOptions: { custom: { changed: ['*.md'] } } });
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'x' }));
    await writeFile(join(dir, 'tsconfig.json'), '{}');
    const r = await capture(() => gate(dir, ['suggest'], { yes: true }));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(r.logs.join('\n'), /현재 commit: \["custom"\] · 현재 commandOptions 키: \["custom"\]/);
    const gates = JSON.parse(await readFile(join(dir, '.harness/gates.json'), 'utf8'));
    assert.deepEqual(gates.commit, ['npx tsc --noEmit']);
    assert.deepEqual(Object.keys(gates.commandOptions), ['npx tsc --noEmit']);
    // 프리셋 기본값이 게이트의 형태 검증을 통과한다: 기준선 파일이 없으니 명령을 그대로 돌려 판정한다.
    await writeFile(join(dir, '.harness/gates.json'), JSON.stringify({ ...gates, commit: ['node -e ""'], commandOptions: { 'node -e ""': gates.commandOptions['npx tsc --noEmit'] } }));
    const c = await capture(() => gate(dir, ['commit']));
    assert.equal(c.exitCode, undefined, c.errs);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('commandOptions 리뷰 P3-2: 개행 없이 끝난 stdout의 마지막 줄과 stderr 첫 줄을 합치지 않는다', async () => {
  const dir = await fakeFixture({ commit: ['node split.cjs'], options: { 'node split.cjs': { baseline: BASELINE } }, baseline: [KEYS[0]] });
  try {
    // stdout은 기준선 안의 진단으로 개행 없이 끝나고, stderr 첫 줄은 진단이 아닌 꼬리말이다.
    await writeFile(join(dir, 'split.cjs'), `process.stdout.write(${JSON.stringify(A1)});process.stderr.write('error Command failed.\\n');process.exit(2)`);
    const r = await capture(() => gate(dir, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(systemMessage(r), /기준선 통과 1줄/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('commandOptions 리뷰 P3-3: gate baseline은 기존 기준선을 하나라도 못 읽으면 어느 파일도 쓰지 않는다', async () => {
  const other = '.harness/baselines/other.txt';
  const opts = { [FAKE]: { baseline: BASELINE }, 'node fake.cjs # 2': { baseline: { ...BASELINE, file: other } } };
  const dir = await fakeFixture({ baseline: ['old'], commit: [FAKE, 'node fake.cjs # 2'], options: opts });
  try {
    await mkdir(join(dir, other));   // 디렉터리라 읽기가 EISDIR로 실패한다
    const r = await capture(() => gate(dir, ['baseline']));
    assert.equal(r.exitCode, 1);
    assert.match(r.errs, /other\.txt 을 읽지 못했습니다 — EISDIR \(아무것도 기록하지 않았습니다\)/);
    assert.equal(await readFile(join(dir, BASELINE.file), 'utf8'), 'old\n', '앞 파일도 그대로다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// PR #210 리뷰 A: tsc는 메시지 본문에 모듈 절대경로를 넣는다(`typeof import("/abs/src/bar")`). 기준선을 기록한
// 체크아웃과 경로가 다른 곳(다른 팀원의 머신, 같은 머신의 다른 git worktree — D5)에서도 같은 진단은 같은 키여야 한다.
test('commandOptions 리뷰 A: 기준선을 기록한 경로와 다른 경로에서 gate commit을 돌려도 통과한다', async () => {
  const lines = (real, link) => [
    `src/foo.ts(2,5): error TS2339: Property 'nope' does not exist on type 'typeof import("${real}/src/bar")'.`,
    `src/foo.ts(3,7): error TS2322: Type 'typeof import("${link}/src/bar")' is not assignable to type 'typeof import("${link}/src/baz")'.`,
  ];
  // 링크 경로를 targetDir로 쓴다 — targetDir과 그 realpath가 다르다(macOS의 /tmp → /private/tmp와 같은 경우).
  const checkout = async () => {
    const dir = await fakeFixture({ baseline: null });
    // 링크 이름이 실제 경로를 앞부분으로 품는다 — 짧은 쪽을 먼저 바꾸면 `<root>-link`가 남는다.
    const real = await realpath(dir);
    const link = `${real}-link`;
    await symlink(dir, link);
    await setOutput(dir, [...BANNER, ...lines(real, link), ...FOOTER], 2);
    return { dir, link, real };
  };
  const a = await checkout(), b = await checkout();
  try {
    const rec = await capture(() => gate(a.link, ['baseline']));
    assert.equal(rec.exitCode, undefined, rec.errs);
    assert.equal(await readFile(join(a.dir, BASELINE.file), 'utf8'), [
      `src/foo.ts: error TS2322: Type 'typeof import("<root>/src/bar")' is not assignable to type 'typeof import("<root>/src/baz")'.`,
      `src/foo.ts: error TS2339: Property 'nope' does not exist on type 'typeof import("<root>/src/bar")'.`,
    ].map(l => `${l}\n`).join(''), '기준선에는 체크아웃 경로가 남지 않는다');

    // 팀이 커밋한 기준선을 다른 경로의 체크아웃이 받는다.
    await mkdir(join(b.dir, '.harness/baselines'), { recursive: true });
    await writeFile(join(b.dir, BASELINE.file), await readFile(join(a.dir, BASELINE.file), 'utf8'));
    const pass = await capture(() => gate(b.link, ['commit']));
    assert.equal(pass.exitCode, undefined, pass.errs);
    assert.match(systemMessage(pass), /기준선 통과 2줄/);

    // 다른 모듈을 가리키는 새 진단은 여전히 막고, 경로가 든 원래 줄로 보여 준다.
    const NEW = `src/foo.ts(4,1): error TS2339: Property 'nope' does not exist on type 'typeof import("${b.real}/src/baz")'.`;
    await setOutput(b.dir, [...BANNER, ...lines(b.real, b.link), NEW, ...FOOTER], 2);
    const blocked = await capture(() => gate(b.link, ['commit']));
    assert.equal(blocked.exitCode, 2);
    assert.match(blocked.errs, /기준선\(\.harness\/baselines\/tsc\.txt\)에 없는 진단 1줄/);
    assert.equal(blocked.errs.split('\n').filter(l => /error TS/.test(l)).map(l => l.trim()).join('\n'), NEW);
  } finally {
    for (const c of [a, b]) {
      await rm(c.link, { force: true });
      await rm(c.dir, { recursive: true, force: true });
    }
  }
});

// PR #210 재리뷰 1: `<root>`는 경로 하나 전체일 때만 쓴다 — 루트 바로 뒤가 `/`·따옴표·줄 끝일 때. 루트가 `/x/proj`면
// `/x/proj2`는 저장소 밖 다른 디렉터리다. 그것까지 바꾸면, 같은 바깥 경로를 그대로 찍는 다른 체크아웃에서 키가 어긋나 막힌다.
test('commandOptions 재리뷰 1: 루트 경로는 바로 뒤가 /·따옴표·줄 끝일 때만 <root>로 바꾼다', async () => {
  // root: 체크아웃 realpath, entry: 들어간 경로, outside: 두 체크아웃이 똑같이 찍는 저장소 밖 경로(A의 형제 디렉터리).
  const lines = (root, entry, outside) => [
    `src/foo.ts(1,1): error TS2339: Property 'nope' does not exist on type 'typeof import("${entry}/src/bar")'.`,
    `src/foo.ts(2,1): error TS2322: Type 'typeof import("${root}")' is not assignable to type 'number'.`,
    `error TS5058: The specified path does not exist: '${root}'.`,
    `error TS9999: 줄 끝 경우(형식만 맞춘 가상 진단) ${root}`,
    `src/foo.ts(3,1): error TS2307: Cannot find module '${outside}2/src/bar' or its corresponding type declarations.`,
    `src/foo.ts(4,1): error TS2307: Cannot find module '${outside}-old/src/bar' or its corresponding type declarations.`,
  ];
  const a = await fakeFixture({ baseline: null }), b = await fakeFixture({ baseline: null });
  try {
    // A는 체크아웃 안의 링크로 들어간다 — targetDir(`<real>/in.side+`)이 realpath를 앞부분으로 품고 그 뒤가 `/`다.
    // 짧은 것부터 바꾸면 `<root>/in.side+`가 남고, 이름의 `.`·`+`를 이스케이프하지 않으면 targetDir이 맞지 않는다.
    const aReal = await realpath(a);
    const aEntry = join(aReal, 'in.side+');
    await symlink(aReal, aEntry);
    await setOutput(a, [...BANNER, ...lines(aReal, aEntry, aReal), ...FOOTER], 2);
    const rec = await capture(() => gate(aEntry, ['baseline']));
    assert.equal(rec.exitCode, undefined, rec.errs);
    assert.equal(await readFile(join(a, BASELINE.file), 'utf8'), [
      `src/foo.ts: error TS2339: Property 'nope' does not exist on type 'typeof import("<root>/src/bar")'.`,
      `src/foo.ts: error TS2322: Type 'typeof import("<root>")' is not assignable to type 'number'.`,
      `error TS5058: The specified path does not exist: '<root>'.`,
      `error TS9999: 줄 끝 경우(형식만 맞춘 가상 진단) <root>`,
      `src/foo.ts: error TS2307: Cannot find module '${aReal}2/src/bar' or its corresponding type declarations.`,
      `src/foo.ts: error TS2307: Cannot find module '${aReal}-old/src/bar' or its corresponding type declarations.`,
    ].sort().map(l => `${l}\n`).join(''), '루트 뒤가 경로 경계가 아니면(2, -old) 다른 디렉터리라 그대로 둔다');

    // 팀이 커밋한 기준선을 B가 받는다. 저장소 밖 경로는 B에서도 같은 글자라 같은 키다.
    await mkdir(join(b, '.harness/baselines'), { recursive: true });
    await writeFile(join(b, BASELINE.file), await readFile(join(a, BASELINE.file), 'utf8'));
    await setOutput(b, [...BANNER, ...lines(await realpath(b), b, aReal), ...FOOTER], 2);
    const pass = await capture(() => gate(b, ['commit']));
    assert.equal(pass.exitCode, undefined, pass.errs);
    assert.match(systemMessage(pass), /기준선 통과 6줄/);
  } finally {
    for (const dir of [a, b]) await rm(dir, { recursive: true, force: true });
  }
});

// PR #210 리뷰 C: 키가 commit 명령과 글자까지 같지 않으면 그 옵션은 조용히 빠졌다 — 경고 한 줄로 원인을 보여 준다.
test('commandOptions 리뷰 C: 어떤 commit 명령과도 맞지 않는 키는 경고 한 줄을 내고 판정은 그대로다', async () => {
  const WARN = /⚠️ \.harness\/gates\.json 의 commandOptions 키 2개가 어떤 commit 명령과도 글자까지 같지 않아 무시됩니다: "node fake\.cjs ", "yarn tsc"/;
  const options = { [FAKE]: {}, 'node fake.cjs ': { baseline: BASELINE }, 'yarn tsc': { changed: ['*.ts'] } };
  for (const [code, exitCode] of [[0, undefined], [2, 2]]) {
    const dir = await fakeFixture({ code, options });
    try {
      const r = await capture(() => gate(dir, ['commit']));
      assert.equal(r.exitCode, exitCode, r.errs);
      assert.equal(r.errs.split('\n').filter(l => WARN.test(l)).length, 1, r.errs);
      // exit 0 훅의 stderr는 보이지 않으므로 통과할 때는 systemMessage에도 싣는다.
      if (exitCode) assert.match(r.errs, /커밋 게이트 실패: node fake\.cjs \(exit 2\)\n/);
      else assert.match(systemMessage(r), WARN);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  // 모든 키가 맞으면 경고하지 않는다.
  const clean = await fakeFixture();
  try {
    const r = await capture(() => gate(clean, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.doesNotMatch(`${r.errs}\n${systemMessage(r)}`, /⚠️/);
  } finally { await rm(clean, { recursive: true, force: true }); }

  // 객체 모양: 이번에 고르지 않은 workspace의 명령도 commit 명령이므로 경고하지 않는다.
  const ws = await gitFixture({ commit: { 'apps/web': [mark('web')], 'packages/*': [mark('pkg')] }, commandOptions: { [mark('pkg')]: { changed: ['*.ts'] } } },
    { 'apps/web/src/a.ts': 'x' });
  try {
    const r = await capture(() => gate(ws, ['commit']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.deepEqual(await ran(ws), ['web']);
    assert.doesNotMatch(`${r.errs}\n${systemMessage(r)}`, /⚠️/);
  } finally { await rm(ws, { recursive: true, force: true }); }

  // gate baseline도 같은 경고를 내고, 맞는 키의 기준선은 그대로 기록한다.
  const rec = await fakeFixture({ baseline: null, options: { [FAKE]: { baseline: BASELINE }, 'node fake.cjs ': {}, 'yarn tsc': {} } });
  try {
    const r = await capture(() => gate(rec, ['baseline']));
    assert.equal(r.exitCode, undefined, r.errs);
    assert.match(r.errs, WARN);
    assert.equal(await readFile(join(rec, BASELINE.file), 'utf8'), [...KEYS].sort().map(l => `${l}\n`).join(''));
  } finally { await rm(rec, { recursive: true, force: true }); }
});
