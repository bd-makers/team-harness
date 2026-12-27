import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  runReview, buildPrompt, buildReviewKind, posixSingleQuote, fenceFor, truncateOutput,
  renderReviewBlock, resolveEngine, REVIEW_PROMPT_TEMPLATE, REVIEW_OUTPUT_MAX_BYTES,
  CLAUDE_REVIEW_SESSION_FACTS, withReviewSessionFacts,
} from '../src/commands/review.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readTaskMeta } from '../src/commands/summary.mjs';
import { parseReviewMarkers, taskArtifactTemplate, VERIFY_KIND_SUFFIXES, runTask, runDone } from '../src/commands/task.mjs';
import { promptPlaceholderIsBare, resolveScope } from '../src/commands/review.mjs';
import { FRAMING_TEMPLATES, RUBRICS, findFramingTemplate, promptMarker } from '../src/commands/review-prompts.mjs';

const pexec = promisify(execFile);
const git = (dir, ...args) => pexec('git', ['-C', dir, ...args]);

// 비-git tmpdir: scope 는 worktree 로 degrade, tip 은 none. custom 엔진을 가짜 스크립트로 두어
// 실제 spawn 경로(sh -c + {prompt} 치환)를 외부 CLI 없이 결정론적으로 탄다.
async function makeFixture({ script, meta = { user: 'tester', task: 'demo', created: '2026-09-10', status: 'open', closedAt: null, reviews: [] } } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'harness-review-'));
  await mkdir(join(dir, '.harness'), { recursive: true });
  await writeFile(join(dir, '.harness/active.json'), JSON.stringify({ user: 'tester', task: 'demo', path: 'docs/tester/demo' }));
  const taskDir = join(dir, 'docs', 'tester', 'demo');
  await mkdir(taskDir, { recursive: true });
  await writeFile(join(taskDir, 'demo-artifact.md'), taskArtifactTemplate('demo'));
  if (meta !== null) await writeFile(join(taskDir, 'demo-meta.json'), JSON.stringify(meta, null, 2) + '\n');
  const fake = join(dir, 'fake-reviewer.sh');
  await writeFile(fake, script ?? '#!/bin/sh\necho "P3 nit: nothing serious"\necho "verdict: ok"\n');
  await chmod(fake, 0o755);
  await writeFile(join(dir, '.harness/reviewers.json'), JSON.stringify({ custom: { command: `${fake} {prompt}` } }));
  return { dir, taskDir, fake };
}

function captureLogs() {
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(' '));
  return { logs, restore: () => { console.log = orig; } };
}

async function withExit(fn) {
  const prev = process.exitCode;
  process.exitCode = undefined;
  try { return { result: await fn(), exitCode: process.exitCode }; } finally { process.exitCode = prev; }
}

test('custom 엔진 exit 0 → meta.reviews 항목 + artifact 블록 + 종전 형식 마커가 기록된다', async () => {
  const { dir, taskDir } = await makeFixture();
  const { logs, restore } = captureLogs();
  try {
    const { result } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom', 'focus', 'here'] }));
    assert.equal(result.recorded, true);
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews.length, 1);
    const [entry] = meta.reviews;
    assert.equal(entry.kind, 'custom');
    assert.equal(entry.engine, 'custom');
    assert.equal(entry.scope, 'worktree', '비-git 은 worktree 로 degrade');
    assert.equal(entry.tip, 'none');
    assert.equal(entry.exitCode, 0);
    assert.ok(entry.outputBytes > 0);
    assert.ok(!Number.isNaN(Date.parse(entry.at)));

    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.ok(artifact.includes('### ') && artifact.includes('— custom (harness-team review)'), '블록 헤딩');
    assert.ok(artifact.includes('P3 nit: nothing serious'), '엔진 출력이 artifact 에 들어간다');
    const markers = parseReviewMarkers(artifact);
    assert.equal(markers.length, 1, '종전 형식 마커가 함께 남는다(사람용·하위 호환)');
    assert.equal(markers[0].kind, 'custom');
    assert.equal(markers[0].at, Date.parse(entry.at), '마커 at == meta at');
    assert.ok(logs.some(l => l.startsWith('review: custom recorded')));
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('엔진 exit ≠ 0 → meta 도 artifact 도 쓰지 않고 error 패킷 (stderr tail 포함)', async () => {
  const { dir, taskDir } = await makeFixture({ script: '#!/bin/sh\necho "boom: auth failed" >&2\nexit 3\n' });
  const before = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
  const { logs, restore } = captureLogs();
  try {
    const { exitCode } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(exitCode, 1);
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, [], 'meta.reviews 불변');
    assert.equal(await readFile(join(taskDir, 'demo-artifact.md'), 'utf8'), before, 'artifact 불변');
    assert.ok(logs.some(l => l.startsWith('✗ review:')));
    assert.ok(logs.some(l => l.includes('exit 3')));
    assert.ok(logs.some(l => l.includes('stderr: boom: auth failed')), 'stderr tail 이 cause 에 실린다');
    assert.ok(logs.some(l => l.startsWith('default:') && l.includes('기록되지 않았다')));
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('--framing 은 kind 를 <engine>-<suffix> 로 조립하고, 열거 밖은 실행 전에 거부한다', async () => {
  for (const suffix of VERIFY_KIND_SUFFIXES) {
    assert.deepEqual(buildReviewKind('codex', suffix), { kind: `codex-${suffix}` });
  }
  assert.deepEqual(buildReviewKind('codex'), { kind: 'codex' });
  assert.ok(buildReviewKind('codex', 'bogus').error);

  const { dir, taskDir } = await makeFixture();
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: { framing: 'adversarial' }, taskArgs: ['custom'] }));
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews[0].kind, 'custom-adversarial');

    const before = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    const { exitCode } = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'bogus' }, taskArgs: ['custom'] }));
    assert.equal(exitCode, 1);
    assert.equal((await readTaskMeta(dir, 'tester', 'demo')).reviews.length, 1, '거부된 실행은 기록되지 않는다');
    assert.equal(await readFile(join(taskDir, 'demo-artifact.md'), 'utf8'), before);
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('출력 상한: 초과분은 잘라내고 잘랐다고 적으며, outputBytes 는 전체 크기다', async () => {
  const big = 'x'.repeat(REVIEW_OUTPUT_MAX_BYTES + 500);
  const t = truncateOutput(big);
  assert.equal(t.truncated, true);
  assert.equal(t.bytes, REVIEW_OUTPUT_MAX_BYTES + 500);
  assert.ok(t.text.includes('truncated:'));

  const { dir, taskDir } = await makeFixture({ script: `#!/bin/sh\nhead -c ${REVIEW_OUTPUT_MAX_BYTES + 500} /dev/zero | tr '\\0' 'y'\n` });
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews[0].outputBytes, REVIEW_OUTPUT_MAX_BYTES + 500);
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.ok(artifact.includes('truncated:'), 'artifact 에 절단 표기');
    assert.ok(artifact.includes('(artifact에는 앞부분만)'));
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('{prompt} 치환은 POSIX 단일 인용 리터럴 — 셸 문법이 섞인 focus 도 데이터로 전달된다', async () => {
  assert.equal(posixSingleQuote(`it's; rm -rf /`), `'it'\\''s; rm -rf /'`);
  // 가짜 리뷰어가 받은 첫 인자를 그대로 출력 → artifact 에서 회수해 대조한다.
  const { dir, taskDir } = await makeFixture({ script: '#!/bin/sh\nprintf "%s" "$1"\n' });
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom', "don't", '$(echo pwned)', '`x`'] }));
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.ok(artifact.includes("don't $(echo pwned) `x`"), '치환 문자열이 명령이 아니라 데이터로 도착한다');
    assert.ok(!artifact.includes('pwned\n'), '$(...) 가 실행되지 않았다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('fence 는 출력 안의 가장 긴 백틱 런보다 길다', () => {
  assert.equal(fenceFor('plain'), '```');
  assert.equal(fenceFor('has ``` inside'), '````');
  const block = renderReviewBlock({ kind: 'k', engine: 'e', scope: 'worktree', tip: 'none', at: '2026-09-10T00:00:00.000Z', output: 'a\n```js\nb\n```' });
  assert.ok(block.includes('````text'));
  assert.ok(block.includes('<!-- harness:review kind=k scope=worktree tip=none at=2026-09-10T00:00:00.000Z -->'));
});

test('공용 리뷰 프롬프트 상수 ↔ commands/harness-review.md text 블록 동기화 (pin)', async () => {
  const doc = await readFile(new URL('../commands/harness-review.md', import.meta.url), 'utf8');
  // 안내 문장이 몇 줄이든, "공용 리뷰 프롬프트" 다음에 오는 첫 text 블록이 정본이다.
  const m = doc.match(/공용 리뷰 프롬프트[\s\S]*?```text\n([\s\S]*?)\n\s*```/);
  assert.ok(m, '문서에 공용 리뷰 프롬프트 text 블록이 있다');
  const docPrompt = m[1].split('\n').map(l => l.replace(/^ {3}/, '')).join('\n');
  assert.equal(docPrompt, REVIEW_PROMPT_TEMPLATE);
  // 치환 결과에 placeholder 가 남지 않는다.
  const p = buildPrompt({ scope: 'diff', base: 'origin/main', focus: ['auth', 'only'] });
  assert.ok(p.includes('Scope: diff against origin/main.'));
  assert.ok(p.endsWith('say so explicitly. auth only'));
  assert.ok(!p.includes('<'));
  // diff 도 merge-base 를 sha 로 준다 — ref 만 주면 리뷰어가 `git diff <base>`(tip 비교)로 분기 뒤 base 쪽 변경을 '제거'로 읽는다(PR #210 codex P2 오탐).
  const fork = 'a'.repeat(40);
  const d = buildPrompt({ scope: 'diff', base: 'origin/main', mergeBase: fork, focus: [] });
  assert.ok(d.includes(`Scope: diff against origin/main — the commits since ${fork}, the merge base with origin/main (git diff ${fork} HEAD).`), d);
  assert.ok(!d.includes('<'));
  const w = buildPrompt({ scope: 'worktree', focus: [] });
  assert.ok(w.includes('Scope: working tree changes.') && w.endsWith('say so explicitly.'));
  const custom = buildPrompt({ scope: 'task-docs', focus: ['f'], promptText: 'MY PROMPT\n' });
  assert.equal(custom, 'MY PROMPT\nf');
});

test('claude 엔진의 템플릿 프롬프트에만 세션 사실 줄이 앞에 붙는다', () => {
  assert.equal(withReviewSessionFacts({ engine: 'claude', prompt: 'P' }), `${CLAUDE_REVIEW_SESSION_FACTS}\nP`);
  assert.equal(withReviewSessionFacts({ engine: 'codex', prompt: 'P' }), 'P');
  assert.equal(withReviewSessionFacts({ engine: 'custom', prompt: 'P' }), 'P');
  assert.equal(withReviewSessionFacts({ engine: 'claude', prompt: 'P', promptText: 'P' }), 'P');
});

test('task-docs 는 --prompt-file 필수, 활성 task 없으면 실행 전 거부', async () => {
  const { dir, taskDir } = await makeFixture();
  const { logs, restore } = captureLogs();
  try {
    let r = await withExit(() => runReview({ targetDir: dir, flags: { scope: 'task-docs' }, taskArgs: ['custom'] }));
    assert.equal(r.exitCode, 1);
    assert.ok(logs.some(l => l.includes('--prompt-file')));
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, [], '거부 경로는 아무것도 쓰지 않는다');

    const promptFile = join(dir, 'p.txt');
    await writeFile(promptFile, 'DOC REVIEW PROMPT');
    r = await withExit(() => runReview({ targetDir: dir, flags: { scope: 'task-docs', 'prompt-file': promptFile, framing: 'contrarian' }, taskArgs: ['custom'] }));
    assert.equal(r.result.recorded, true);
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews[0].scope, 'task-docs');
    assert.equal(meta.reviews[0].kind, 'custom-contrarian');
    assert.ok((await readFile(join(taskDir, 'demo-artifact.md'), 'utf8')).includes('scope: task-docs'));

    await writeFile(join(dir, '.harness/active.json'), 'null');
    r = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(r.exitCode, 1);
    assert.ok(logs.some(l => l.includes('활성 task')));
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('엔진 결정: 명시 엔진은 PATH 확인, 없으면 probe 체인 codex → claude, custom 은 설정 확인', async () => {
  const { dir } = await makeFixture();
  try {
    const only = (...names) => async (n) => (names.includes(n) ? `/bin/${n}` : null);
    assert.deepEqual(await resolveEngine('codex', { targetDir: dir, which: only('codex') }), { engine: 'codex' });
    assert.ok((await resolveEngine('codex', { targetDir: dir, which: only() })).error, 'PATH 에 없으면 error');
    assert.ok((await resolveEngine('gemini', { targetDir: dir, which: only('gemini') })).error, '열거 밖 엔진');
    assert.deepEqual(await resolveEngine(undefined, { targetDir: dir, which: only('claude') }), { engine: 'claude', probed: true });
    assert.deepEqual(await resolveEngine(undefined, { targetDir: dir, which: only('codex', 'claude') }), { engine: 'codex', probed: true });
    assert.ok((await resolveEngine(undefined, { targetDir: dir, which: only() })).error, '체인 전부 없음');
    const custom = await resolveEngine('custom', { targetDir: dir, which: only('/nonexistent') });
    assert.ok(custom.error === undefined || custom.error, 'custom 은 설정의 첫 토큰을 probe 한다');
    await writeFile(join(dir, '.harness/reviewers.json'), '{}');
    assert.ok((await resolveEngine('custom', { targetDir: dir, which: only('x') })).error, 'custom.command 없음');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// ─── adversarial 리뷰(2026-09-10) 반영 ─────────────────────────────────────

test('P1: {prompt} 가 템플릿 따옴표 안에 있으면 실행 전에 거부한다 — 단일 인용 계약이 깨지는 자리', async () => {
  assert.equal(promptPlaceholderIsBare('mycli review {prompt}'), true);
  assert.equal(promptPlaceholderIsBare('{prompt}'), true);
  assert.equal(promptPlaceholderIsBare('a {prompt} b {prompt}'), true);
  assert.equal(promptPlaceholderIsBare("echo '{prompt}'"), false);
  assert.equal(promptPlaceholderIsBare('echo "{prompt}"'), false);
  assert.equal(promptPlaceholderIsBare('x={prompt}'), false);
  assert.equal(promptPlaceholderIsBare('mycli --p={prompt} x'), false);
  assert.equal(promptPlaceholderIsBare('no placeholder'), false);

  // 실제 경로: 리뷰어가 제시한 PoC — echo '{prompt}' + "hello; <cmd>" 가 명령으로 새는지.
  const { dir, taskDir, fake } = await makeFixture();
  const canary = join(dir, 'canary');
  await writeFile(join(dir, '.harness/reviewers.json'), JSON.stringify({ custom: { command: `echo '{prompt}'` } }));
  const { logs, restore } = captureLogs();
  try {
    const { exitCode } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom', `hello; touch ${canary}`] }));
    assert.equal(exitCode, 1, '거부');
    assert.ok(logs.some(l => l.includes('독립 토큰')), '사유가 자리 문제를 가리킨다');
    let leaked = true;
    try { await readFile(canary); } catch { leaked = false; }
    assert.equal(leaked, false, '엔진이 실행되지 않았으므로 셸 명령도 실행되지 않는다');
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, []);
    void fake; void taskDir;
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P1: reviews 키 없는 구 task 에 review 를 돌려도 키를 만들지 않는다 — 기존 손 마커 증거가 무효화되지 않는다', async () => {
  const legacy = { user: 'tester', task: 'demo', created: '2026-08-01', status: 'open', closedAt: null };
  const { dir, taskDir } = await makeFixture({ meta: legacy });
  const { logs, restore } = captureLogs();
  try {
    const { result } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(result.recorded, true);
    assert.equal(result.metaRecorded, false);
    assert.deepEqual(await readTaskMeta(dir, 'tester', 'demo'), legacy, 'meta 는 바이트 단위로 불변');
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.equal(parseReviewMarkers(artifact).length, 1, '증거는 종전 방식(artifact 마커)으로 남는다');
    assert.ok(logs.some(l => l.includes('구 task')), '출력이 legacy 경로임을 말한다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('통합: 새 템플릿 task → review --framing adversarial → done 이 verify: required 를 meta.reviews 로 통과한다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'harness-review-'));
  const { logs, restore } = captureLogs();
  try {
    await runTask({ targetDir: dir, flags: { member: 'tester' }, taskArgs: ['demo'] }); // 실제 템플릿 → reviews: []
    const taskDir = join(dir, 'docs', 'tester', 'demo');
    await writeFile(join(taskDir, 'demo-spec.md'), '# demo — Spec\n\n## Done evidence\n\n```json\n{ "version": 1, "verify": "required", "tests": "skip" }\n```\n');
    await writeFile(join(taskDir, 'demo-plan.md'), '# demo — Plan\n\n## 단계\n- [x] 완료\n');
    await writeFile(join(taskDir, 'demo-artifact.md'), '# demo — Artifact\n\n## 결과\n실제 결과.\n');
    const fake = join(dir, 'fake.sh');
    await writeFile(fake, '#!/bin/sh\necho verdict: survives\n'); await chmod(fake, 0o755);
    await writeFile(join(dir, '.harness/reviewers.json'), JSON.stringify({ custom: { command: `${fake} {prompt}` } }));

    // 손으로 쓴 마커만으로는 막힌다 (runDone 은 차단 시 process.exitCode 를 세운다 — 감싼다)
    await withExit(() => runDone({ targetDir: dir, flags: {} }));
    assert.ok(logs.some(l => l.includes('검증 항목이 meta.reviews에 없음')), '전제: CLI 소유 task 는 손 마커를 세지 않는다');
    logs.length = 0;

    const { result } = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'adversarial' }, taskArgs: ['custom'] }));
    assert.equal(result.metaRecorded, true);
    await withExit(() => runDone({ targetDir: dir, flags: {} }));
    assert.ok(logs.some(l => l.startsWith('done:')), 'CLI 가 쓴 meta.reviews 항목으로 verify 통과');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

async function makeGitFixture() {
  const { dir, taskDir, fake } = await makeFixture();
  await git(dir, 'init', '-q', '-b', 'main');
  await git(dir, 'config', 'user.email', 't@e.com');
  await git(dir, 'config', 'user.name', 't');
  await writeFile(join(dir, '.gitignore'), '.harness/\n');
  await writeFile(join(dir, 'a.txt'), 'a\n');
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '-qm', 'base');
  return { dir, taskDir, fake };
}

test('P2: 실제 git 저장소에서 scope 판정 — dirty→worktree, clean→diff(base 폴백), 빈 diff→미기록, 없는 base→error', async () => {
  const { dir } = await makeGitFixture();
  const { restore } = captureLogs();
  try {
    const head = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    // clean + main 위 → base 폴백은 origin/main 없음 → main → HEAD 와 같아 diff 비어 있음
    let r = await resolveScope({ targetDir: dir });
    assert.deepEqual(r, { empty: true, base: 'main', tip: head });
    const { result } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(result.recorded, false, '빈 diff 는 기록하지 않는다');
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, []);

    // 브랜치에서 커밋 → clean → diff scope
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', '-A'); await git(dir, 'commit', '-qm', 'feat');
    r = await resolveScope({ targetDir: dir });
    assert.equal(r.scope, 'diff'); assert.equal(r.base, 'main'); assert.equal(r.tip, (await git(dir, 'rev-parse', 'HEAD')).stdout.trim());

    // dirty → worktree (명시 --scope 없음)
    await writeFile(join(dir, 'a.txt'), 'changed\n');
    r = await resolveScope({ targetDir: dir });
    assert.equal(r.scope, 'worktree');
    const rr = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(rr.result.entry.scope, 'worktree');
    assert.equal(rr.result.entry.tip.length, 40, 'tip 은 HEAD sha');

    // 명시 --scope diff + 없는 base → error 패킷, 기록 없음
    const n = (await readTaskMeta(dir, 'tester', 'demo')).reviews.length;
    const e = await withExit(() => runReview({ targetDir: dir, flags: { scope: 'diff', base: 'nope' }, taskArgs: ['custom'] }));
    assert.equal(e.exitCode, 1);
    assert.equal((await readTaskMeta(dir, 'tester', 'demo')).reviews.length, n);
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

// 구 저장소의 추적 user handoff 는 활성화·종결이 쓴다. 그 변경을 dirty 로 세면 리뷰가
// 구현 diff 대신 handoff 만 보는 worktree scope 가 됐다(wiki-commit-provenance R2 1차 실행 "무효 범위").
test('resolveScope: a tree dirty only from the tracked user handoff resolves to diff', async () => {
  const { dir } = await makeGitFixture();
  const { restore } = captureLogs();
  try {
    // user handoff 는 gitignore 도입 전 구 저장소처럼 추적 상태로 둔다 — 그래야 status 에 나온다
    const userHandoff = join(dir, 'docs', 'tester', 'tester-handoff.md');
    await writeFile(userHandoff, '# tester\n');
    await git(dir, 'add', '-A'); await git(dir, 'commit', '-qm', 'handoffs');
    const hookWrites = label => writeFile(userHandoff, `# tester\nlast: ${label}\n`);

    // base 브랜치: 훅 출력만 dirty 면 handoff 를 worktree 로 리뷰하지 않는다 — 리뷰할 것 없음
    await hookWrites('handoffs');
    const mainTip = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    assert.deepEqual(await resolveScope({ targetDir: dir }), { empty: true, base: 'main', tip: mainTip });
    const onMain = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(onMain.result.recorded, false, 'handoff 만 바뀐 base 브랜치는 리뷰하지 않는다');
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, []);

    // feature 브랜치의 구현 커밋 뒤 훅이 다시 쓴다 → diff
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', 'b.txt'); await git(dir, 'commit', '-qm', 'feat');
    await hookWrites('feat');
    const r = await resolveScope({ targetDir: dir });
    assert.equal(r.scope, 'diff');
    assert.equal(r.base, 'main');
    const rr = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(rr.result.entry.scope, 'diff', 'review 기록도 diff 다');
    const saved = (await readTaskMeta(dir, 'tester', 'demo')).reviews;
    assert.equal(saved.length, 1);
    assert.equal(saved[0].scope, 'diff', 'meta.reviews 에 저장된 scope 도 diff 다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

// review 는 성공마다 활성 task 의 artifact·meta 를 쓴다. 그것을 dirty 로 세면 커밋 없이 이어 돌린 두 번째 리뷰
// (R2 → R3)가 다시 worktree 가 됐다(followups 18, 2026-10-10 실측).
test('resolveScope: consecutive reviews without a commit both resolve to diff', async () => {
  const { dir, taskDir } = await makeGitFixture();
  const { restore } = captureLogs();
  try {
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', 'b.txt'); await git(dir, 'commit', '-qm', 'feat');
    const first = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(first.result.entry.scope, 'diff');
    const second = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(second.result.entry.scope, 'diff', '첫 리뷰의 기록이 두 번째 판정을 worktree 로 바꾸지 않는다');
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews.map(r => r.scope), ['diff', 'diff']);

    // 제외는 review 가 쓰는 두 파일뿐이다 — 같은 task 의 spec 수정은 여전히 worktree
    await writeFile(join(taskDir, 'demo-spec.md'), '# spec\n');
    assert.equal((await resolveScope({ targetDir: dir })).scope, 'worktree');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test("resolveScope: only the active task's harness-written paths are excluded", async () => {
  const { dir, taskDir } = await makeGitFixture();
  try {
    const artifact = join(taskDir, 'demo-artifact.md');
    const otherArtifact = join(dir, 'docs', 'tester', 'other', 'other-artifact.md');
    const taskHandoff = join(taskDir, 'demo-handoff.md');
    await mkdir(join(dir, 'docs', 'tester', 'other'), { recursive: true });
    await writeFile(artifact, '# a\n');
    await writeFile(otherArtifact, '# o\n');
    await writeFile(taskHandoff, '# h\n');
    await git(dir, 'add', '-A'); await git(dir, 'commit', '-qm', 'handoffs');
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', 'b.txt'); await git(dir, 'commit', '-qm', 'feat');
    await writeFile(artifact, '# a\n\n## entry\n');
    const scope = async () => (await resolveScope({ targetDir: dir })).scope;
    assert.equal(await scope(), 'diff', '전제: 하네스 기록만 dirty');

    // (a) 추적 파일 수정 — 명시 --scope diff 는 dirty 와 무관하게 diff
    await writeFile(join(dir, 'a.txt'), 'changed\n');
    assert.equal(await scope(), 'worktree');
    assert.equal((await resolveScope({ targetDir: dir, scope: 'diff' })).scope, 'diff');
    await git(dir, 'checkout', '--', 'a.txt');

    // (b) 새 미추적 파일
    await writeFile(join(dir, 'c.txt'), 'c\n');
    assert.equal(await scope(), 'worktree');
    await rm(join(dir, 'c.txt'));

    // (c) 활성 task 없음 — 하네스는 아무것도 쓰지 않으므로 제외할 것도 없다
    const activePath = join(dir, '.harness', 'active.json');
    const active = await readFile(activePath, 'utf8');
    await rm(activePath);
    assert.equal(await scope(), 'worktree');
    await writeFile(activePath, active);

    // (d) 활성 task 가 아닌 task 의 기록만 dirty
    await git(dir, 'checkout', '--', artifact);
    await writeFile(otherArtifact, '# o\n\n## entry\n');
    assert.equal(await scope(), 'worktree');
    await git(dir, 'checkout', '--', otherArtifact);

    // (e) 옛 CLI 의 훅이 쓴 task handoff 만 dirty — done 가드와 같은 제외
    await writeFile(taskHandoff, '# h\n\n## entry\n');
    assert.equal(await scope(), 'diff');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// diff 도 merge-base 를 sha 로 넘긴다 — resolveScope 의 mergeBase 가 프롬프트까지 가는지 본다. 분기 뒤 main 이 앞서 있어야
// tip 과 분기점이 갈린다(PR #210 codex P2 오탐: tip 비교로 분기 뒤 main 쪽 수정을 '제거'로 읽었다).
test('resolveScope: diff scope passes the merge base, not the moved base tip, to the reviewer', async () => {
  const { dir } = await makeGitFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const { restore } = captureLogs();
  try {
    const fork = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', 'b.txt'); await git(dir, 'commit', '-qm', 'feat');
    await git(dir, 'checkout', '-q', 'main');
    await writeFile(join(dir, 'c.txt'), 'c\n');
    await git(dir, 'add', 'c.txt'); await git(dir, 'commit', '-qm', 'main moves on');
    const mainTip = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    await git(dir, 'checkout', '-q', 'feature');
    const r = await resolveScope({ targetDir: dir });
    assert.equal(r.scope, 'diff');
    assert.equal(r.mergeBase, fork, 'merge-base 는 분기점');
    const rr = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(rr.result.recorded, true);
    assert.ok(prompts[0].includes(`Scope: diff against main — the commits since ${fork}, the merge base with main (git diff ${fork} HEAD).`), prompts[0]);
    assert.ok(!prompts[0].includes(mainTip), '움직인 main tip 은 범위 기준이 아니다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

// worktree 는 base 를 계산하지 않아 리뷰어가 HEAD 대비 미커밋만 봤다 — 구현을 커밋한 뒤 문서를 손보다 돌린 리뷰가
// 커밋된 구현을 통째로 놓친 채 증거로 기록됐다(followups 17). 이제 base 와의 merge-base 를 기준으로 커밋 + 미커밋을 본다.
test('resolveScope: worktree scope carries the merge base so committed branch changes are reviewed', async () => {
  const { dir } = await makeGitFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const { restore } = captureLogs();
  try {
    const fork = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    await git(dir, 'checkout', '-qb', 'feature');
    await writeFile(join(dir, 'b.txt'), 'b\n');
    await git(dir, 'add', 'b.txt'); await git(dir, 'commit', '-qm', 'feat');
    await writeFile(join(dir, 'a.txt'), 'changed\n');
    const r = await resolveScope({ targetDir: dir });
    assert.equal(r.scope, 'worktree');
    assert.equal(r.base, 'main');
    assert.equal(r.mergeBase, fork, 'merge-base 는 분기점');
    const rr = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(rr.result.recorded, true);
    assert.ok(prompts[0].includes(`Scope: working tree changes since ${fork}, the merge base with main — committed and uncommitted`), prompts[0]);
    const [entry] = (await readTaskMeta(dir, 'tester', 'demo')).reviews;
    assert.equal(entry.scope, 'worktree');
    assert.equal(entry.base, 'main');
    assert.equal(entry.mergeBase, fork, 'tip 과 짝지은 mergeBase 가 범위의 사후 증명');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('resolveScope: worktree degrades to uncommitted-only when the base cannot be inferred', async () => {
  const { dir } = await makeGitFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const { logs, restore } = captureLogs();
  try {
    // origin 은 있지만 fetch 한 적이 없어 origin/HEAD·origin/main·origin/master 가 모두 없다 — diff 라면 error 인 상태
    await git(dir, 'remote', 'add', 'origin', join(dir, 'no-such-remote'));
    await writeFile(join(dir, 'a.txt'), 'changed\n');
    const rr = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(rr.exitCode, undefined, 'worktree 는 base 추론 실패로 막히지 않는다');
    assert.ok(prompts[0].includes('Scope: working tree changes. '), '종전 문구 — 미커밋만');
    const [entry] = (await readTaskMeta(dir, 'tester', 'demo')).reviews;
    assert.equal(entry.scope, 'worktree');
    assert.equal(entry.base, null, 'degrade 는 키 생략이 아니라 null — 생략은 과거 기록의 표지');
    assert.equal(entry.mergeBase, null);
    assert.ok(logs.some(l => l.includes('커밋된 변경은 리뷰 대상에서 빠졌다')), logs.join('\n'));

    // 사람이 준 --base 가 틀린 것은 degrade 하지 않는다 — 엉뚱한 기준을 기록하지 않는다
    const e = await withExit(() => runReview({ targetDir: dir, flags: { scope: 'worktree', base: 'nope' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(e.exitCode, 1);
    assert.equal((await readTaskMeta(dir, 'tester', 'demo')).reviews.length, 1, '기록 없음');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('resolveScope: worktree on the base branch has its merge base at HEAD', async () => {
  const { dir } = await makeGitFixture();
  try {
    await writeFile(join(dir, 'a.txt'), 'changed\n');
    const head = (await git(dir, 'rev-parse', 'HEAD')).stdout.trim();
    const r = await resolveScope({ targetDir: dir });
    assert.deepEqual(r, { scope: 'worktree', base: 'main', mergeBase: head, tip: head });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// scope 오류의 retry 는 원인 종류로 갈린다. 예전엔 한 문장이 모든 원인에 나가, `--scope worktree --base <없는 ref>` 에
// 이미 준 `--scope worktree` 를 다시 권했다 — 따라 해도 같은 오류다(followups 19).
async function scopeErrorPacket(dir, flags) {
  const { logs, restore } = captureLogs();
  try {
    const { exitCode } = await withExit(() => runReview({ targetDir: dir, flags: { ...flags, json: true }, taskArgs: ['custom'] }));
    assert.equal(exitCode, 1);
    return JSON.parse(logs.join('\n')).error;
  } finally { restore(); }
}

test('scope error retry: a missing --base is not told to add --scope worktree', async () => {
  const { dir } = await makeGitFixture();
  try {
    for (const scope of ['worktree', 'diff']) {
      const err = await scopeErrorPacket(dir, { scope, base: 'nope' });
      assert.match(err.root_cause, /base ref "nope" 를 찾을 수 없음/);
      assert.equal(err.safe_retry, '존재하는 `--base <ref>` 를 주고 다시 실행', scope);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('scope error retry: a failed default-base inference keeps the --scope worktree hint', async () => {
  const { dir } = await makeGitFixture();
  try {
    await git(dir, 'remote', 'add', 'origin', join(dir, 'no-such-remote'));
    const err = await scopeErrorPacket(dir, { scope: 'diff' });
    assert.match(err.root_cause, /기본 브랜치를 판정하지 못함/);
    assert.equal(err.safe_retry, '`--scope worktree` 를 명시하거나 존재하는 `--base <ref>` 를 주고 다시 실행');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('scope error retry: outside a git repo only --scope worktree is suggested', async () => {
  const { dir } = await makeFixture();
  try {
    const err = await scopeErrorPacket(dir, { scope: 'diff', base: 'main' });
    assert.match(err.root_cause, /git 저장소가 아니라/);
    assert.equal(err.safe_retry, '`--scope worktree` 를 명시해 다시 실행');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('scope error retry: a diff failure asks for a base that shares history with HEAD', async () => {
  const { dir } = await makeGitFixture();
  try {
    await git(dir, 'checkout', '-q', '--orphan', 'unrelated');
    await git(dir, 'commit', '-qm', 'unrelated root');
    await git(dir, 'checkout', '-q', 'main');
    const err = await scopeErrorPacket(dir, { scope: 'diff', base: 'unrelated' });
    assert.match(err.root_cause, /diff 계산 실패/);
    assert.ok(!err.safe_retry.includes('존재하는'), `base 는 이미 존재한다: ${err.safe_retry}`);
    assert.ok(err.safe_retry.includes('git merge-base <ref> HEAD'), err.safe_retry);
    assert.ok(err.safe_retry.includes('worktree 는 merge-base 를 못 잡으면 미커밋만 본다'), `같은 base 의 worktree 는 좁아진다: ${err.safe_retry}`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// execFile 오류의 첫 줄은 `Command failed: git -C <절대경로> …` 라 git 의 실패 사유가 잘리고 경로가 실렸다(followups 22).
// review·scope·pr-check 가 이 cause 를 함께 쓴다. git 메시지 문구는 로케일을 탈 수 있어 rev 범위·부재로 단언한다.
test('scope error cause: a diff failure carries git\'s reason, not the command line or the absolute path', async () => {
  const { dir } = await makeGitFixture();
  try {
    await git(dir, 'checkout', '-q', '--orphan', 'unrelated');
    await git(dir, 'commit', '-qm', 'unrelated root');
    await git(dir, 'checkout', '-q', 'main');
    const err = await scopeErrorPacket(dir, { scope: 'diff', base: 'unrelated' });
    assert.match(err.root_cause, /^diff 계산 실패: /);
    assert.ok(err.root_cause.includes('unrelated...HEAD'), err.root_cause);
    assert.ok(!err.root_cause.includes('Command failed'), err.root_cause);
    assert.ok(!err.root_cause.includes(dir), err.root_cause);

    // 커밋 없는 HEAD — git 이 사유 뒤에 사용법 안내 줄을 붙인다. 마지막 줄이 아니라 사유 줄을 싣는다.
    await git(dir, 'checkout', '-q', '--orphan', 'nocommit');
    const unborn = await scopeErrorPacket(dir, { scope: 'diff', base: 'main' });
    assert.ok(unborn.root_cause.includes('main...HEAD'), unborn.root_cause);
    assert.ok(!unborn.root_cause.includes('<revision>'), unborn.root_cause);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('P3: which() 는 경로 토큰을 PATH 가 아니라 그 파일로 판정한다', async () => {
  const { which } = await import('../src/commands/review.mjs');
  const { dir, fake } = await makeFixture();
  try {
    assert.equal(await which(fake), fake);
    assert.equal(await which(join(dir, 'missing')), null);
    assert.equal(await which('definitely-not-a-binary-xyz', { PATH: dir }), null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// --- 0.38.0: 기록 품질 3건 (2026-09-11 codex 실측 리뷰 P3) ---

test('P3: 리뷰 블록은 `## Learnings` 앞에 삽입된다 — 기본 템플릿에서 `## Reviews` 아래', async () => {
  const { dir, taskDir } = await makeFixture();
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    const block = artifact.indexOf('(harness-team review)');
    assert.ok(block > 0, '블록이 있다');
    assert.ok(block > artifact.indexOf('## Reviews'), '`## Reviews` 아래');
    assert.ok(block < artifact.indexOf('\n## Learnings'), '`## Learnings` 위');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P3: 두 번째 리뷰는 이전 리뷰 출력 안의 `## Learnings` 문자열을 자리로 착각하지 않는다', async () => {
  // 이 저장소를 리뷰하면 엔진 출력에 `## Learnings` 가 그대로 들어온다 — fence 를 세지 않으면
  // 두 번째 리뷰가 첫 블록의 fence 안쪽을 찍어 파일을 깨뜨린다.
  const { dir, taskDir } = await makeFixture({ script: '#!/bin/sh\necho "artifact 템플릿에는"\necho "## Learnings"\necho "가 있다"\n' });
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.equal(parseReviewMarkers(artifact).length, 2, '두 블록 모두 온전하다');
    const body = 'artifact 템플릿에는\n## Learnings\n가 있다';
    assert.equal(artifact.split(body).length - 1, 2, '두 블록의 출력이 갈라지지 않고 온전히 남아 있다');
    const [first, second] = [...artifact.matchAll(/\(harness-team review\)/g)].map(m => m.index);
    // 진짜 헤딩은 fence 안쪽 문자열들보다 뒤에 있다 — 삽입이 fence 안을 찍었다면 순서가 뒤집힌다.
    assert.ok(first < second && second < artifact.lastIndexOf('\n## Learnings'), '두 블록 모두 진짜 Learnings 헤딩 위, 순서대로');
    // 첫 블록의 fence 가 닫힌 채로 남아야 한다 — 삽입이 한가운데를 갈랐다면 fence 수가 홀수가 된다.
    assert.equal(artifact.split('\n').filter(l => /^```/.test(l)).length % 2, 0, 'fence 짝이 맞는다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P3: `## Learnings` 가 없는 artifact 는 종전대로 EOF append', async () => {
  const { dir, taskDir } = await makeFixture();
  await writeFile(join(taskDir, 'demo-artifact.md'), '# demo — Artifact\n\n## 결과\n손으로 쓴 결과.\n');
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    const artifact = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
    assert.ok(artifact.startsWith('# demo — Artifact\n\n## 결과\n손으로 쓴 결과.\n'), '기존 내용 보존');
    assert.equal(parseReviewMarkers(artifact).length, 1);
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P3: exit 0 이어도 stdout 이 공백뿐이면 거부 — meta·artifact 어느 쪽도 바뀌지 않는다', async () => {
  const { dir, taskDir } = await makeFixture({ script: '#!/bin/sh\necho "설정이 틀려 아무것도 못 봤다" >&2\nprintf "  \\n\\n"\n' });
  const before = await readFile(join(taskDir, 'demo-artifact.md'), 'utf8');
  const { logs, restore } = captureLogs();
  try {
    const { result, exitCode } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(exitCode, 1);
    assert.equal(result.recorded, false);
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, []);
    assert.equal(await readFile(join(taskDir, 'demo-artifact.md'), 'utf8'), before, 'artifact 불변');
    assert.ok(logs.some(l => l.includes('출력이 비어 있음')), '사유를 말한다');
    assert.ok(logs.some(l => l.includes('설정이 틀려')), 'stderr 꼬리를 패킷에 담는다 — 아니면 디버그 불가');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P3: 거부된 빈 출력 실행은 artifact 파일을 만들지도 않는다 (부수효과 없음)', async () => {
  const { dir, taskDir } = await makeFixture({ script: '#!/bin/sh\nexit 0\n' });
  await rm(join(taskDir, 'demo-artifact.md'));
  const { restore } = captureLogs();
  try {
    await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    let created = true;
    try { await readFile(join(taskDir, 'demo-artifact.md')); } catch { created = false; }
    assert.equal(created, false, '거부한 실행이 템플릿을 만들면 safeDefault 가 거짓말이 된다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('P2: PATH 항목 자체가 상대 경로여도 실행 기준(cwd)으로 푼다', async () => {
  // 첫 토큰만 고치고 PATH 항목을 process cwd 로 두면 `PATH=bin` 같은 설정에서 같은 오거부가 남는다.
  const { which } = await import('../src/commands/review.mjs');
  const { dir } = await makeFixture();
  await mkdir(join(dir, 'bin'), { recursive: true });
  const tool = join(dir, 'bin', 'mycli');
  await writeFile(tool, '#!/bin/sh\nexit 0\n');
  await chmod(tool, 0o755);
  try {
    assert.equal(await which('mycli', { PATH: 'bin' }, dir), tool);
    assert.equal(await which('mycli', { PATH: 'bin' }, tmpdir()), null, '다른 기준에서는 없다');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('P3: custom 의 상대경로 preflight 는 targetDir 기준 — process cwd 기준이면 오거부한다', async () => {
  const { which } = await import('../src/commands/review.mjs');
  const { dir } = await makeFixture();
  await writeFile(join(dir, '.harness/reviewers.json'), JSON.stringify({ custom: { command: './fake-reviewer.sh {prompt}' } }));
  const { restore } = captureLogs();
  try {
    assert.equal(await which('./fake-reviewer.sh', process.env, dir), join(dir, 'fake-reviewer.sh'));
    assert.equal(await which('./fake-reviewer.sh', process.env, tmpdir()), null, '다른 기준에서는 없다');
    const resolved = await resolveEngine('custom', { targetDir: dir });
    assert.equal(resolved.error, undefined, `--target 아래 상대경로 reviewer 는 실행 가능하다: ${resolved.error || ''}`);
    const { result } = await withExit(() => runReview({ targetDir: dir, flags: {}, taskArgs: ['custom'] }));
    assert.equal(result.recorded, true, '실행 기준(cwd=targetDir)과 preflight 기준이 같다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

// ─── 프레이밍 프롬프트 src 이관 (framing-prompts-in-src) ─────────────────────

test('프레이밍 템플릿 8종 ↔ 커맨드 문서 마커 다음 text 블록 동기화 (pin) + allowlist 양방향', async () => {
  assert.equal(FRAMING_TEMPLATES.length, 8, '6 접미사 + testcritic 루브릭 2 추가');
  assert.deepEqual([...new Set(FRAMING_TEMPLATES.map(t => t.framing))].sort(), [...VERIFY_KIND_SUFFIXES].sort(),
    '템플릿의 framing 집합 == verify allowlist');
  assert.deepEqual(FRAMING_TEMPLATES.filter(t => t.framing === 'testcritic').map(t => t.rubric), RUBRICS);
  let markers = 0;
  const seenDocs = new Set();
  for (const t of FRAMING_TEMPLATES) {
    const doc = await readFile(new URL(`../${t.doc}`, import.meta.url), 'utf8');
    if (!seenDocs.has(t.doc)) { seenDocs.add(t.doc); markers += doc.split('<!-- harness:prompt ').length - 1; }
    const marker = promptMarker(t);
    const idx = doc.indexOf(marker);
    assert.ok(idx >= 0, `${t.doc}: 마커 ${marker} 가 있다`);
    const m = doc.slice(idx).match(/```text\n([\s\S]*?)\n\s*```/);
    assert.ok(m, `${t.doc}: 마커 다음에 text 블록이 있다`);
    const docPrompt = m[1].split('\n').map(l => l.replace(/^ {3}/, '')).join('\n');
    assert.equal(docPrompt, t.template, `${t.doc}: ${marker} 블록이 src 상수와 한 글자도 다르지 않다`);
    assert.ok(t.template.endsWith('<focus arguments, if any>'), `${t.framing}: focus 자리`);
    if (t.target === 'git') assert.ok(t.template.includes('<working tree changes | diff against <base>>'), `${t.framing}: scope 자리`);
    else assert.ok(!t.template.includes('<working tree changes'), `${t.framing}: task-docs 템플릿은 git scope 를 말하지 않는다`);
  }
  assert.equal(markers, FRAMING_TEMPLATES.length, '문서에만 있는 고아 마커가 없다');
});

// done 가드는 테스트 파일 삭제만 본다 — skip 표지·assert 약화·내용 바꿔치기는 판단이 필요해 루브릭이 막는다(2026-10-17).
test('testcritic 루브릭 3종은 모두 "기존 테스트 후퇴 없음"을 BLOCKER로 채점한다', () => {
  for (const rubric of RUBRICS) {
    const { template } = findFramingTemplate('testcritic', rubric).template;
    assert.match(template, /^[TCI]7 \[BLOCKER\] 기존 테스트 후퇴 없음 — 기존 테스트의 삭제, `\.skip`/m, `${rubric}: 후퇴 행이 BLOCKER로 있다`);
  }
});

test('findFramingTemplate: testcritic 은 --rubric 필수, 다른 프레이밍은 rubric 없이 하나로 결정된다', () => {
  assert.equal(findFramingTemplate('adversarial').template.framing, 'adversarial');
  assert.equal(findFramingTemplate('contrarian').template.target, 'task-docs');
  assert.ok(findFramingTemplate('testcritic').error.includes('--rubric'));
  assert.equal(findFramingTemplate('testcritic', 'component').template.doc, 'commands/harness-comptest.md');
  assert.ok(findFramingTemplate('testcritic', 'bogus').error);
  assert.ok(findFramingTemplate('nope').error);
});

test('--framing contrarian 은 --prompt-file 없이 src 템플릿으로 실행되고, scope 는 task-docs 가 기본값이며 경로가 채워진다', async () => {
  const { dir, taskDir } = await makeFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'A1 pass\nverdict: ok', stderr: '' }; };
  const { logs, restore } = captureLogs();
  try {
    const r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'contrarian' }, taskArgs: ['custom', 'focus-x'] }, { runEngine }));
    assert.equal(r.result.recorded, true);
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews[0].kind, 'custom-contrarian');
    assert.equal(meta.reviews[0].scope, 'task-docs', 'task-docs target 의 기본 scope');
    assert.equal('rubric' in meta.reviews[0], false, 'rubric 없는 프레이밍은 필드를 만들지 않는다');
    const [p] = prompts;
    assert.ok(p.includes('docs/tester/demo/demo-spec.md') && p.includes('docs/tester/demo/demo-plan.md'), '활성 task 경로 치환');
    assert.ok(p.includes('A1 [BLOCKER]'), '루브릭 행이 프롬프트에 있다');
    assert.ok(p.endsWith('focus-x'), 'focus 는 끝에');
    assert.ok(!/<(spec|plan|artifact) path>|<focus arguments|<working tree/.test(p), 'placeholder 가 남지 않는다');
    assert.ok((await readFile(join(taskDir, 'demo-artifact.md'), 'utf8')).includes('scope: task-docs'));

    // 충돌 scope 는 실행 전 거부 — 프롬프트는 문서를 보는데 diff 로 기록하면 거짓 기록.
    const c = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'simplifier', scope: 'worktree' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(c.exitCode, 1);
    assert.equal(prompts.length, 1, '거부 경로는 엔진을 돌리지 않는다');
    assert.equal((await readTaskMeta(dir, 'tester', 'demo')).reviews.length, 1);
    void logs;
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('testcritic 은 --rubric 으로 루브릭을 고르고 kind 는 그대로다 — 조합이 틀리면 실행 전에 거부한다', async () => {
  const { dir, taskDir } = await makeFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'C1 pass', stderr: '' }; };
  const { logs, restore } = captureLogs();
  try {
    let r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'testcritic' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.exitCode, 1, 'rubric 없는 testcritic 은 거부');
    assert.ok(logs.some(l => l.includes('--rubric')), '사유가 --rubric 을 가리킨다');
    r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'testcritic', rubric: 'bogus' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.exitCode, 1, '열거 밖 rubric');
    r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'adversarial', rubric: 'unit' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.exitCode, 1, 'testcritic 아닌 프레이밍에 rubric');
    assert.equal(prompts.length, 0, '거부 세 경로 모두 엔진을 돌리지 않는다');
    assert.deepEqual((await readTaskMeta(dir, 'tester', 'demo')).reviews, []);

    r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'testcritic', rubric: 'component' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.result.recorded, true);
    const meta = await readTaskMeta(dir, 'tester', 'demo');
    assert.equal(meta.reviews[0].kind, 'custom-testcritic', 'kind 는 rubric 과 무관');
    assert.equal(meta.reviews[0].rubric, 'component');
    assert.equal(meta.reviews[0].scope, 'worktree', 'git target 은 종전 scope 결정');
    assert.ok(prompts[0].includes('C1 [BLOCKER]') && !prompts[0].includes('T1 [BLOCKER]'), '고른 루브릭만');
    assert.ok(prompts[0].includes('docs/tester/demo/demo-artifact.md'), 'artifact 경로 치환');
    assert.ok((await readFile(join(taskDir, 'demo-artifact.md'), 'utf8')).includes('· rubric: component ·'), 'artifact 정보 줄에 rubric');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('git target 프레이밍은 task-docs scope 를 받지 않고, --prompt-file 은 템플릿을 override 한다', async () => {
  const { dir } = await makeFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const { logs, restore } = captureLogs();
  try {
    let r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'adversarial', scope: 'task-docs' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.exitCode, 1, 'adversarial 은 git 을 보므로 task-docs 로 기록할 수 없다');
    assert.equal(prompts.length, 0);

    const promptFile = join(dir, 'p.txt');
    await writeFile(promptFile, 'MY OWN PROMPT\n');
    r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'testcritic', 'prompt-file': promptFile }, taskArgs: ['custom', 'f'] }, { runEngine }));
    assert.equal(r.result.recorded, true, 'override 경로에서는 rubric 이 없어도 된다');
    assert.equal(prompts[0], 'MY OWN PROMPT\nf', '파일 내용이 프롬프트, 템플릿은 쓰지 않는다');
    assert.equal((await readTaskMeta(dir, 'tester', 'demo')).reviews[0].kind, 'custom-testcritic');
    void logs;
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});

test('프레이밍 문서 7종과 verify 힌트에 "프롬프트를 파일에 쓰고 --prompt-file" 지시가 남아 있지 않다', async () => {
  for (const doc of new Set(FRAMING_TEMPLATES.map(t => t.doc))) {
    const text = await readFile(new URL(`../${doc}`, import.meta.url), 'utf8');
    assert.ok(!/파일에 쓰고|--prompt-file <path>/.test(text), `${doc}: 옮겨 쓰기 지시 부재`);
  }
  const task = await readFile(new URL('../src/commands/task.mjs', import.meta.url), 'utf8');
  assert.ok(!task.includes('--prompt-file <프롬프트>'), 'verify 힌트가 파일 경로를 요구하지 않는다');
  const review = await readFile(new URL('../commands/harness-review.md', import.meta.url), 'utf8');
  assert.ok(!review.includes('자기 프롬프트를 파일에 두고'), 'harness-review.md 5단계');
});

test('R2-S7: --framing scenario 는 kind <engine>-scenario 로 기록하고 src 템플릿(spec·artifact 경로 치환)을 엔진에 넘긴다', async () => {
  const { dir } = await makeFixture();
  const prompts = [];
  const runEngine = async ({ prompt }) => { prompts.push(prompt); return { exitCode: 0, stdout: 'ok', stderr: '' }; };
  const { restore } = captureLogs();
  try {
    const r = await withExit(() => runReview({ targetDir: dir, flags: { framing: 'scenario' }, taskArgs: ['custom'] }, { runEngine }));
    assert.equal(r.result.recorded, true);
    const entry = (await readTaskMeta(dir, 'tester', 'demo')).reviews[0];
    assert.equal(entry.kind, 'custom-scenario');
    assert.equal(entry.scope, 'worktree', 'git target — 종전 scope 결정');
    const { template } = findFramingTemplate('scenario');
    assert.equal(template.doc, 'commands/harness-review.md', '미러는 harness-review.md');
    // 엔진에 간 프롬프트 전체 == 문서 미러 블록에 CLI 치환을 손으로 적용한 값. src 를 거치지 않고 문서에서
    // 기대값을 만들어야 "미러와 같은 템플릿"(spec S7 Then)을 증명한다 — 부분 includes 는 문장 삭제를 놓친다.
    const doc = await readFile(new URL('../commands/harness-review.md', import.meta.url), 'utf8');
    const block = doc.slice(doc.indexOf(promptMarker({ framing: 'scenario' }))).match(/```text\n([\s\S]*?)\n```/)[1];
    const expected = block
      .replace('<working tree changes | diff against <base>>', 'working tree changes')
      .replace('<spec path>', 'docs/tester/demo/demo-spec.md')
      .replace('<artifact path>', 'docs/tester/demo/demo-artifact.md')
      .replace(' <focus arguments, if any>', '');
    assert.equal(prompts[0], expected, '엔진 프롬프트 == 치환한 문서 미러');
    assert.ok(expected.includes('E1 [BLOCKER]') && expected.includes('exit 0만으로는 pass가 아니다'), '미러 블록을 실제로 읽었다');
  } finally { restore(); await rm(dir, { recursive: true, force: true }); }
});
