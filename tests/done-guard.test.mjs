import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  runDone, taskArtifactTemplate, taskPlanTemplate, taskSpecTemplate, parsePorcelainPaths,
  parseDoneEvidenceDeclaration, classifyChangedPaths, parseReviewMarkers, DONE_EVIDENCE_DEFAULT, describeDoneScope,
  VERIFY_KIND_SUFFIXES, parseMetaReviews, evidenceWindowStart, isCheckboxOnlyChange,
} from '../src/commands/task.mjs';
import { taskClosure } from '../src/task-closure.mjs';

const pexec = promisify(execFile);

// Fixtures are plain tmpdirs (NOT git repos), so the git-based checks degrade and
// are skipped — done-guard then judges on plan/artifact signals deterministically.
async function makeFixture({ plan, artifact, dir: given } = {}) {
  const dir = given ?? await mkdtemp(join(tmpdir(), 'harness-done-'));
  await mkdir(join(dir, '.harness'), { recursive: true });
  await writeFile(
    join(dir, '.harness/active.json'),
    JSON.stringify({ user: 'tester', task: 'demo', path: 'docs/tester/demo' }),
  );
  const taskDir = join(dir, 'docs', 'tester', 'demo');
  await mkdir(taskDir, { recursive: true });
  await writeFile(join(taskDir, 'demo-handoff.md'), '# demo — Handoff\n');
  if (plan !== undefined) await writeFile(join(taskDir, 'demo-plan.md'), plan);
  if (artifact !== undefined) await writeFile(join(taskDir, 'demo-artifact.md'), artifact);
  return { dir, taskDir };
}

function captureLogs() {
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  return { logs, restore: () => { console.log = orig; } };
}

test('미완 plan + 빈 artifact → 차단: exitCode=1, mutation 없음', async () => {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [ ] 미완\n',
    artifact: taskArtifactTemplate('demo'),
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'exitCode should be 1');
    assert.ok(logs.some(l => l.startsWith('✗ done:')), 'status line');
    assert.ok(logs.some(l => l.startsWith('cause:')), 'cause hint');
    assert.ok(logs.some(l => l.startsWith('retry:')), 'retry hint');
    assert.ok(logs.some(l => l.startsWith('stop:')), 'stop condition');
    assert.ok(logs.some(l => l.includes('--force')), 'mentions --force escape hatch');

    // active.json must still exist (not nulled) and handoff must not get a 완료 entry
    await stat(join(dir, '.harness/active.json')); // throws if removed/nulled-out incorrectly
    const active = JSON.parse(await readFile(join(dir, '.harness/active.json'), 'utf8'));
    assert.ok(active && active.task === 'demo', 'active task unchanged');
    const handoff = await readFile(join(taskDir, 'demo-handoff.md'), 'utf8');
    assert.ok(!handoff.includes('완료'), 'handoff not mutated');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('--force → 경고만 하고 진행: done 처리됨', async () => {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [ ] 미완\n',
    artifact: taskArtifactTemplate('demo'),
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: { force: true } });
    assert.ok(logs.some(l => l.startsWith('⚠️')), 'warns instead of blocking');
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds to done');

    // active.json nulled out. done 은 status·closedAt 을 쓰지 않는다 — 우회 흔적(forcedAt)이 종결 판정의 근거다 (done-derive R3)
    const active = JSON.parse(await readFile(join(dir, '.harness/active.json'), 'utf8'));
    assert.equal(active, null, 'active cleared');
    const meta = JSON.parse(await readFile(join(taskDir, 'demo-meta.json'), 'utf8'));
    assert.notEqual(meta.status, 'done', 'status 를 쓰지 않는다');
    assert.ok(meta.closedAt == null, 'closedAt 을 쓰지 않는다');
    const closure = await taskClosure(dir, 'tester', 'demo');
    assert.deepEqual([closure.closed, closure.source], [true, 'forced']);
    const handoff = await readFile(join(taskDir, 'demo-handoff.md'), 'utf8');
    assert.ok(!handoff.includes('완료'), 'handoff not mutated');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('완료된 plan + 채워진 artifact → 가드 통과 (non-git, git 체크 skip)', async () => {
  const { dir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] 완료\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과 기록\n',
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds to done');
    assert.ok(!logs.some(l => l.startsWith('✗ done:')), 'no block');
    const active = JSON.parse(await readFile(join(dir, '.harness/active.json'), 'utf8'));
    assert.equal(active, null, 'active cleared');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('artifact.md 없음 → 차단 사유에 포함', async () => {
  const { dir } = await makeFixture({
    plan: taskPlanTemplate('demo').replace('- [ ]', '- [x] done'),
    // no artifact.md
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1);
    assert.ok(logs.some(l => l.includes('artifact.md가 없음')), 'flags missing artifact');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// 빈 plan 은 미완 `- [ ]` 가 없어 plan 가드를 통과했다 — 실례: dangerous-git-end-boundary plan 이 미완 단계를 남긴 채
// 0바이트가 됐다(bb93755). artifact 도 템플릿 비교만 해서 0바이트면 통과했다(task empty-doc-guard).
test('빈 plan·빈 artifact(0바이트·공백뿐) → 차단 사유에 포함', async () => {
  for (const [plan, artifact, want] of [
    ['', taskArtifactTemplate('demo') + '\n- 결과\n', 'plan.md가 비어 있음'],
    [' \n', taskArtifactTemplate('demo') + '\n- 결과\n', 'plan.md가 비어 있음'],
    // 체크박스가 하나도 없는 plan 은 종결 판정(R1)이 open 으로 본다 — done 이 통과시키면 머지해도 닫히지 않는다 (done-derive)
    ['# demo — Plan\n\n## 단계\n- 1. 산문 단계\n', taskArtifactTemplate('demo') + '\n- 결과\n', 'plan.md에 체크된 단계(`- [x]`)가 없음'],
    ['# demo — Plan\n\n## 단계\n- [x] 완료\n', '', 'artifact.md가 비어 있음'],
  ]) {
    const { dir } = await makeFixture({ plan, artifact });
    const prevExit = process.exitCode;
    const { logs, restore } = captureLogs();
    try {
      await runDone({ targetDir: dir, flags: {} });
      assert.equal(process.exitCode, 1, `${JSON.stringify(plan)} / ${JSON.stringify(artifact)}`);
      assert.ok(logs.some(l => l.includes(want)), `${want}: ${logs.join('\n')}`);
    } finally {
      restore();
      process.exitCode = prevExit;
      await rm(dir, { recursive: true, force: true });
    }
  }
});

// codex 리뷰 P2(2026-11-19): plan 이 없으면 R1 판정은 영영 open 이다 — done 이 통과시키면 "머지 = 종결"이 거짓 약속이 된다.
test('plan.md 가 없으면 차단 사유에 포함 (종결 판정 불가)', async () => {
  const { dir } = await makeFixture({ artifact: taskArtifactTemplate('demo') + '\n- 결과\n' });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1);
    assert.ok(logs.some(l => l.includes('plan.md가 없음')), logs.join('\n'));
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('git 레포에 커밋이 0개면 차단 사유에 포함 (HEAD-less repo)', async () => {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] done\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과\n', // plan/artifact pass → only git signals remain
  });
  // git repo with NO commits at all → `git log` is HEAD-less.
  await pexec('git', ['-C', dir, 'init', '-q']);
  // 판정 창이 있어야 커밋 0개 체크가 돈다 — 창의 기준은 meta.firstActivatedAt이다.
  await writeFile(join(taskDir, 'demo-meta.json'), JSON.stringify({
    user: 'tester', task: 'demo', created: '2026-08-25',
    firstActivatedAt: new Date().toISOString(), status: 'open', closedAt: null,
  }, null, 2) + '\n');

  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('커밋이 0개')), 'flags zero commits');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('비-git 디렉토리는 git 체크를 skip (degradation, 오차단 없음)', async () => {
  // plan/artifact both pass; no git → guard must pass (no fabricated git issue).
  const { dir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] done\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과\n',
  });
  const activePath = join(dir, '.harness/active.json');
  const active = JSON.parse(await readFile(activePath, 'utf8'));
  active.switchedAt = new Date().toISOString(); // present, but no git → must be ignored
  await writeFile(activePath, JSON.stringify(active));

  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — git checks skipped');
    assert.ok(!logs.some(l => l.startsWith('cause:') && l.includes('커밋')), 'no fabricated commit issue');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('no active task → 기존 동작 유지 (조기 return, 차단 아님)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-done-noactive-'));
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l === 'no active task'), 'keeps existing message');
  } finally {
    restore();
    await rm(dir, { recursive: true, force: true });
  }
});

// Set up a git repo fixture with one commit after switchedAt, so plan/artifact/zero-commit
// signals all pass and only the porcelain dirty check remains under test.
// `subdir`: 하네스를 저장소 하위 디렉터리에 설치한 경우(모노레포 패키지). 저장소 루트는 `root`.
async function makeGitFixture({ subdir } = {}) {
  const root = subdir ? await mkdtemp(join(tmpdir(), 'harness-done-')) : undefined;
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] done\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과\n',
    dir: subdir ? join(root, subdir) : undefined,
  });
  const repo = root ?? dir;
  await pexec('git', ['-C', repo, 'init', '-q']);
  await pexec('git', ['-C', repo, 'config', 'user.email', 'demo@test.io']);
  await pexec('git', ['-C', repo, 'config', 'user.name', 'demo']);
  const activePath = join(dir, '.harness/active.json');
  const active = JSON.parse(await readFile(activePath, 'utf8'));
  active.switchedAt = new Date(Date.now() - 60_000).toISOString();
  await writeFile(activePath, JSON.stringify(active));
  await pexec('git', ['-C', repo, 'add', '-A']);
  await pexec('git', ['-C', repo, 'commit', '-q', '-m', 'work']);
  return { dir, taskDir, root: repo };
}

// 구 저장소는 user handoff 를 아직 추적한다. 활성화·종결이 쓰는 로컬 렌더링이라 실제 작업이 아니다.
async function trackUserHandoff(dir, root) {
  const userHandoff = join(dir, 'docs/tester/tester-handoff.md');
  await writeFile(userHandoff, '# Session Handoff\n');
  await pexec('git', ['-C', root, 'add', '-A']);
  await pexec('git', ['-C', root, 'commit', '-q', '-m', 'track user handoff']);
  return userHandoff;
}

test('추적 중인 user handoff 만 미커밋이면 가드 통과', async () => {
  const { dir, root } = await makeGitFixture();
  await writeFile(await trackUserHandoff(dir, root), '# Session Handoff\n\n## Active Task\ndemo\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — user handoff dirty excluded');
    assert.ok(!logs.some(l => l.includes('커밋되지 않은 변경')), 'no uncommitted-change block');
    const active = JSON.parse(await readFile(join(dir, '.harness/active.json'), 'utf8'));
    assert.equal(active, null, 'active cleared');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// 옛 CLI 의 훅이 task handoff 를 쓰는 동안 막으면 handoff 만 담는 커밋을 강요하게 된다.
test('옛 훅이 쓴 task handoff 만 미커밋이면 가드 통과', async () => {
  const { dir, taskDir } = await makeGitFixture();
  await writeFile(join(taskDir, 'demo-handoff.md'), '# demo — Handoff\n\n## 2026-11-06T00:00:00Z — abc1234 work\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — old hook output is not real work');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('handoff 외 실제 변경이 미커밋이면 여전히 차단', async () => {
  const { dir, root } = await makeGitFixture();
  await writeFile(await trackUserHandoff(dir, root), '# Session Handoff\n\n## Active Task\ndemo\n');
  await writeFile(join(dir, 'src-change.txt'), 'real uncommitted work\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks on real uncommitted work');
    assert.ok(logs.some(l => l.includes('커밋되지 않은 변경')), 'flags uncommitted change');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// 머지 후 마지막 단계("커밋·PR")를 켜려고 커밋을 따로 만들지 않는다 — 체크박스만 켠 plan.md는
// 종결 커밋에 함께 담긴다. 다른 줄이 바뀌면 실제 작업이므로 종전대로 막는다.
async function commitPlanWithOpenBox(dir, taskDir) {
  await writeFile(join(taskDir, 'demo-plan.md'), '# demo — Plan\n\n## 단계\n- [x] 구현\n- [ ] 커밋·PR\n');
  await pexec('git', ['-C', dir, 'add', '-A']);
  await pexec('git', ['-C', dir, 'commit', '-q', '-m', 'plan']);
}

test('plan.md의 줄머리 체크박스만 켠 미커밋 변경이면 가드 통과', async () => {
  const { dir, taskDir } = await makeGitFixture();
  await commitPlanWithOpenBox(dir, taskDir);
  await writeFile(join(taskDir, 'demo-plan.md'), '# demo — Plan\n\n## 단계\n- [x] 구현\n- [x] 커밋·PR\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — checkbox-only plan change excluded');
    assert.ok(!logs.some(l => l.includes('커밋되지 않은 변경')), 'no uncommitted-change block');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('plan.md에 체크박스 외 변경이 섞이면 여전히 차단', async () => {
  const { dir, taskDir } = await makeGitFixture();
  await commitPlanWithOpenBox(dir, taskDir);
  await writeFile(join(taskDir, 'demo-plan.md'), '# demo — Plan\n\n## 단계\n- [x] 구현 (범위 변경)\n- [x] 커밋·PR\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks on non-checkbox plan edit');
    assert.ok(logs.some(l => l.includes('커밋되지 않은 변경')), 'flags uncommitted change');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('stage한 산문 변경은 작업 트리를 체크박스만 남겨 되돌려도 차단 (index도 검사)', async () => {
  const { dir, taskDir } = await makeGitFixture();
  await commitPlanWithOpenBox(dir, taskDir);
  const planPath = join(taskDir, 'demo-plan.md');
  await writeFile(planPath, '# demo — Plan\n\n## 단계\n- [x] 구현 (범위 변경)\n- [ ] 커밋·PR\n');
  await pexec('git', ['-C', dir, 'add', planPath]);
  await writeFile(planPath, '# demo — Plan\n\n## 단계\n- [x] 구현\n- [x] 커밋·PR\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks on staged non-checkbox edit');
    assert.ok(logs.some(l => l.includes('커밋되지 않은 변경')), 'flags uncommitted change');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('plan.md의 mode 변경이 섞이면 체크박스만 켰어도 차단', async () => {
  const { dir, taskDir } = await makeGitFixture();
  await commitPlanWithOpenBox(dir, taskDir);
  const planPath = join(taskDir, 'demo-plan.md');
  await writeFile(planPath, '# demo — Plan\n\n## 단계\n- [x] 구현\n- [x] 커밋·PR\n');
  await chmod(planPath, 0o755);
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks on mode change');
    assert.ok(logs.some(l => l.includes('커밋되지 않은 변경')), 'flags uncommitted change');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// porcelain 경로는 저장소 루트 기준이고 제외·면제 대상은 targetDir 기준이다 — 하위 디렉터리 설치본에서도
// 두 기준을 맞춰야 handoff 제외와 체크박스 면제가 작동한다.
test('하위 디렉터리 설치본: user handoff 만 미커밋·plan 체크박스만 켰으면 가드 통과', async () => {
  // 비ASCII·공백 접두 — `--show-prefix`와 porcelain `-z`가 같은 원문 바이트를 내는지까지 본다.
  const { dir, taskDir, root } = await makeGitFixture({ subdir: 'packages/앱 a' });
  await commitPlanWithOpenBox(root, taskDir);
  await writeFile(await trackUserHandoff(dir, root), '# Session Handoff\n\n## Active Task\ndemo\n');
  await writeFile(join(taskDir, 'demo-plan.md'), '# demo — Plan\n\n## 단계\n- [x] 구현\n- [x] 커밋·PR\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — subdir handoff/plan paths matched');
    assert.ok(!logs.some(l => l.includes('커밋되지 않은 변경')), 'no uncommitted-change block');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(root, { recursive: true, force: true });
  }
});

test('하위 디렉터리 설치본: 설치 디렉터리 밖의 미커밋 변경은 여전히 차단', async () => {
  const { dir, root } = await makeGitFixture({ subdir: 'packages/app' });
  await writeFile(await trackUserHandoff(dir, root), '# Session Handoff\n\n## Active Task\ndemo\n');
  await writeFile(join(root, 'outside.txt'), 'real uncommitted work\n');
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.equal(process.exitCode, 1, 'blocks on dirt outside targetDir');
    assert.ok(logs.some(l => l.includes('커밋되지 않은 변경')), 'flags uncommitted change');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(root, { recursive: true, force: true });
  }
});

test('isCheckboxOnlyChange: 켜기만 허용하고 끄기·줄 추가·산문 변경은 거부', () => {
  assert.equal(isCheckboxOnlyChange('- [ ] a\r\n- [x] b\r\n', '- [x] a\r\n- [x] b\r\n'), true, 'CRLF');
  const before = '## 단계\n- [x] a\n- [ ] b\n  - [ ] c\n';
  assert.equal(isCheckboxOnlyChange(before, '## 단계\n- [x] a\n- [x] b\n  - [x] c\n'), true);
  assert.equal(isCheckboxOnlyChange(before, before), false, '변경 없음은 면제 대상 아님');
  assert.equal(isCheckboxOnlyChange(before, '## 단계\n- [ ] a\n- [x] b\n  - [ ] c\n'), false, '끄기');
  assert.equal(isCheckboxOnlyChange(before, before + '- [x] d\n'), false, '줄 추가');
  assert.equal(isCheckboxOnlyChange(before, '## 단계\n- [x] a\n- [x] b 수정\n  - [ ] c\n'), false, '텍스트 변경');
});

test('parsePorcelainPaths: 상태접두/rename/quotepath 파싱', () => {
  // 입력은 `--porcelain -z` — NUL 구분, 인용 없음.
  assert.deepEqual(parsePorcelainPaths(' M docs/a.md\0?? b.txt\0'), ['docs/a.md', 'b.txt']);
  assert.deepEqual(parsePorcelainPaths(' M docs/한글/u-handoff.md\0'), ['docs/한글/u-handoff.md'],
    '비-ASCII 경로가 원문 그대로 나온다 — 기본 porcelain 의 octal 인용이 가드 오탐의 원인이었다');
  // rename 은 두 경로를 낸다 — 목적지만 남기면 handoff 로 rename 된 실제 파일의 삭제가
  // done 가드의 handoff 제외에 삼켜진다 (2026-09-11 codex P2).
  assert.deepEqual(parsePorcelainPaths('R  new.md\0old.md\0'), ['new.md', 'old.md']);
  assert.deepEqual(parsePorcelainPaths(' M 한글 경로.md\0'), ['한글 경로.md']);
  assert.deepEqual(parsePorcelainPaths(''), []);
});

test('plan 본문 인라인/설명 텍스트의 `- [ ]`는 미완으로 카운트하지 않는다 (줄 시작만 검사)', async () => {
  const { dir } = await makeFixture({
    // 실제 체크박스는 [x]. 인라인 코드 안의 `- [ ]` 리터럴은 미완이 아니다.
    plan: '# demo — Plan\n\n## 단계\n- [x] 가드는 인라인 `- [ ]` 를 미완으로 오인하면 안 된다\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과\n',
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — inline `- [ ]` not counted');
    assert.ok(!logs.some(l => l.includes('미완 체크박스')), 'no false positive on prose mention');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// ─── Done evidence: 선언 파싱 (순수 함수) ───────────────────────────────────

test('parseDoneEvidenceDeclaration: 선언 없음 → not-configured + 기본값', () => {
  const r = parseDoneEvidenceDeclaration('# spec\n\n## 참고\n');
  assert.deepEqual(r, { status: 'not-configured', ...DONE_EVIDENCE_DEFAULT });
  assert.equal(r.tests, 'optional');
  assert.equal(r.review, 'optional');
});

test('parseDoneEvidenceDeclaration: spec 템플릿의 주석 처리된 예시는 미선언으로 취급', () => {
  // 템플릿은 선언을 <!-- --> 주석 안에 두므로, 벗기기 전에는 발동하면 안 된다.
  const r = parseDoneEvidenceDeclaration(taskSpecTemplate('demo'));
  assert.equal(r.status, 'not-configured');
});

test('parseDoneEvidenceDeclaration: 유효 선언 → configured + 부분 override', () => {
  const spec = '## Done evidence\n\n```json\n{ "version": 1, "review": "required" }\n```\n';
  const r = parseDoneEvidenceDeclaration(spec);
  assert.equal(r.status, 'configured');
  assert.equal(r.review, 'required');
  assert.equal(r.tests, 'optional'); // 미지정 키는 기본값 유지
});

test('parseDoneEvidenceDeclaration: 깨진 선언은 invalid (조용한 폴백 금지)', () => {
  const broken = '## Done evidence\n```json\n{ not json\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(broken).status, 'invalid');
  const noVersion = '## Done evidence\n```json\n{ "review": "required" }\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(noVersion).status, 'invalid');
  const badValue = '## Done evidence\n```json\n{ "version": 1, "tests": "maybe" }\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(badValue).status, 'invalid');
  const notObject = '## Done evidence\n```json\n[1]\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(notObject).status, 'invalid');
});

test('parseDoneEvidenceDeclaration: 닫히지 않은 fence·미지 키도 invalid (fail-open 방지, codex 리뷰 P2)', () => {
  // 닫는 ``` 없음 — 선언을 쓰려던 흔적이므로 조용히 not-configured로 넘어가면 안 된다
  const unterminated = '## Done evidence\n```json\n{ "version": 1, "review": "required" }\n';
  assert.equal(parseDoneEvidenceDeclaration(unterminated).status, 'invalid');
  // 오타 키 — `rewiew`가 선언을 조용히 무력화하면 안 된다
  const typoKey = '## Done evidence\n```json\n{ "version": 1, "rewiew": "required" }\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(typoKey).status, 'invalid');
});

// D6 4단계 — verify 키. review와 같은 required|optional 도메인이지만, 판정 시
// 검증 프레이밍 kind 접미사 allowlist를 대조하는 검증 전용 증거다.
test('parseDoneEvidenceDeclaration: verify 키 (기본 optional, 유효 선언, 잘못된 값은 invalid)', () => {
  assert.equal(parseDoneEvidenceDeclaration('# spec\n').verify, 'optional');
  const declared = '## Done evidence\n```json\n{ "version": 1, "verify": "required", "tests": "skip" }\n```\n';
  const d = parseDoneEvidenceDeclaration(declared);
  assert.equal(d.status, 'configured');
  assert.equal(d.verify, 'required');
  assert.equal(d.review, 'optional'); // 미지정 키는 기본값 유지
  const bad = '## Done evidence\n```json\n{ "version": 1, "verify": "always" }\n```\n';
  assert.equal(parseDoneEvidenceDeclaration(bad).status, 'invalid');
});

// ─── Done evidence: 변경 경로 분류 (순수 함수) ──────────────────────────────

test('classifyChangedPaths: 소스/테스트/문서 분류', () => {
  assert.deepEqual(classifyChangedPaths(['src/app.mjs']), { source: true, test: false });
  assert.deepEqual(classifyChangedPaths(['tests/app.test.mjs']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['docs/a.md', 'config.json']), { source: false, test: false });
  // 테스트 판정이 소스 판정보다 우선 — foo.test.ts는 소스로 세지 않는다
  assert.deepEqual(classifyChangedPaths(['foo.test.ts']), { source: false, test: true });
  // 언어별 파일명 관례
  assert.deepEqual(classifyChangedPaths(['pkg/foo_test.go']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['Sources/FooTests.swift']), { source: false, test: true });
  // 윈도우 구분자 정규화
  assert.deepEqual(classifyChangedPaths(['src\\app.ts']), { source: true, test: false });
  // git이 non-ASCII 경로를 C-quote로 감싼 경우 — 확장자가 `mjs"`로 오분류되면 안 된다 (codex 리뷰 P2)
  assert.deepEqual(classifyChangedPaths(['"docs/\\355\\225\\234.mjs"']), { source: true, test: false });
});

// 테스트 파일은 테스트 *코드*다. 이름·위치 관례만으로 문서를 테스트로 세면 "테스트 미작성"
// 가드가 죽는다 — 모든 task가 자기 `<name>-spec.md`를 커밋하기 때문이다.
test('classifyChangedPaths: 문서·설정은 이름·위치가 test/spec 관례여도 테스트가 아니다', () => {
  // 구멍 1 — basename 규칙의 `-spec.md`
  assert.deepEqual(classifyChangedPaths(['docs/chad/demo/demo-spec.md']), { source: false, test: false });
  // 구멍 2 — 디렉터리 규칙의 `specs/`. 구멍 1만 고치면 이 경로가 남는다
  assert.deepEqual(classifyChangedPaths(['docs/superpowers/specs/2026-04-23-design.md']), { source: false, test: false });
  // tests/ 아래여도 문서는 테스트 정의가 아니다
  assert.deepEqual(classifyChangedPaths(['tests/fixtures/stock-hooks/README.md']), { source: false, test: false });
  // 설정 파일도 마찬가지 — `test.yml`은 CI 설정이지 테스트가 아니다
  assert.deepEqual(classifyChangedPaths(['.github/workflows/test.yml']), { source: false, test: false });
  // 소스가 함께 바뀌어도 문서는 증거가 되지 않는다 — 이 줄이 무너지면 가드가 다시 죽는다
  assert.deepEqual(
    classifyChangedPaths(['src/app.mjs', 'docs/superpowers/specs/x.md']),
    { source: true, test: false },
  );
});

// 디렉터리 규칙은 basename 규칙보다 **강한** 신호다. 두 규칙에 같은 확장자 조건(코드 화이트리스트)을
// 걸면 `tests/foo.test.mts`·`tests/run-e2e`처럼 목록 밖 테스트가 증거에서 빠져 정직한 작업이
// 차단되고, 워커는 `--force`로 밀게 된다 — 가드가 죽는 것과 같은 결말이다 (codex 리뷰 P2).
test('classifyChangedPaths: tests/ 아래는 확장자가 화이트리스트 밖이어도 테스트다 (산문만 제외)', () => {
  assert.deepEqual(classifyChangedPaths(['tests/helpers/setup.mjs']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['tests/foo.test.mts']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['tests/e2e/login.feature']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['tests/run-e2e']), { source: false, test: true });
  assert.deepEqual(classifyChangedPaths(['tests/fixtures/case.json']), { source: false, test: true });
  // golden 파일 — `txt`를 산문 목록에 넣으면 fixture만 고친 정직한 작업이 차단된다
  assert.deepEqual(classifyChangedPaths(['tests/fixtures/expected.txt']), { source: false, test: true });
  // 반대로 tests/ 밖의 이름 관례는 **약한** 신호라 코드 확장자만 인정한다
  assert.deepEqual(classifyChangedPaths(['src/app.mts', 'src/app.test.mts']), { source: true, test: true });
  assert.deepEqual(classifyChangedPaths(['src/app.cts', 'src/app.test.cts']), { source: true, test: true });
  assert.deepEqual(classifyChangedPaths(['notes-spec.txt']), { source: false, test: false });
});

// dotfile의 **소스** 판정은 이 변경 이전과 동일하다. `dot > slash + 1`은 basename의 *마지막* 점을
// 봤으므로 `.eslintrc.js`는 예전에도 소스였다("숨김 파일은 소스가 아니었다"는 직관은 틀렸다).
// 비직관적이라 리뷰에서 회귀로 오인된 적이 있어 못 박아 둔다.
test('classifyChangedPaths: dotfile의 소스 판정은 변경 전과 동일하다', () => {
  assert.deepEqual(classifyChangedPaths(['.eslintrc.js']), { source: true, test: false });
  assert.deepEqual(classifyChangedPaths(['config/.babelrc.js']), { source: true, test: false });
  assert.deepEqual(classifyChangedPaths(['.prettierrc.mjs']), { source: true, test: false });
  // 점 하나뿐인 dotfile은 확장자가 없다 — 예전에도 지금도 소스가 아니다
  assert.deepEqual(classifyChangedPaths(['.env']), { source: false, test: false });
  assert.deepEqual(classifyChangedPaths(['foo/.env']), { source: false, test: false });
  // 단, `tests/` 아래 dotfile은 도구 설정이라 테스트 증거가 아니다 (이건 이 변경으로 바뀐 것)
  assert.deepEqual(classifyChangedPaths(['tests/.gitignore']), { source: false, test: false });
});

// 산문 판정을 빠져나가는 경로들 — 목록이 md 하나로 줄거나 정규화가 빠지면 여기서 걸린다.
test('classifyChangedPaths: tests/ 아래 산문·설정의 회피 경로도 테스트가 아니다', () => {
  // 산문 목록은 markdown 하나가 아니다
  assert.deepEqual(classifyChangedPaths(['tests/guide.rst']), { source: false, test: false });
  assert.deepEqual(classifyChangedPaths(['tests/notes.org']), { source: false, test: false });
  assert.deepEqual(classifyChangedPaths(['docs/specs/design.typ']), { source: false, test: false });
  // 대문자 확장자
  assert.deepEqual(classifyChangedPaths(['tests/GUIDE.MD']), { source: false, test: false });
  // 끝의 점 — 정규화가 없으면 "확장자 없는 파일"로 보여 산문 판정을 빠져나간다
  assert.deepEqual(classifyChangedPaths(['tests/README.md.']), { source: false, test: false });
  // dotfile은 도구 설정이지 테스트 정의가 아니다
  assert.deepEqual(classifyChangedPaths(['tests/.gitignore']), { source: false, test: false });
  // 소스와 함께 바뀌어도 증거가 되지 않는다 (가드가 통과하면 안 된다)
  assert.deepEqual(classifyChangedPaths(['src/app.ts', 'tests/.gitignore']), { source: true, test: false });
});

// ─── Done evidence: 리뷰 마커 파싱 (순수 함수) ──────────────────────────────

test('parseReviewMarkers: 유효 마커 파싱, 깨진 마커는 무시', () => {
  const artifact = [
    '## Reviews',
    '- 2026-08-20 codex: OK',
    '<!-- harness:review kind=codex scope=worktree tip=abc123 at=2026-08-20T09:00:00Z -->',
    '<!-- harness:review kind=codex-adversarial at="2026-08-21T10:00:00Z" -->',
    '<!-- harness:review kind=codex at=not-a-date -->', // 깨진 at → 무시
    '<!-- harness:review at=2026-08-21T10:00:00Z -->',  // kind 없음 → 무시
  ].join('\n');
  const markers = parseReviewMarkers(artifact);
  assert.equal(markers.length, 2);
  assert.equal(markers[0].kind, 'codex');
  assert.equal(markers[0].scope, 'worktree');
  assert.equal(markers[0].tip, 'abc123');
  assert.equal(markers[0].at, Date.parse('2026-08-20T09:00:00Z'));
  assert.equal(markers[1].kind, 'codex-adversarial'); // 따옴표 값 허용
  assert.equal(markers[1].scope, null);
});

// 리뷰 블록 안 엔진 출력이 인용한 마커는 기록이 아니다 — 열 0 단독 줄이고 열 0 fence 밖인 것만 센다 (ship-review-nudge).
test('parseReviewMarkers: fence·목록·인용·산문에 인용된 마커는 무시하고 뒤의 실제 마커는 센다', () => {
  const m = kind => `<!-- harness:review kind=${kind} scope=diff tip=abc at=2026-12-11T00:00:00Z -->`;
  const artifact = [
    '```text', `S4 pass — ${m('quoted-backtick')}`, '```',
    '~~~', m('quoted-tilde'), '~~~',
    '````text', '```', m('quoted-nested'), '```', '````',
    m('real'),
  ].join('\n');
  assert.deepEqual(parseReviewMarkers(artifact).map(x => x.kind), ['real']);

  const edges = {
    list: ['- ```text', `  S4 ${m('quoted')}`, '  ```', m('real')],
    ordered: ['1. ~~~', `   ${m('quoted')}`, '   ~~~', m('real')],
    quote: ['> ```', `> ${m('quoted')}`, '> ```', m('real')],
    inline: ['```npm test``` 로 확인', m('real')],
    listQuote: ['- > ```', `  > ${m('quoted')}`, '  > ```', m('real')],
    quoteList: ['> - ```', `>   ${m('quoted')}`, '>   ```', m('real')],
    // 최상위 fence 는 3칸까지 들여쓴 줄만 닫는다.
    indentedBody: ['```text', '    ```', m('quoted'), '```', m('real')],
    tabBody: ['```text', '\t```', m('quoted'), '```', m('real')],
    closeIndent3: ['```text', m('quoted'), '   ```', m('real')],
    // 닫는 줄을 잊은 인용·목록 fence 뒤 실제 마커를 숨기지 않는다.
    quoteEnds: ['> ```', `> ${m('quoted')}`, m('real')],
    listEnds: ['- ```', `  ${m('quoted')}`, m('real')],
    listBodyDeeper: ['- ```', '      ```', `  ${m('quoted')}`, '  ```', m('real')],
    // 본문의 `> ``` ` 는 닫는 줄이 아니다 (claude shipcheck S1 — 회귀였다).
    quoteLineInBody: ['```text', '> ```', m('quoted'), '```', m('real')],
    nestedQuote: ['> ```', '> > ```', `> ${m('quoted')}`, '> ```', m('real')],
    // fence 밖이어도 열 0 단독 줄이 아니면 인용이다.
    prose: [`근거: ${m('quoted')}`, `| S4 | \`${m('quoted')}\` |`, `${m('quoted')} 참고`, m('real')],
  };
  for (const [name, lines] of Object.entries(edges)) {
    assert.deepEqual(parseReviewMarkers(lines.join('\n')).map(x => x.kind), ['real'], name);
    // CRLF 작업 트리에서도 같은 판정.
    assert.deepEqual(parseReviewMarkers(lines.join('\r\n')).map(x => x.kind), ['real'], `${name} (CRLF)`);
  }
});

test('parseReviewMarkers: 비-ISO8601 at은 무시 — Date.parse의 관대한 파싱 차단 (codex 리뷰 P2)', () => {
  // '9999'는 Date.parse로는 유효한 미래 시각이라 영구히 신선한 가짜 증거가 된다
  const artifact = '<!-- harness:review kind=codex at=9999 -->';
  assert.equal(parseReviewMarkers(artifact).length, 0);
});

// ─── Done evidence: 가드 통합 ───────────────────────────────────────────────

// makeGitFixture 위에 spec/추가 파일을 얹는 헬퍼. 커밋까지 마쳐 dirty 차단을 배제한다.
const ago = (ms) => new Date(Date.now() - ms).toISOString();

// 판정 창(evidence window)의 기준은 meta.firstActivatedAt이다. 새 하네스가 만든 task는
// 이 필드를 갖는다 — 기본값은 switchedAt과 같은 시각이라 기존 케이스의 판정이 변하지 않는다.
//   firstActivatedAt: null  → 필드 없는 구 task 재현(시각 비교 포기 경로)
//   switchedAt              → 재활성화 시각(가드가 더 이상 보지 않아야 하는 값)
//   commitDate              → 커밋을 백데이트해 "작업은 재활성화 이전에 끝났다"를 재현
async function makeEvidenceFixture({ spec, files = {}, firstActivatedAt, reopenedAt, switchedAt, commitDate, metaExtra = {} } = {}) {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] done\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과\n',
  });
  if (spec !== undefined) await writeFile(join(taskDir, 'demo-spec.md'), spec);
  const first = firstActivatedAt === undefined ? ago(60_000) : firstActivatedAt;
  await writeFile(join(taskDir, 'demo-meta.json'), JSON.stringify({
    user: 'tester', task: 'demo', created: '2026-08-25',
    ...(first === null ? {} : { firstActivatedAt: first }),
    ...(reopenedAt === undefined ? {} : { reopenedAt }),
    status: 'open', closedAt: null,
    ...metaExtra,
  }, null, 2) + '\n');
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    await mkdir(join(abs, '..'), { recursive: true });
    await writeFile(abs, content);
  }
  await pexec('git', ['-C', dir, 'init', '-q']);
  await pexec('git', ['-C', dir, 'config', 'user.email', 'demo@test.io']);
  await pexec('git', ['-C', dir, 'config', 'user.name', 'demo']);
  const activePath = join(dir, '.harness/active.json');
  const active = JSON.parse(await readFile(activePath, 'utf8'));
  active.switchedAt = switchedAt ?? ago(60_000);
  await writeFile(activePath, JSON.stringify(active));
  await pexec('git', ['-C', dir, 'add', '-A']);
  // 커밋 이후에는 active.json/meta.json을 못 고친다 — dirty-tree 가드에 걸린다.
  // 시각 차이는 항상 분 단위 이상으로 둔다: `--since` 경계는 초 단위 동등에서 git 버전마다 다르다.
  const env = commitDate
    ? { ...process.env, GIT_AUTHOR_DATE: commitDate, GIT_COMMITTER_DATE: commitDate }
    : process.env;
  await pexec('git', ['-C', dir, 'commit', '-q', '-m', 'work'], { env });
  return { dir, taskDir };
}

async function runDoneCapture(dir, flags = {}) {
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags });
    return { logs, exitCode: process.exitCode };
  } finally {
    restore();
    process.exitCode = prevExit;
  }
}

// tests 가드는 옵트인이다(기본 optional, 2026-11-02 D11 정정) — 가드 자체를 검증하는 케이스는 required를 선언한다.
const TESTS_REQUIRED_SPEC = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "tests": "required" }\n```\n';

// 보장 범위 줄은 이번 실행에서 실제로 돈 가드만 "확인"에 둔다 — 꺼진 가드를 확인했다고 적으면 이 줄 자체가 오신호다.
test('describeDoneScope: 기본값이면 증거 3종을 선언값과 함께 확인 안 함에 둔다', () => {
  const line = describeDoneScope({ evidence: { ...DONE_EVIDENCE_DEFAULT }, isGitRepo: true, windowKnown: true });
  assert.equal(line, '보장 범위 — 확인: plan 체크박스 · artifact 작성 · 미커밋 변경 · task 이후 커밋'
    + ' | 확인 안 함: 테스트 파일 변경(tests: optional) · 리뷰 실행 기록(review: optional) · 검증 리뷰 기록(verify: optional) · 테스트 실행 결과·리뷰 내용'
    + ' | 정보: 리뷰 증거 없음 · 커밋 게이트 .harness/gates.json 없음');
});

test('describeDoneScope: required 선언은 확인에 오지만 실행 결과는 언제나 확인 안 함이다', () => {
  const line = describeDoneScope({ evidence: { tests: 'required', review: 'required', verify: 'optional' }, isGitRepo: true, windowKnown: true });
  const [checked, unchecked] = line.split(' | ');
  assert.match(checked, /테스트 파일 변경/);
  assert.match(checked, /리뷰 실행 기록/);
  assert.match(unchecked, /검증 리뷰 기록\(verify: optional\)/);
  assert.match(unchecked, /테스트 실행 결과·리뷰 내용/);
});

test('describeDoneScope: 판정 창이 없으면 tests: required여도 테스트 가드를 확인했다고 적지 않는다', () => {
  const line = describeDoneScope({ evidence: { tests: 'required', review: 'optional', verify: 'optional' }, isGitRepo: true, windowKnown: false });
  const [checked, unchecked] = line.split(' | ');
  assert.doesNotMatch(checked, /테스트 파일 변경|task 이후 커밋/);
  assert.match(unchecked, /커밋·테스트 시각 가드\(판정 창 없음\)/);
});

test('describeDoneScope: git 저장소가 아니면 git 신호를 확인 안 함에 둔다', () => {
  const line = describeDoneScope({ evidence: { ...DONE_EVIDENCE_DEFAULT }, isGitRepo: false, windowKnown: true });
  const [checked, unchecked] = line.split(' | ');
  assert.doesNotMatch(checked, /미커밋 변경|task 이후 커밋/);
  assert.match(unchecked, /git 신호\(저장소 아님\)/);
});

test('done 통과 출력: done: 다음 줄에 spec 선언을 반영한 보장 범위를 찍는다', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'src/app.mjs': 'export const x = 1;\n', 'tests/app.test.mjs': 'import "node:test";\n' } });
  try {
    const { logs } = await runDoneCapture(dir);
    const i = logs.findIndex(l => l.startsWith('done:'));
    assert.ok(i >= 0, `proceeds: ${JSON.stringify(logs)}`);
    assert.match(logs[i + 1], /^보장 범위 — 확인: .*테스트 파일 변경.* \| 확인 안 함: .*review: optional/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

for (const [hasReview, hasGates, expected] of [
  [false, false, '정보: 리뷰 증거 없음 · 커밋 게이트 .harness/gates.json 없음'],
  [false, true, '정보: 리뷰 증거 없음 · 커밋 게이트 .harness/gates.json 있음'],
  [true, false, '정보: 리뷰 증거 있음 · 커밋 게이트 .harness/gates.json 없음'],
  [true, true, '정보: 리뷰 증거 있음 · 커밋 게이트 .harness/gates.json 있음'],
]) {
  test(`done 통과 출력: ${expected} — optional이어도 기간 내 증거·설정 존재를 표시`, async () => {
    const stale = '2026-08-25T00:00:00Z';
    const fresh = '2026-08-26T00:00:00Z';
    const markerAt = hasReview && !hasGates ? fresh : stale;
    const { dir, taskDir } = await makeFixture({
      plan: '# demo — Plan\n- [x] 완료\n',
      artifact: `# 결과\n<!-- harness:review kind=codex at=${markerAt} -->\n`,
    });
    try {
      await writeFile(join(taskDir, 'demo-meta.json'), JSON.stringify({
        user: 'tester', task: 'demo', status: 'open',
        firstActivatedAt: '2026-08-24T00:00:00Z', reopenedAt: fresh,
        reviews: [{ kind: 'codex', at: hasReview && hasGates ? fresh : stale }],
      }));
      // 존재만 표시한다 — 설정 내용 검증·명령 실행은 done의 보장 범위 밖이다.
      if (hasGates) await writeFile(join(dir, '.harness/gates.json'), 'not JSON');
      const { logs, exitCode } = await runDoneCapture(dir);
      assert.equal(exitCode ?? 0, 0, '정보 때문에 차단하지 않는다');
      const i = logs.findIndex(l => l.startsWith('done:'));
      assert.ok(i >= 0, `proceeds: ${JSON.stringify(logs)}`);
      assert.equal(logs[i + 1].split(' | ').at(-1), expected);
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
}

test('spec 미선언 + 소스만 변경 → 통과 (tests 기본 optional)', async () => {
  const { dir } = await makeEvidenceFixture({ files: { 'src/app.mjs': 'export const x = 1;\n' } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — default does not check tests');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), 'guard not triggered');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('spec 미선언 + 기존 테스트 삭제 → 통과 (삭제 가드도 required에서만)', async () => {
  const { dir } = await makeEvidenceFixture({
    files: { 'src/app.mjs': 'export const x = 1;\n', 'tests/app.test.mjs': 'import "node:test";\n' },
    commitDate: new Date(Date.now() - 10 * 60_000).toISOString(),
  });
  try {
    await pexec('git', ['-C', dir, 'rm', '-q', 'tests/app.test.mjs']);
    await pexec('git', ['-C', dir, 'commit', '-q', '-m', 'in-window']);
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('기존 테스트 파일이 삭제됨')), 'deletion guard not triggered');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('소스 변경 + 테스트 미변경 → 차단 (tests: required)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'src/app.mjs': 'export const x = 1;\n' } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), 'flags missing tests');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 이 리포의 모든 task는 자기 `<name>-spec.md`를 커밋한다. 그 basename이 테스트 파일로
// 오분류되면 소스만 바꾸고 테스트를 한 줄도 안 써도 가드가 통과한다 — 가드가 이름만 남는다.
test('소스 변경 + 자기 spec.md만 동반 → 여전히 차단 (spec.md는 테스트 증거가 아니다)', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: '# demo — Spec\n\n## 목적 / 요구사항\n- 데모\n\n## Done evidence\n\n```json\n{ "version": 1, "tests": "required" }\n```\n',
    files: { 'src/app.mjs': 'export const x = 1;\n' },
  });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — spec.md is not a test file');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), 'flags missing tests');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 구멍 2 — 디렉터리 이름이 `specs/`인 문서. spec.md 규칙만 고치면 이 경로로 같은 오탐이 남는다.
test('소스 변경 + specs/ 하위 문서만 동반 → 여전히 차단 (디렉터리 이름은 테스트 증거가 아니다)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: {
    'src/app.mjs': 'export const x = 1;\n',
    'docs/superpowers/specs/2026-04-23-design.md': '# design\n',
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — a doc under specs/ is not a test file');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), 'flags missing tests');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// codex 리뷰 P2 회귀 그물 — 화이트리스트 밖 확장자로 쓴 테스트도 증거로 인정되어야 한다.
// 이게 깨지면 가드가 정직한 작업을 막고 `--force`를 표준 절차로 만든다.
test('소스 변경 + tests/ 하위 비화이트리스트 확장자 테스트 → 통과', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: {
    'src/app.ts': 'export const x = 1;\n',
    'tests/app.test.mts': 'import "node:test";\n',
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), 'no false positive');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('소스 변경 + 테스트 동반 → 통과', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: {
    'src/app.mjs': 'export const x = 1;\n',
    'tests/app.test.mjs': 'import "node:test";\n',
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), 'no false positive');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 테스트 삭제는 "창 이전부터 있던 파일"이어야 재현된다 — 픽스처 커밋을 창 이전으로 백데이트하고
// 그 위에 창 안 커밋을 쌓는다. move는 `git mv`라 이름 변경으로 기록된다.
const BEFORE_WINDOW = () => ago(10 * 60_000);

async function commitInWindow(dir, { files = {}, remove = [], move = [] } = {}) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    await mkdir(join(abs, '..'), { recursive: true });
    await writeFile(abs, content);
  }
  for (const rel of remove) await pexec('git', ['-C', dir, 'rm', '-q', rel]);
  for (const [from, to] of move) {
    await mkdir(join(dir, to, '..'), { recursive: true });
    await pexec('git', ['-C', dir, 'mv', from, to]);
  }
  await pexec('git', ['-C', dir, 'add', '-A']);
  await pexec('git', ['-C', dir, 'commit', '-q', '-m', 'in-window']);
}

const PRE_EXISTING = { 'src/app.mjs': 'export const x = 1;\n', 'tests/app.test.mjs': 'import "node:test";\n' };

// 회귀(2026-10-17): `--name-only`는 삭제된 경로도 그대로 내놓아, 실패하던 테스트를 지운 커밋이 테스트 증거로 세어졌다.
test('소스 변경 + 기존 테스트 파일 삭제 → 차단 (삭제는 테스트 증거가 아니다)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: PRE_EXISTING, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n' }, remove: ['tests/app.test.mjs'] });
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), '남은 테스트 증거가 없다');
    assert.ok(logs.some(l => l.includes('기존 테스트 파일이 삭제됨') && l.includes('tests/app.test.mjs')), '삭제를 이름으로 알린다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('테스트를 고친 뒤 다음 커밋에서 삭제 → 차단 (경로별 최종 상태로 판정)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: PRE_EXISTING, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n', 'tests/app.test.mjs': 'import "node:test"; // edited\n' } });
    await commitInWindow(dir, { remove: ['tests/app.test.mjs'] });
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, '중간 커밋의 수정이 증거로 남으면 안 된다');
    assert.ok(logs.some(l => l.includes('기존 테스트 파일이 삭제됨')), 'flags deletion');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 새 테스트의 내용은 지운 파일과 달라야 한다 — 같으면 `-M`이 이름 변경으로 짝짓는다(그건 아래 이름 변경 케이스다).
test('기존 테스트 삭제 + 다른 테스트 추가 → 삭제만으로 차단', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: PRE_EXISTING, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, {
      files: { 'src/app.mjs': 'export const x = 2;\n', 'tests/other.test.mjs': 'import { test } from "node:test";\ntest("other", () => {});\n' },
      remove: ['tests/app.test.mjs'],
    });
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), '추가된 테스트는 증거다');
    assert.ok(logs.some(l => l.includes('기존 테스트 파일이 삭제됨') && l.includes('tests/app.test.mjs')), 'flags deletion');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('테스트 파일 이름 변경 + 소스 변경 → 통과 (이름 변경은 삭제가 아니다)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: PRE_EXISTING, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n' }, move: [['tests/app.test.mjs', 'tests/unit/app.test.mjs']] });
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('기존 테스트 파일이 삭제됨')), 'no false positive');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('창 안에서 만들고 지운 테스트는 삭제로 세지 않는다', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'src/app.mjs': 'export const x = 1;\n' }, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n', 'tests/scratch.test.mjs': 'import "node:test";\n' } });
    await commitInWindow(dir, { files: { 'tests/app.test.mjs': 'import "node:test";\n' }, remove: ['tests/scratch.test.mjs'] });
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('기존 테스트 파일이 삭제됨')), 'no false positive');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// codex 리뷰 P2(2026-10-17) — 이름 변경은 출신을 물려준다. 새 경로를 "기존 파일"로 보면 정직한 정리가 막힌다.
test('창 안에서 만들고 옮긴 뒤 지운 테스트도 삭제로 세지 않는다', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'src/app.mjs': 'export const x = 1;\n' }, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n', 'tests/scratch.test.mjs': 'import "node:test";\n' } });
    await commitInWindow(dir, { move: [['tests/scratch.test.mjs', 'tests/unit/scratch.test.mjs']] });
    await commitInWindow(dir, { files: { 'tests/app.test.mjs': 'import { test } from "node:test";\ntest("app", () => {});\n' }, remove: ['tests/unit/scratch.test.mjs'] });
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('기존 테스트 파일이 삭제됨')), 'no false positive');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// codex 재검 P2(2026-10-17) — 출신을 경로 이름으로 보면, 창 안에서 만들고 지운 이름을 기존 테스트가 이어받아 지워질 때 놓친다.
test('기존 테스트가 창 안에서 지운 이름으로 옮겨진 뒤 삭제 → 차단 (출신은 내용을 따라간다)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: PRE_EXISTING, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { files: { 'src/app.mjs': 'export const x = 2;\n', 'tests/tmp.test.mjs': 'import { test } from "node:test";\ntest("tmp", () => {});\n' } });
    await commitInWindow(dir, { remove: ['tests/tmp.test.mjs'] });
    await commitInWindow(dir, { move: [['tests/app.test.mjs', 'tests/tmp.test.mjs']] });
    await commitInWindow(dir, { files: { 'tests/other.test.mjs': 'import { test } from "node:test";\ntest("other", () => { /* different */ });\n' }, remove: ['tests/tmp.test.mjs'] });
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('기존 테스트 파일이 삭제됨') && l.includes('tests/app.test.mjs')), '옮겨 간 기존 테스트의 삭제를 원래 이름으로 알린다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// codex 리뷰 P2(2026-10-17) — 삭제를 테스트 증거에서 뺄 때 소스 판정까지 빼면 "소스만 지운 task"의 테스트 요구가 사라진다.
test('소스 파일만 삭제 → 종전대로 테스트 변경을 요구한다', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'src/app.mjs': 'export const x = 1;\n', 'src/old.mjs': 'export const y = 1;\n' }, commitDate: BEFORE_WINDOW() });
  try {
    await commitInWindow(dir, { remove: ['src/old.mjs'] });
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), '소스 삭제도 소스 변경이다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('문서만 변경된 task는 테스트 체크 미발동', async () => {
  const { dir } = await makeEvidenceFixture({ spec: TESTS_REQUIRED_SPEC, files: { 'docs/note.md': '# note\n' } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — no source change');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), 'check not triggered');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('spec이 tests: optional 선언 → 소스만 바뀌어도 통과', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "tests": "optional" }\n```\n';
  const { dir } = await makeEvidenceFixture({ spec, files: { 'src/app.mjs': 'export const x = 1;\n' } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — declared optional');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// skip은 optional 도입 전의 선언이다 — 같은 뜻으로 계속 받아야 기존 spec이 invalid가 되지 않는다.
test('spec이 tests: skip 선언 → 소스만 바뀌어도 통과', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "tests": "skip" }\n```\n';
  const { dir } = await makeEvidenceFixture({ spec, files: { 'src/app.mjs': 'export const x = 1;\n' } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — declared skip');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review: required + 마커 없음 → 차단', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';
  const { dir } = await makeEvidenceFixture({ spec });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('리뷰 마커가 artifact에 없음')), 'flags missing review');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review: required + task 기간 내 마커 → 통과', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';
  // 마커는 fixture 커밋 전에 artifact에 넣는다 — 커밋 후 수정하면 dirty-tree 가드에 걸린다.
  const marker = `<!-- harness:review kind=codex scope=worktree tip=none at=${new Date().toISOString()} -->`;
  const { dir } = await makeEvidenceFixture({ spec, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — fresh marker found');
    assert.ok(!logs.some(l => l.includes('리뷰 마커')), 'no review issue');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review: required + fence 안에 인용된 마커뿐 → 차단 (codex 2차 P2)', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';
  const marker = `<!-- harness:review kind=codex scope=worktree tip=none at=${new Date().toISOString()} -->`;
  const { dir } = await makeEvidenceFixture({ spec, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n\`\`\`text\nS4 pass — ${marker}\n\`\`\`\n`,
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('리뷰 마커가 artifact에 없음')), 'quoted marker is not evidence');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('이전 task 기간의 마커(at < 판정 창 시작)는 무효 → 차단', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';
  const stale = new Date(Date.now() - 3_600_000).toISOString(); // switchedAt(-60s)보다 과거
  const { dir } = await makeEvidenceFixture({ spec, files: {
    'docs/tester/demo/demo-artifact.md':
      taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${stale} -->\n`,
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — marker predates this task');
    assert.ok(logs.some(l => l.includes('리뷰 마커가 artifact에 없음')), 'stale marker rejected');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const REVIEW_ONLY_SPEC =
  '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';

// 이 task(done-guard-window)의 핵심 재현. `done`은 활성 task만 대상이라 끝난 task를 닫으려면
// 재활성화해야 하는데, 그 재활성화가 switchedAt을 현재 시각으로 밀어 원래 창의 증거를 밖으로 냈다.
// 판정 창이 firstActivatedAt 기준이면 재활성화는 창을 건드리지 못한다.
test('재활성화해도 원래 작업 구간의 증거가 인정된다 (창 = firstActivatedAt)', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: ago(2 * 3_600_000), // task 작업 시작: 2시간 전
    switchedAt: ago(60_000),              // 종결하려고 방금 재활성화
    commitDate: ago(90 * 60_000),         // 실제 작업 커밋: 재활성화 이전
    files: {
      'docs/tester/demo/demo-artifact.md':
        taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(80 * 60_000)} -->\n`,
    },
  });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — 재활성화가 증거를 무효화하지 않는다');
    assert.ok(!logs.some(l => l.includes('리뷰 마커')), '리뷰 마커 오탐 없음');
    assert.ok(!logs.some(l => l.includes('커밋이 0개')), '커밋 0개 오탐 없음');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 창을 넓힌 대가로 진짜 누락까지 통과시키면 실패다(spec 요구사항 2). 아래 두 개가 그 그물이다.
test('창이 넓어져도 창 안에 리뷰 마커가 없으면 여전히 차단', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: ago(2 * 3_600_000),
  });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('리뷰 마커가 artifact에 없음')), '리뷰 누락은 계속 잡는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('창이 넓어져도 창 안에 테스트 변경이 없으면 여전히 차단', async () => {
  // 가드를 켜려면 spec이 필요하다 — `demo-spec.md`는 더 이상 테스트 증거로 오분류되지 않는다(위 spec.md 케이스).
  const { dir } = await makeEvidenceFixture({
    spec: TESTS_REQUIRED_SPEC,
    firstActivatedAt: ago(2 * 3_600_000),
    files: { 'src/app.mjs': 'export const x = 1;\n' },
  });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('테스트 파일 변경이 없음')), '테스트 누락은 계속 잡는다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 완료가 만료되고(reopen) 다시 작업이 시작되면, 새 라운드의 완료는 **새 증거**로 판정해야 한다.
// 옛 firstActivatedAt을 그대로 창으로 쓰면 `git log --since`가 지난 라운드까지 훑어
// "커밋 0개" 가드가 사실상 통과 전용이 된다.
test('reopen된 task의 창은 reopenedAt에서 시작한다 — 만료 이전 커밋은 증거가 아니다', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: ago(4 * 3_600_000), // 첫 라운드 시작: 4시간 전
    reopenedAt: ago(30 * 60_000),         // 완료 만료(재개): 30분 전
    switchedAt: ago(30 * 60_000),
    commitDate: ago(2 * 3_600_000),       // 커밋은 지난 라운드의 것
  });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('커밋이 0개')),
      `만료 이전 커밋을 새 라운드의 증거로 세면 안 된다: ${JSON.stringify(logs)}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reopen 이후의 커밋은 새 라운드의 증거로 인정된다', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: ago(4 * 3_600_000),
    reopenedAt: ago(60 * 60_000),   // 만료: 1시간 전
    switchedAt: ago(60 * 60_000),
    commitDate: ago(30 * 60_000),   // 커밋: 만료 이후
    files: {
      'docs/tester/demo/demo-artifact.md':
        taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(20 * 60_000)} -->\n`,
    },
  });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), `proceeds: ${JSON.stringify(logs)}`);
    assert.ok(!logs.some(l => l.includes('커밋이 0개')), '만료 이후 커밋은 증거다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 하위 호환: firstActivatedAt이 없는 기존 task는 창을 모른다. 다른 시각으로 대체하지 않고
// 시각 비교 자체를 포기한다(구 active.json에 switchedAt이 없을 때와 같은 degrade).
test('구 task(firstActivatedAt 없음) → 리뷰 마커는 존재만 확인', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: null,
    files: {
      'docs/tester/demo/demo-artifact.md':
        taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(30 * 86_400_000)} -->\n`,
    },
  });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — 창을 모르면 시각 비교를 포기한다');
    assert.ok(!logs.some(l => l.includes('리뷰 마커')), '옛 마커라도 존재하면 통과');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('구 task(firstActivatedAt 없음) → 시각 기반 git 가드는 건너뜀', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: TESTS_REQUIRED_SPEC,
    firstActivatedAt: null,
    files: { 'src/app.mjs': 'export const x = 1;\n' },
  });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — 구 task를 차단하지 않는다');
    assert.ok(!logs.some(l => l.includes('테스트 파일 변경이 없음')), '테스트 가드 건너뜀');
    assert.ok(!logs.some(l => l.includes('커밋이 0개')), '커밋 가드 건너뜀');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// `Date.parse('9999')`는 9999년으로, `'1'`은 2000-12-31로 성공한다. 형태 검사 없이 받으면
// 깨진 값이 degrade가 아니라 미래/과거로 어긋난 창이 된다 — 전자는 모든 커밋을 창 밖으로
// 밀어 전면 오탐, 후자는 리포 전체 이력을 창에 넣어 가드를 무력화한다.
test('firstActivatedAt이 ISO8601이 아니면 창으로 쓰지 않고 degrade한다', async () => {
  for (const bogus of ['9999', '1', 'yesterday']) {
    const { dir } = await makeEvidenceFixture({
      spec: REVIEW_ONLY_SPEC,
      firstActivatedAt: bogus,
      files: {
        'docs/tester/demo/demo-artifact.md':
          taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(30 * 86_400_000)} -->\n`,
      },
    });
    try {
      const { logs } = await runDoneCapture(dir);
      assert.ok(logs.some(l => l.startsWith('done:')), `proceeds — ${bogus}는 창이 될 수 없다`);
      assert.ok(!logs.some(l => l.includes('커밋이 0개')), `${bogus}가 미래 창으로 해석되지 않는다`);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

// 창 시작점이 깨졌을 때의 규칙: **더 넓지만 유효한 창으로 내려가고, 창을 아예 버리지 않는다.**
// 창이 null이면 리뷰 마커의 신선도 검사도 커밋·테스트 시각 가드도 전부 건너뛴다(fail-open) —
// 손상된 기계 상태가 가드를 무력화하면 안 된다. 유효한 firstActivatedAt이 남아 있으면 그것이
// 가장 약하지만 여전히 진짜인 창이다. (2026-09-06 Codex 리뷰 P2)
test('reopenedAt이 깨졌으면 firstActivatedAt 창으로 내려간다 (fail-open 금지)', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: ago(4 * 3_600_000),
    reopenedAt: 'not-a-date',
    switchedAt: ago(30 * 60_000),
    commitDate: ago(2 * 3_600_000),
    files: {
      // 리뷰 마커는 30일 전 — firstActivatedAt 창(4시간) 밖이다.
      'docs/tester/demo/demo-artifact.md':
        taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(30 * 86_400_000)} -->\n`,
    },
  });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — 창을 버리면 이 낡은 마커가 통과한다');
    assert.ok(logs.some(l => l.includes('리뷰 마커')), `창 밖 마커를 계속 잡아야 한다: ${JSON.stringify(logs)}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// 내려갈 창조차 없을 때만 시각 비교를 포기한다 — 그 경우는 구 task와 구분되지 않는다.
test('reopenedAt·firstActivatedAt 둘 다 깨졌으면 그때 비로소 degrade한다', async () => {
  const { dir } = await makeEvidenceFixture({
    spec: REVIEW_ONLY_SPEC,
    firstActivatedAt: 'also-not-a-date',
    reopenedAt: 'not-a-date',
    switchedAt: ago(30 * 60_000),
    commitDate: ago(2 * 3_600_000),
    files: {
      'docs/tester/demo/demo-artifact.md':
        taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${ago(30 * 86_400_000)} -->\n`,
    },
  });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), `proceeds — 유효한 창이 하나도 없으면 시각 비교를 포기한다: ${JSON.stringify(logs)}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// ─── Done evidence: verify (검증 프레이밍 kind allowlist) — D6 4단계 ─────────

const VERIFY_SPEC =
  '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "verify": "required", "tests": "skip" }\n```\n';

// verify의 존재 이유: 일반 리뷰를 검증으로 오인 기록하는 것을 막는다. kind 비대조인
// review와 달리, 접미사 allowlist에 없는 마커는 있어도 증거가 아니다.
test('verify: required + 일반 리뷰 마커만 → 차단 (검증 프레이밍 kind가 아니다)', async () => {
  const { dir } = await makeEvidenceFixture({ spec: VERIFY_SPEC, files: {
    'docs/tester/demo/demo-artifact.md':
      taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${new Date().toISOString()} -->\n`,
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — plain review marker is not verify evidence');
    assert.ok(logs.some(l => l.includes('검증 마커가 artifact에 없음')), 'flags missing verify');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('verify: required + 창 내 검증 프레이밍 마커 → 통과 (allowlist 전 접미사)', async () => {
  for (const suffix of VERIFY_KIND_SUFFIXES) {
    const marker = `<!-- harness:review kind=codex-${suffix} scope=worktree tip=none at=${new Date().toISOString()} -->`;
    const { dir } = await makeEvidenceFixture({ spec: VERIFY_SPEC, files: {
      'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
    } });
    try {
      const { logs } = await runDoneCapture(dir);
      assert.ok(logs.some(l => l.startsWith('done:')), `proceeds — -${suffix} 마커 인정`);
      assert.ok(!logs.some(l => l.includes('검증 마커')), `-${suffix}: no verify issue`);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
});

// 검증 마커도 리뷰 마커다(parseReviewMarkers가 모두 돌려준다) — 역만 성립하지 않는다.
test('verify 마커 하나가 review+verify 동시 required를 만족한다', async () => {
  const both =
    '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "verify": "required", "tests": "skip" }\n```\n';
  const marker = `<!-- harness:review kind=codex-adversarial at=${new Date().toISOString()} -->`;
  const { dir } = await makeEvidenceFixture({ spec: both, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — one verify marker satisfies both');
    assert.ok(!logs.some(l => l.includes('리뷰 마커')) && !logs.some(l => l.includes('검증 마커')), 'no issue');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('창 밖(이전 task 기간)의 검증 마커는 무효 → 차단', async () => {
  const stale = new Date(Date.now() - 3_600_000).toISOString();
  const { dir } = await makeEvidenceFixture({ spec: VERIFY_SPEC, files: {
    'docs/tester/demo/demo-artifact.md':
      taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex-adversarial at=${stale} -->\n`,
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — verify marker predates this task');
    assert.ok(logs.some(l => l.includes('검증 마커가 artifact에 없음')), 'stale verify marker rejected');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// verify 기본값은 optional — 미선언 task에 검증을 강제하면 --force 훈련이 된다(review와 같은 근거).
test('verify 미선언(기본 optional) → 검증 마커 없어도 미검사', async () => {
  const { dir } = await makeEvidenceFixture({ spec: REVIEW_ONLY_SPEC, files: {
    'docs/tester/demo/demo-artifact.md':
      taskArtifactTemplate('demo') + `\n- 실제 결과\n\n<!-- harness:review kind=codex at=${new Date().toISOString()} -->\n`,
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('검증 마커')), 'verify check not triggered');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// allowlist의 정본은 commands/harness-review.md 5단계 열거다(마커 계약 문서). src 상수가
// 문서와 어긋나면 가드가 문서에 없는 계약을 강제하거나 문서의 계약을 놓친다 — 양방향 대조.
// ─── CLI 소유 리뷰 증거 (meta.reviews) ─────────────────────────────────────
// meta 에 `reviews` 키가 있으면 verify 는 그 배열만 센다 — 손으로 쓴 artifact 마커는 증거가 아니다.
// 키가 없는 구 task 는 종전대로 마커로 판정한다(위 verify 테스트들이 그 경로를 고정한다).

const CLI_VERIFY_SPEC = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "verify": "required", "tests": "skip" }\n```\n';
const CLI_REVIEW_SPEC = '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "review": "required", "tests": "skip" }\n```\n';

test('CLI 소유 meta(reviews: []) + 손으로 쓴 verify 마커만 → 차단', async () => {
  const marker = `<!-- harness:review kind=codex-adversarial scope=worktree tip=none at=${new Date().toISOString()} -->`;
  const { dir } = await makeEvidenceFixture({ spec: CLI_VERIFY_SPEC, metaExtra: { reviews: [] }, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
  } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks — 마커는 CLI 소유 task 의 verify 증거가 아니다');
    assert.ok(logs.some(l => l.includes('검증 항목이 meta.reviews에 없음')), '안내가 CLI 경로를 가리킨다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('CLI 소유 meta + 창 내 verify 항목 → 통과', async () => {
  const entry = { kind: 'custom-adversarial', engine: 'custom', scope: 'worktree', tip: 'none', at: new Date().toISOString(), exitCode: 0, outputBytes: 10 };
  const { dir } = await makeEvidenceFixture({ spec: CLI_VERIFY_SPEC, metaExtra: { reviews: [entry] } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds');
    assert.ok(!logs.some(l => l.includes('검증 항목')) && !logs.some(l => l.includes('검증 마커')));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('CLI 소유 meta: 창 밖 verify 항목·일반 review 항목·깨진 항목은 verify 증거가 아니다', async () => {
  const old = new Date(Date.now() - 3_600_000).toISOString(); // firstActivatedAt(60s 전)보다 앞
  const reviews = [
    { kind: 'codex-adversarial', at: old },                  // 창 밖
    { kind: 'codex', at: new Date().toISOString() },          // 프레이밍 아님
    { kind: 'codex-adversarial', at: 'yesterday' },           // 비ISO → 무시
    { at: new Date().toISOString() },                         // kind 없음 → 무시
    { kind: 'codex-adversarial', at: new Date().toISOString(), exitCode: 1 }, // 실패 실행 → 무시 (리뷰 P3)
  ];
  const { dir } = await makeEvidenceFixture({ spec: CLI_VERIFY_SPEC, metaExtra: { reviews } });
  try {
    const { exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('reviews 키 없는 구 meta 는 종전대로 artifact 의 verify 마커로 통과한다 (회귀 없음)', async () => {
  const marker = `<!-- harness:review kind=codex-adversarial scope=worktree tip=none at=${new Date().toISOString()} -->`;
  const { dir } = await makeEvidenceFixture({ spec: CLI_VERIFY_SPEC, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
  } });
  try {
    const { logs } = await runDoneCapture(dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'legacy path still passes');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('review: required 는 meta.reviews 항목만으로도, artifact 마커만으로도 통과한다', async () => {
  const entry = { kind: 'claude', engine: 'claude', scope: 'worktree', tip: 'none', at: new Date().toISOString(), exitCode: 0, outputBytes: 10 };
  const a = await makeEvidenceFixture({ spec: CLI_REVIEW_SPEC, metaExtra: { reviews: [entry] } });
  const marker = `<!-- harness:review kind=claude scope=worktree tip=none at=${new Date().toISOString()} -->`;
  const b = await makeEvidenceFixture({ spec: CLI_REVIEW_SPEC, metaExtra: { reviews: [] }, files: {
    'docs/tester/demo/demo-artifact.md': taskArtifactTemplate('demo') + `\n- 실제 결과\n\n${marker}\n`,
  } });
  try {
    assert.ok((await runDoneCapture(a.dir)).logs.some(l => l.startsWith('done:')), 'meta 항목으로 통과');
    assert.ok((await runDoneCapture(b.dir)).logs.some(l => l.startsWith('done:')), 'CLI 소유 task 라도 review 는 마커를 인정');
  } finally {
    await rm(a.dir, { recursive: true, force: true });
    await rm(b.dir, { recursive: true, force: true });
  }
});

test('parseMetaReviews: 정규화와 깨진 항목 무시', () => {
  const at = '2026-09-10T00:00:00.000Z';
  assert.deepEqual(parseMetaReviews([{ kind: 'codex', at, scope: 'diff', tip: 'abc' }, { kind: '', at }, { kind: 'x', at: '9999' }, null, 'str']),
    [{ kind: 'codex', at: Date.parse(at), scope: 'diff', tip: 'abc' }]);
  assert.deepEqual(parseMetaReviews(undefined), []);
  assert.deepEqual(parseMetaReviews([{ kind: 'codex-adversarial', at, exitCode: 2 }]), [], 'exitCode ≠ 0 은 증거가 아니다');
  // 문자열이 아닌 at 은 깨진 항목이다 — toString 을 가린 객체는 던지지 않고, 배열은 시각으로 통과하지 않는다 (codex P2).
  const odd = JSON.parse(`[{"kind":"codex","at":{"toString":1}},{"kind":"codex","at":["${at}"]},{"kind":"codex","at":5}]`);
  assert.deepEqual(parseMetaReviews(odd), []);
  assert.deepEqual(evidenceWindowStart(JSON.parse(`{"reopenedAt":{"toString":null},"firstActivatedAt":["${at}"]}`)), { at: null, iso: null });
});

test('VERIFY_KIND_SUFFIXES ↔ harness-review.md 접미사 열거 양방향 동기화', async () => {
  const doc = await readFile(new URL('../commands/harness-review.md', import.meta.url), 'utf8');
  for (const s of VERIFY_KIND_SUFFIXES) {
    assert.match(doc, new RegExp(`<engine>-${s}`), `문서 열거에 -${s} 존재`);
  }
  const enumerated = [...doc.matchAll(/<engine>-([a-z]+)/g)].map(m => m[1]);
  assert.ok(enumerated.length >= VERIFY_KIND_SUFFIXES.length, '문서 열거가 비어 있지 않다');
  for (const t of enumerated) {
    assert.ok(VERIFY_KIND_SUFFIXES.includes(t), `문서 열거 -${t}가 src allowlist에 존재`);
  }
});

test('Done evidence 선언이 깨져 있으면 그 자체가 차단 사유', async () => {
  const spec = '# demo — Spec\n\n## Done evidence\n\n```json\n{ broken\n```\n';
  const { dir } = await makeEvidenceFixture({ spec });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1, 'blocks');
    assert.ok(logs.some(l => l.includes('선언이 올바르지 않음')), 'invalid declaration reported');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// escalation packet (권고 ③) — 가드는 issue별 cause 줄을 유지하면서 대안과 무응답 시
// 남는 상태를 함께 준다. --force 안내는 stop_condition이 아니라 alternatives에 있다:
// stop은 "언제 멈춰야 하는가"이지 "어떻게 우회하는가"가 아니다.
test('done 가드: issue별 cause 줄을 보존하고 alternatives·default 줄을 낸다', async () => {
  // artifact 없음 + 미완 plan → 최소 2개 issue
  const { dir } = await makeFixture({ plan: '# demo — Plan\n\n## 단계\n- [ ] 미완\n' });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: {} });
    const causes = logs.filter(l => l.startsWith('cause: '));
    assert.ok(causes.length >= 2, `issue마다 cause 줄 (got ${causes.length})`);
    const alternatives = logs.filter(l => l.startsWith('alternatives: '));
    assert.equal(alternatives.length, 1, 'alternatives 줄 1개');
    assert.match(alternatives[0], /--force/, '우회 경로는 alternatives에 있다');
    const defaults = logs.filter(l => l.startsWith('default: '));
    assert.equal(defaults.length, 1, 'default 줄 1개');
    const stops = logs.filter(l => l.startsWith('stop: '));
    assert.equal(stops.length, 1, 'stop 줄 1개');
    assert.doesNotMatch(stops[0], /--force/, 'stop은 우회 방법을 담지 않는다');
  } finally { restore(); process.exitCode = prevExit; await rm(dir, { recursive: true, force: true }); }
});

// ─────────────────────────────────────────────────────────────────────────────
// 우회 감사 흔적 (done-force-audit-trail)
//
// `--force` 종결은 계속 허용된다. 바뀌는 것은 그 사실이 meta 에 남는가 하나뿐이다.
// 기록 조건은 "--force 플래그"가 아니라 "무시된 issue ≥ 1" 이다 — 플래그만 붙고
// 실제로 무시한 것이 없으면 우회가 아니므로 흔적을 남기지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

test('--force 로 issue 를 무시하고 종결하면 meta 에 forcedAt·forcedIssues 가 남는다', async () => {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [ ] 미완\n',
    artifact: taskArtifactTemplate('demo'),
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: { force: true } });

    const meta = JSON.parse(await readFile(join(taskDir, 'demo-meta.json'), 'utf8'));
    assert.equal((await taskClosure(dir, 'tester', 'demo')).closed, true, '종결 자체는 그대로 일어난다(우회 기록으로 판정)');
    assert.ok(meta.forcedAt, 'forcedAt 기록됨');
    assert.equal(
      meta.forcedAt, new Date(meta.forcedAt).toISOString(),
      'forcedAt 은 ISO8601 왕복이 성립해야 한다',
    );
    assert.ok(Array.isArray(meta.forcedIssues), 'forcedIssues 는 배열');
    assert.ok(meta.forcedIssues.length > 0, '무시한 issue 원문이 비어 있지 않다');

    // stdout 으로만 흘리던 값과 같은 것이 남아야 한다 — 흔적이 경고와 어긋나면 의미가 없다.
    const warned = logs.filter(l => l.startsWith('⚠️ ')).map(l => l.slice('⚠️ '.length));
    assert.deepEqual(meta.forcedIssues, warned, 'meta 의 issue 가 경고 출력과 일치한다');
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

test('무시한 issue 가 없는 --force 는 우회가 아니다 — 두 필드가 기록되지 않는다', async () => {
  const { dir, taskDir } = await makeFixture({
    plan: '# demo — Plan\n\n## 단계\n- [x] 완료\n',
    artifact: taskArtifactTemplate('demo') + '\n- 실제 결과 기록\n',
  });
  const prevExit = process.exitCode;
  const { logs, restore } = captureLogs();
  try {
    await runDone({ targetDir: dir, flags: { force: true } });
    assert.ok(!logs.some(l => l.startsWith('⚠️')), '무시할 issue 자체가 없다');

    // 우회가 없으면 done 은 추적 파일을 하나도 쓰지 않는다 — meta 가 생기지도 않는다 (done-derive R3)
    await assert.rejects(readFile(join(taskDir, 'demo-meta.json'), 'utf8'), { code: 'ENOENT' }, 'meta 미생성');
    const closure = await taskClosure(dir, 'tester', 'demo');
    assert.deepEqual([closure.closed, closure.source], [true, 'plan']);
  } finally {
    restore();
    process.exitCode = prevExit;
    await rm(dir, { recursive: true, force: true });
  }
});

// handoff 파일로의 rename 은 "핸드오프만 dirty" 처럼 보이지만 **원본의 삭제**가 실제 작업이다.
// 목적지만 제외 대상과 대조하면 가드가 그 삭제를 놓친다 (2026-09-11 codex P2).
test('parsePorcelainPaths: handoff 로 rename 된 원본은 제외 집합에 삼켜지지 않는다', async () => {
  const dirty = parsePorcelainPaths('R  docs/tester/tester-handoff.md\0src/real.md\0')
    .filter(p => p !== 'docs/tester/tester-handoff.md');
  assert.deepEqual(dirty, ['src/real.md'], '원본 삭제가 실제 dirty 로 남는다');
});

// ─── R2 시나리오 (r2-scenario-evidence) ─────────────────────────────────────
// 시나리오를 선언한 task에서 verify는 R2 루브릭(-scenario)만 센다 — 다른 프레이밍은 Then 검증을 묻지 않는다.

const SCENARIO_VERIFY_SPEC = '# demo — Spec\n\n## Done evidence\n\n```json\n' + JSON.stringify({
  version: 1, verify: 'required', tests: 'skip',
  scenarios: [{ id: 'S1', given: 'g', when: 'w', then: 't', test: 'demo', cmd: 'true' }],
}) + '\n```\n';

test('R2-S6: scenarios + verify required — -adversarial만 있으면 차단, -scenario가 있으면 통과', async () => {
  const at = new Date().toISOString();
  const adversarial = { kind: 'custom-adversarial', engine: 'custom', scope: 'worktree', tip: 'none', at, exitCode: 0, outputBytes: 10 };
  const scenario = { ...adversarial, kind: 'custom-scenario' };

  const blocked = await makeEvidenceFixture({ spec: SCENARIO_VERIFY_SPEC, metaExtra: { reviews: [adversarial] } });
  try {
    const { logs, exitCode } = await runDoneCapture(blocked.dir);
    assert.equal(exitCode, 1, 'blocks — -adversarial 은 R2를 증명하지 않는다');
    assert.ok(logs.some(l => l.includes('-scenario') && l.includes('--framing scenario')), '안내가 scenario 프레이밍을 가리킨다');
  } finally { await rm(blocked.dir, { recursive: true, force: true }); }

  const passed = await makeEvidenceFixture({ spec: SCENARIO_VERIFY_SPEC, metaExtra: { reviews: [adversarial, scenario] } });
  try {
    const { logs } = await runDoneCapture(passed.dir);
    assert.ok(logs.some(l => l.startsWith('done:')), 'proceeds — -scenario 항목 인정');
  } finally { await rm(passed.dir, { recursive: true, force: true }); }
});

test('R2-S6: 증거가 빠진 시나리오 선언은 done을 막는다 (R2 1행)', async () => {
  const spec = SCENARIO_VERIFY_SPEC.replace(',"cmd":"true"', '');
  assert.notEqual(spec, SCENARIO_VERIFY_SPEC);
  const { dir } = await makeEvidenceFixture({ spec, metaExtra: { reviews: [] } });
  try {
    const { logs, exitCode } = await runDoneCapture(dir);
    assert.equal(exitCode, 1);
    assert.ok(logs.some(l => l.includes('Done evidence') && l.includes('증거 미연결')));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
