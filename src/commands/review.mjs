// `harness-team review` — 리뷰 엔진의 실행과 증거 기록을 harness가 소유한다.
//
// 지금까지 리뷰 증거는 에이전트가 artifact에 손으로 append한 마커 한 줄이었고, done 가드는
// 그 줄만 읽었다. "리뷰를 돌리지 않고 마커만 쓰기"가 절차 안의 한 단계를 건너뛰는 지름길이었다.
// 이 명령은 그 지름길을 없앤다 — 엔진을 여기서 돌리고, **성공(exit 0)한 실행만** harness 소유
// meta의 `reviews[]`에 기록한다. 가드의 `verify: required`는 그 배열을 읽는다. 위조(meta를 손으로
// 고치기)는 막지 않는다 — 그건 done-guard-window가 `--force`와 같은 고의로 분류한 범주이고 가드의
// 위협 모델(망각·실수) 밖이다.
//
// 엔진 runner 표·scope 규칙의 정본은 commands/harness-review.md다. 이 파일은 그 표를 코드로 옮긴
// 것이고, 공용 프롬프트 상수는 pin 테스트가 문서와 동기화한다. 검증 프레이밍 프롬프트 7 템플릿은
// review-prompts.mjs 가 정본이고 각 커맨드 문서의 text 블록이 미러다(같은 pin).

import { join, resolve } from 'node:path';
import { readFile, access, constants } from 'node:fs/promises';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { exists, writeText } from '../fsx.mjs';
import { readActive, taskArtifactTemplate, VERIFY_KIND_SUFFIXES, handoffRelPaths, parsePorcelainPaths, repoPrefix, parseDoneEvidenceDeclaration } from './task.mjs';
import { readTaskMeta, writeTaskMeta } from './summary.mjs';
import { RUBRICS, findFramingTemplate } from './review-prompts.mjs';
import { resolveDefaultRef } from './remote-task.mjs';
import { taskFileRel, taskFilePath } from '../task-paths.mjs';
import { buildEnvelope, buildErrorPacket, emitObservation, renderErrorPacket } from '../observation.mjs';
import { readConfigStrict } from '../user-config.mjs';
import { ENGINES, REVIEWERS_REL, modelIssue, loadReviewersConfig, findProfile } from '../reviewers-config.mjs';

const pexec = promisify(execFile);

export { ENGINES };
// probe 폴백 체인. custom은 체인에 없다 — 엔진 인자나 custom 프로필(task·개인·default)로만 고른다.
export const PROBE_CHAIN = ['codex', 'claude'];
// 체인 끝(claude)에 default 프로필이 없을 때 쓰는 모델.
export const FALLBACK_CLAUDE_MODEL = 'opus';
// artifact에 넣는 출력 상한. 초과분은 잘라내고 잘랐다고 적는다 — 조용한 절단은 "다 봤다"로 읽힌다.
export const REVIEW_OUTPUT_MAX_BYTES = 16 * 1024;

// 공용 리뷰 프롬프트 — commands/harness-review.md 3단계의 text 블록과 한 글자도 다르지 않아야 한다
// (tests/review-command.test.mjs가 pin). `<scope>`와 `<focus>`만 채운다.
export const REVIEW_PROMPT_TEMPLATE = [
  'You are performing an independent read-only code review of this repository.',
  'Scope: <working tree changes | diff against <base>>. Inspect the changes yourself with git (git status, git diff).',
  'Do not modify anything. Report findings ranked by severity (P1 blocking / P2 should-fix / P3 nit),',
  'each with file:line and a one-line rationale, then a final verdict.',
  'If nothing significant is found, say so explicitly. <focus arguments, if any>',
].join('\n');

// claude 엔진(plan 모드) 세션의 사실 — 리뷰어가 모르면 "기록하지 못했다"는 설명에 출력을 쓰거나 기록을 다른 곳에
// 남긴다(claude 엔진 기록 22회 중 2회, 2026-12-12 harness-audit). 기록은 runReview 가 한다. codex·custom 엔진과
// --prompt-file(사용자가 쓴 프롬프트)에는 붙이지 않는다 — 그 세션의 사실은 이 문장과 다를 수 있다.
export const CLAUDE_REVIEW_SESSION_FACTS = 'This review runs in Claude Code plan mode. '
  + 'Commands that need approval (most test suites, for example) are not available here, '
  + 'so state in your verdict what you could not verify; the author runs them. '
  + 'The harness CLI records your reply in the task artifact, so do not try to write it there yourself.';

export function withReviewSessionFacts({ engine, prompt, promptText = null }) {
  return engine === 'claude' && promptText === null ? `${CLAUDE_REVIEW_SESSION_FACTS}\n${prompt}` : prompt;
}

// template 은 프레이밍 템플릿(review-prompts.mjs)의 본문 — 없으면 공용 프롬프트. taskPaths 는 활성 task 의
// spec/plan/artifact 상대 경로: task-docs·shipcheck·testcritic 템플릿이 엔진에게 읽으라고 지시하는 자리를
// CLI 가 채운다(에이전트가 경로를 써 넣던 일이 사라진다). promptText(--prompt-file)가 있으면 둘 다 무시한다.
export function buildPrompt({ scope, base, mergeBase = null, focus = [], promptText = null, template = null, taskPaths = null }) {
  const focusText = focus.join(' ').trim();
  if (promptText !== null) {
    return focusText ? `${promptText.trimEnd()}\n${focusText}` : promptText;
  }
  // worktree 의 fill 은 placeholder 의 선택지 이름(`working tree changes`)으로 시작한다 — 리터럴과 문서 미러를 바꾸지 않아도
  // 참이다. merge-base 는 sha 로 준다: ref 만 주면 리뷰어가 `git diff <base>`(tip 비교)로 base 쪽 drift 까지 끌고 온다.
  // worktree 는 mergeBase 가 없으면(degrade) 종전 문구 — 미커밋만. diff 범위는 mergeBase..HEAD 다(미커밋 제외 — `--scope diff` 로
  // dirty 트리에서 불러도 같다). 같은 이유로 그 sha 를 준다(PR #210 codex P2 오탐: tip 비교로 분기 뒤 base 쪽 수정을 '제거'로
  // 읽었다). 못 잡으면 종전 문구.
  const scopeText = scope === 'diff'
    ? (mergeBase ? `diff against ${base} — the commits since ${mergeBase}, the merge base with ${base} (git diff ${mergeBase} HEAD)` : `diff against ${base}`)
    : mergeBase ? `working tree changes since ${mergeBase}, the merge base with ${base} — committed and uncommitted, including untracked files (git diff ${mergeBase}; git status)`
      : 'working tree changes';
  let text = (template ?? REVIEW_PROMPT_TEMPLATE)
    .replace('<working tree changes | diff against <base>>', scopeText)
    .replace(' <focus arguments, if any>', focusText ? ` ${focusText}` : '');
  if (taskPaths) {
    text = text
      .replace('<spec path>', taskPaths.spec)
      .replace('<plan path>', taskPaths.plan)
      .replace('<artifact path>', taskPaths.artifact);
  }
  return text;
}

// kind = <engine> 또는 <engine>-<프레이밍>. 프레이밍은 verify allowlist 안에서만 — 열거 밖 접미사를
// 기록하면 verify 가드가 세지 않는 마커가 조용히 생긴다.
export function buildReviewKind(engine, framing) {
  if (framing === undefined || framing === null) return { kind: engine };
  if (!VERIFY_KIND_SUFFIXES.includes(framing)) {
    return { error: `--framing ${framing} 은 검증 프레이밍 열거 밖 (허용: ${VERIFY_KIND_SUFFIXES.join('·')})` };
  }
  return { kind: `${engine}-${framing}` };
}

// 치환의 안전은 `{prompt}` 가 **독립 토큰**일 때만 성립한다. 템플릿 작성자가 `echo '{prompt}'` 처럼
// 자기 따옴표 안에 넣으면 그 따옴표가 치환 결과의 첫 `'` 와 짝을 이뤄 나머지가 인용 밖으로 나온다 —
// 프롬프트(focus·--prompt-file, 곧 사용자 입력)가 셸 명령이 된다. 그래서 자리를 검사해 거부한다.
export function promptPlaceholderIsBare(template) {
  const occurrences = [...template.matchAll(/\{prompt\}/g)];
  if (!occurrences.length) return false;
  return occurrences.every(m => {
    const before = template[m.index - 1];
    const after = template[m.index + m[0].length];
    return (before === undefined || /\s/.test(before)) && (after === undefined || /\s/.test(after));
  });
}

// custom 엔진 `{prompt}` 치환 계약: POSIX 단일 인용 리터럴 하나. 내부 `'`는 `'\''`.
export function posixSingleQuote(s) {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

// 출력 안의 백틱 런보다 긴 fence를 골라 artifact 안에서 코드 블록이 깨지지 않게 한다.
export function fenceFor(text) {
  let longest = 0;
  for (const m of text.matchAll(/`+/g)) longest = Math.max(longest, m[0].length);
  return '`'.repeat(Math.max(3, longest + 1));
}

export function truncateOutput(output, max = REVIEW_OUTPUT_MAX_BYTES) {
  const bytes = Buffer.byteLength(output, 'utf8');
  if (bytes <= max) return { text: output, bytes, truncated: false };
  const head = Buffer.from(output, 'utf8').subarray(0, max).toString('utf8');
  return {
    text: `${head}\n… (truncated: ${bytes} bytes total, first ${max} shown)`,
    bytes,
    truncated: true,
  };
}

export function renderReviewMarker({ kind, scope, tip, at }) {
  return `<!-- harness:review kind=${kind} scope=${scope} tip=${tip} at=${at} -->`;
}

// model: 키가 없으면(구 호출) 표기하지 않고, null 은 엔진 기본 모델이라 `default` 로 적는다.
export function renderReviewBlock({ kind, engine, model, scope, base, mergeBase, tip, at, output, rubric }) {
  const { text, bytes, truncated } = truncateOutput(output);
  const fence = fenceFor(text);
  return [
    '',
    `### ${at} — ${kind} (harness-team review)`,
    '',
    `- engine: ${engine}${model !== undefined ? ` · model: ${model ?? 'default'}` : ''} · scope: ${scope}${base !== undefined ? ` · base: ${base ?? 'none'}${mergeBase ? ` · mergeBase: ${mergeBase}` : ''}` : ''}${rubric ? ` · rubric: ${rubric}` : ''} · tip: ${tip} · exit 0 · ${bytes} B${truncated ? ' (artifact에는 앞부분만)' : ''}`,
    '',
    fence + 'text',
    text.trimEnd(),
    fence,
    '',
    renderReviewMarker({ kind, scope, tip, at }),
    '',
  ].join('\n');
}

// 리뷰 블록의 자리 — 기본 artifact 템플릿에서 `## Reviews` 는 `## Learnings` 앞에 있다. EOF 에 붙이면
// 리뷰가 `## Learnings` 아래에 쌓여 두 절의 의미가 뒤집힌다 (2026-09-11 codex 리뷰 P3).
// **fence 를 세는 이유**: 블록 안에는 엔진 출력이 그대로 들어가고, 이 저장소를 리뷰하면 그 출력에
// `## Learnings` 문자열이 들어온다(템플릿·가드 코드에 있는 문자열이다). fence 를 무시하면 두 번째
// 리뷰부터 이전 리뷰의 출력 한가운데를 찍어 파일을 깨뜨린다.
// `runRetro` 가 EOF 에 붙이는 `## Learnings (<date>)` 절도 헤딩이므로 **첫 번째** 헤딩 앞에만 넣는다.
export function insertReviewBlock(artifact, block) {
  return insertBeforeHeading(artifact, block, /^## Learnings\b/);
}

// fence 밖 첫 `pattern` 헤딩 앞에 block 을 넣는다. 헤딩이 없으면 EOF. `diagram record` 가 `## Reviews`
// 앞(= `## 결과` 절의 끝)에 한 줄을 넣을 때 같은 fence 추적을 쓴다 — 두 벌이면 fence 규칙이 갈린다.
export function insertBeforeHeading(artifact, block, pattern) {
  const lines = artifact.split('\n');
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      // 닫는 fence 는 같은 문자로, 연 길이 이상이어야 한다 (CommonMark).
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && !line.slice(open[0].length).trim()) fence = null;
      continue;
    }
    if (open) { fence = open[1]; continue; }
    if (pattern.test(line)) {
      const head = lines.slice(0, i).join('\n').replace(/\s+$/, '');
      const tail = lines.slice(i).join('\n');
      return `${head}\n${block.replace(/^\n+/, '\n')}\n${tail}`;
    }
  }
  return artifact + block;
}

// PATH 탐색. 문서의 `command -v`와 같은 질문 — 실행 가능한 파일이 PATH에 있는가.
// `cwd` 는 **상대 경로 토큰의 기준**이다. 엔진은 `targetDir` 에서 실행되므로(`runEngine` 의 spawn cwd)
// preflight 도 같은 기준으로 봐야 한다 — process cwd 로 보면 `--target` + `./tool` 조합에서 실행
// 가능한 reviewer 를 "PATH 에 없음"으로 오거부한다 (2026-09-11 codex 리뷰 P3).
export async function which(name, env = process.env, cwd = process.cwd()) {
  // 경로가 주어지면(custom.command 의 첫 토큰이 `./tool`·`/opt/x` 인 경우) PATH 를 보지 않고 그 파일을 본다.
  if (name.includes('/')) {
    const path = resolve(cwd, name);
    try { await access(path, constants.X_OK); return path; } catch { return null; }
  }
  for (const dir of (env.PATH || '').split(':').filter(Boolean)) {
    // PATH 항목 자체가 상대 경로(`.`·`../bin`)일 수 있다 — 그것도 실행 기준(cwd)으로 푼다.
    // 여기서만 process cwd 로 풀면 첫 토큰 경로는 고쳐 놓고 PATH 항목에서 같은 버그가 남는다.
    const candidate = resolve(cwd, dir, name);
    try {
      await access(candidate, constants.X_OK);
      return candidate;
    } catch { /* next */ }
  }
  return null;
}

async function readReviewersConfig(targetDir) {
  try {
    return JSON.parse(await readFile(join(targetDir, '.harness', 'reviewers.json'), 'utf8'));
  } catch {
    return null;
  }
}

// 엔진 결정 — harness-review.md 1단계. 반환: { engine, command? } 또는 { error, ... }.
export async function resolveEngine(requested, { targetDir, which: probe = which } = {}) {
  if (requested === 'custom') {
    const cfg = await readReviewersConfig(targetDir);
    const template = cfg && cfg.custom && typeof cfg.custom.command === 'string' ? cfg.custom.command : null;
    if (!template || !template.includes('{prompt}')) {
      return { error: '.harness/reviewers.json 의 custom.command 가 없거나 {prompt} 자리가 없음 — { "custom": { "command": "mycli review --readonly {prompt}" } } 형태로 설정 (read-only 커맨드여야 한다)' };
    }
    if (!promptPlaceholderIsBare(template)) {
      return { error: `custom.command 의 {prompt} 는 공백으로 둘러싸인 독립 토큰이어야 함 (예: "mycli review {prompt}") — 따옴표나 다른 문자에 붙어 있으면 단일 인용 치환이 깨져 프롬프트 내용이 셸 명령으로 해석될 수 있다: ${JSON.stringify(template)}` };
    }
    const head = template.trim().split(/\s+/)[0];
    // 상대 경로 토큰은 실행 위치(targetDir) 기준으로 판정한다 — 실행과 preflight 의 기준을 맞춘다.
    if (!(await probe(head, process.env, targetDir))) return { error: `custom.command 의 첫 토큰 "${head}" 이 PATH 에 없음` };
    return { engine: 'custom', command: template };
  }
  if (requested) {
    if (!ENGINES.includes(requested)) return { error: `알 수 없는 엔진 "${requested}" (허용: ${ENGINES.join('|')})` };
    if (!(await probe(requested, process.env, targetDir))) return { error: `${requested} CLI 가 PATH 에 없음 — 설치·인증 상태를 공식 문서로 확인` };
    return { engine: requested };
  }
  // 엔진 probe 도 같은 기준을 쓴다 — 한 자리만 고치면 상대 PATH 항목에서 기준이 갈린다.
  for (const candidate of PROBE_CHAIN) {
    if (await probe(candidate, process.env, targetDir)) return { engine: candidate, probed: true };
  }
  return { error: `probe 폴백 체인(${PROBE_CHAIN.join(' → ')})에서 가용 엔진을 찾지 못함` };
}

// 리뷰어 결정 — harness-review.md 1단계의 우선순위. ① 위치 인자 엔진(+ `--model`)은 완전 명시라 프로필을 읽지 않는다.
// ② task 프로필(spec Done evidence `"reviewer"`) ③ 개인 설정(`.harness/config.json` `reviewer`) ④ probe 체인의 claude 앞 엔진
// ⑤ reviewers.json `"default"` → claude/opus. ②·③ 은 사람이 고른 것이라 엔진이 PATH 에 없거나 설정이 깨졌으면 error 다 —
// 조용히 내려가면 "이 리뷰어"가 거짓이 된다(위치 인자 엔진과 같은 규칙). ④ 에서 고른 엔진이 default 프로필의 엔진이면
// 그 프로필(모델 포함)을 쓴다. `resolveEngine` 의 반환 모양은 그대로 두고 그 위에 얹는다.
// spec: 활성 task 의 spec 본문(없으면 null). 반환: { engine, command?, model, profile?, source?, probed? } 또는 { error, profileError? }.
export async function resolveReviewer({ requested, model = null, spec = null, targetDir, which: probe = which } = {}) {
  if (requested) {
    const resolved = await resolveEngine(requested, { targetDir, which: probe });
    return resolved.error ? resolved : { ...resolved, model };
  }
  let taskProfile;
  if (spec !== null) {
    const evidence = parseDoneEvidenceDeclaration(spec);
    if (evidence.status === 'invalid') {
      return { error: `spec 의 \`## Done evidence\` 선언이 올바르지 않아 task 프로필을 판정할 수 없음 (${evidence.reason})`, profileError: true };
    }
    taskProfile = evidence.reviewer;
  }
  const loaded = await loadReviewersConfig(targetDir);
  if (loaded.error) return { error: loaded.error, profileError: true };

  const useProfile = async (name, profile, source) => {
    const resolved = await resolveEngine(profile.engine, { targetDir, which: probe });
    if (resolved.error) return { error: `프로필 "${name}"(${source}): ${resolved.error}` };
    return { ...resolved, model: profile.model ?? null, profile: name, source };
  };

  if (taskProfile !== undefined) {
    const profile = findProfile(loaded.config, taskProfile);
    if (!profile) {
      return { error: `task spec 이 고른 리뷰 프로필 "${taskProfile}" 이 ${REVIEWERS_REL} profiles 에 없음`, profileError: true };
    }
    return useProfile(taskProfile, profile, 'task');
  }

  // 개인 설정 — 팀원마다 다른 값. 프로필 이름이 먼저이고, 없으면 엔진 이름으로 읽는다.
  let personal;
  try { personal = (await readConfigStrict(targetDir)).reviewer; } catch (err) {
    return { error: err.message, profileError: true };
  }
  if (personal !== undefined) {
    const profile = typeof personal === 'string' ? findProfile(loaded.config, personal) : null;
    if (profile) return useProfile(personal, profile, 'personal');
    if (!ENGINES.includes(personal)) {
      return { error: `.harness/config.json 의 reviewer ${JSON.stringify(personal)} 는 ${REVIEWERS_REL} profiles 이름도 엔진(${ENGINES.join('|')})도 아님`, profileError: true };
    }
    const resolved = await resolveEngine(personal, { targetDir, which: probe });
    if (resolved.error) return { error: `개인 설정 reviewer "${personal}": ${resolved.error}` };
    return { ...resolved, model: null, source: 'personal' };
  }

  const defaultName = loaded.config?.default;
  const fallback = defaultName === undefined ? null : findProfile(loaded.config, defaultName);
  for (const candidate of PROBE_CHAIN.filter(e => e !== 'claude')) {
    if (!(await probe(candidate, process.env, targetDir))) continue;
    if (fallback?.engine === candidate) return useProfile(defaultName, fallback, 'default');
    return { engine: candidate, probed: true, model: null };
  }
  if (fallback) {
    const resolved = await useProfile(defaultName, fallback, 'default');
    if (!resolved.error) return resolved;
  }
  if (await probe('claude', process.env, targetDir)) return { engine: 'claude', probed: true, model: FALLBACK_CLAUDE_MODEL };
  return { error: `probe 폴백 체인(${PROBE_CHAIN.join(' → ')})에서 가용 엔진을 찾지 못함` };
}

// env 는 호출 하나에만 준다 — 기본값(undefined)은 process.env 그대로다.
async function git(targetDir, args, env) {
  const { stdout } = await pexec('git', ['-C', targetDir, ...args], { maxBuffer: 8 * 1024 * 1024, env });
  return stdout;
}

// scope 결정 — harness-review.md 2단계. git이 없거나 저장소가 아니면 worktree로 degrade한다
// (리뷰어는 어차피 파일을 직접 본다). diff가 비면 리뷰할 것이 없다 — 기록하지 않는다.
export async function resolveScope({ targetDir, scope, base }) {
  let tip = 'none';
  try { tip = (await git(targetDir, ['rev-parse', 'HEAD'])).trim() || 'none'; } catch { /* no commits / no git */ }
  if (scope === 'task-docs') return { scope, tip };

  // 하네스가 스스로 쓴 기록 파일은 dirty 로 세지 않는다. 세면 리뷰가 구현 diff 대신 그 기록만 보는 worktree scope 가 된다:
  // - handoff 두 파일(`handoffRelPaths` — done 가드와 같은 집합).
  // - 이 명령이 성공마다 쓰는 `<name>-artifact.md`·`<name>-meta.json`. 커밋 없이 R2 → R3 를 이어 돌리면 두 번째가
  //   worktree 였다(followups 18). artifact 는 사람이 쓰는 SSOT 이기도 해서 손 편집만 있을 때도 diff 로 간다 —
  //   diff 는 커밋된 코드를 보므로 잃는 것이 작다. done 가드는 종결 커밋에 artifact 를 요구하므로 이 둘을 빼지 않는다.
  // 경로를 대조하므로 `-z` 로 읽는다(기본 출력은 비-ASCII 경로를 octal 로 인용한다). 활성 task 가 없으면 하네스는
  // 이 파일들을 쓰지 않으므로 제외도 없다.
  let dirty = null;
  try {
    const paths = parsePorcelainPaths(await git(targetDir, ['status', '--porcelain', '-z']));
    const active = await readActive(targetDir);
    let harnessWritten = new Set();
    if (active && active.user && active.task) {
      const { user, task } = active;
      const prefix = await repoPrefix(targetDir);
      const rels = [...handoffRelPaths(user, task), taskFileRel(user, task, 'artifact.md'), taskFileRel(user, task, 'meta.json')];
      harnessWritten = new Set(rels.map(p => prefix + p));
    }
    dirty = paths.some(p => !harnessWritten.has(p));
  } catch { /* not a git repo */ }
  // worktree 는 base 와의 merge-base 대비 작업 트리 전체다 — merge-base 이후 커밋 + 미커밋 + untracked. 예전엔 base 를
  // 계산하지 않아 리뷰어가 HEAD 대비 미커밋만 봤고, 구현을 커밋한 뒤 문서를 손보다 돌린 리뷰가 커밋된 구현을 통째로 놓친 채
  // 증거로 기록됐다(followups 17). base 를 판정하지 못하면 실패시키지 않고 종전 의미(미커밋만)로 degrade 한다 — 오늘 worktree
  // 리뷰는 어떤 저장소에서도 실패하지 않으므로 error 로 바꾸면 그것이 회귀다. 대신 `degraded` 로 알려 호출부가 경고한다.
  // 사람이 준 `--base` 가 틀린 것만은 degrade 하지 않는다 — 조용히 넘기면 엉뚱한 기준을 기록한다.
  const degrade = reason => ({ scope: 'worktree', base: null, mergeBase: null, tip, degraded: reason });
  if (dirty === null) {
    if (scope === 'diff') return { error: 'git 저장소가 아니라 diff scope 를 계산할 수 없음', errorKind: 'not-git' };
    return degrade('git 저장소가 아님');
  }
  if (scope === 'worktree' || (scope === undefined && dirty)) {
    const resolved = await resolveBase(targetDir, base);
    if (resolved.error) return base ? resolved : degrade(resolved.error);
    const mergeBase = await mergeBaseOf(targetDir, resolved.base);
    if (!mergeBase) return degrade(`${resolved.base} 와 HEAD 의 merge-base 를 계산할 수 없음`);
    return { scope: 'worktree', base: resolved.base, mergeBase, tip };
  }

  const resolved = await resolveBase(targetDir, base);
  if (resolved.error) return resolved;
  const resolvedBase = resolved.base;
  let diff = '';
  // cause 를 git stderr 에서 고르므로(`gitFailureReason`) 이 호출만 C 로케일로 부른다 — 번역되면 `fatal:` 접두를 못 찾는다.
  try { diff = await git(targetDir, ['diff', '--stat', `${resolvedBase}...HEAD`], { ...process.env, LC_ALL: 'C' }); } catch (err) {
    return { error: `diff 계산 실패: ${gitFailureReason(err)}`, errorKind: 'diff-failed' };
  }
  if (!diff.trim()) return { empty: true, base: resolvedBase, tip };
  return { scope: 'diff', base: resolvedBase, mergeBase: await mergeBaseOf(targetDir, resolvedBase), tip };
}

// execFile 오류의 첫 줄은 `Command failed: git -C <절대경로> …` 다 — git 의 실패 사유(`fatal: …`)는 stderr 에 있다.
// 첫 줄을 쓰면 사유가 잘리고 절대경로가 envelope 에 실렸다(followups 22). 마지막 `fatal:`·`error:` 줄을 고른다 — 커밋 없는 HEAD 처럼
// 사용법 안내가 뒤따르면 마지막 줄은 `'git <command> [<revision>...] -- [<file>...]'` 다. 그런 줄이 없으면(로케일 번역 등) 마지막
// 비어 있지 않은 줄, stderr 가 비면(spawn 실패 등) 종전 첫 줄로 떨어진다.
function gitFailureReason(err) {
  const lines = String(err.stderr ?? '').split('\n').map(l => l.trim()).filter(Boolean);
  return lines.findLast(l => /^(fatal|error):/.test(l)) ?? lines.at(-1) ?? err.message.split('\n')[0];
}

// worktree degrade 는 조용히 좁히지 않는다 — review·scope 가 같은 문장으로 알린다.
export function degradeWarningFor(reason) {
  return `base 를 판정하지 못해(${reason}) 커밋된 변경은 리뷰 대상에서 빠졌다 — 미커밋만 본다. 커밋까지 보려면 \`--base <ref>\` 로 다시 실행`;
}

// merge-base 는 리뷰 범위의 기준점이다(diff 의 `<base>...HEAD` 와 같은 점). unborn HEAD·관계없는 히스토리면 null.
async function mergeBaseOf(targetDir, base) {
  try { return (await git(targetDir, ['merge-base', base, 'HEAD'])).trim() || null; } catch { return null; }
}

// base 사다리 — diff·worktree 공용(정본: harness-review.md 2단계). `{ base }` 또는 `{ error, errorKind }`.
// errorKind 는 retry 안내를 고르는 데 쓴다: 사다리가 후보를 못 찾으면 'default-base', 마지막 검증 실패는 사람이 준 `--base`
// 에서만 닿으므로(사다리 후보는 이미 검증을 통과한 것만 채택한다) 'base-missing' 이다.
async function resolveBase(targetDir, base) {
  let resolvedBase = base;
  if (!resolvedBase) {
    // 기본 브랜치는 `origin/HEAD`가 정본이다. 여기서 `origin/main`을 하드코딩했더니 기본 브랜치가
    // master·develop인 저장소에서 base를 `main`으로 잡았다 — 그런 ref가 없으면 죽고, **동명의 낡은
    // 로컬 브랜치가 있으면 엉뚱한 diff를 조용히 리뷰한다.** remote-task가 같은 판정을 이미 올바르게
    // 하고 있었으므로 그 함수를 쓴다(판정을 네 번째로 복제하지 않는다).
    // origin이 없으면 null이 오고, 그때만 `main`으로 떨어진다(origin 없는 저장소의 기존 동작 보존).
    // 후보를 순서대로 훑되 **실재하는 것만** 채택한다. origin/HEAD 는 삭제된 브랜치를 가리키는 채로
    // 남아 있을 수 있고(기본 브랜치 개명·정리 후 흔하다), resolveDefaultRef 는 존재를 확인하지 않는다
    // — remote-task 는 뒤이은 `git show` 실패를 null 로 삼켜 문제가 되지 않았지만 여기는 그 뒤처리가 없다.
    let hasOrigin = false;
    try { hasOrigin = (await git(targetDir, ['remote'])).split('\n').some(r => r.trim() === 'origin'); }
    catch { /* git 없음 — 아래 로컬 폴백 */ }

    // 로컬 `main` 은 **origin 이 아예 없을 때만** 안전한 기준이다. origin 이 있는데 그 기본 브랜치를
    // 못 찾았다면 로컬 브랜치로 때우는 순간, 기본 브랜치가 develop 인 저장소에서 낡은 로컬 main 을
    // 상대로 조용히 엉뚱한 diff 를 리뷰한다 — 이 판정이 없애려던 바로 그 실패 모드다. 모르면 묻는다.
    // origin 후보는 전체 ref 로 쓴다 — 짧은 `origin/main` 은 같은 이름의 로컬 브랜치로 먼저 풀리고, 이 base 는
    // 프롬프트로 리뷰어에게도 넘어가 그쪽 `git diff` 까지 엉뚱한 트리를 본다.
    const candidates = hasOrigin
      ? [await resolveDefaultRef(targetDir), 'origin/main', 'origin/master'].map(ref => ref && `refs/remotes/${ref}`)
      : ['main'];
    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        await git(targetDir, ['rev-parse', '--verify', '--quiet', candidate]);
        resolvedBase = candidate;
        break;
      } catch { /* 다음 후보 */ }
    }
    if (!resolvedBase) {
      return {
        error: hasOrigin
          ? 'origin 의 기본 브랜치를 판정하지 못함 — `--base <ref>` 로 기준을 직접 주거나 `git remote set-head origin -a` 로 origin/HEAD 를 설정할 것 (로컬 브랜치로 때우면 엉뚱한 diff 를 조용히 리뷰한다)'
          : 'base ref "main" 를 찾을 수 없음',
        errorKind: 'default-base',
      };
    }
  }
  try {
    await git(targetDir, ['rev-parse', '--verify', '--quiet', resolvedBase]);
  } catch {
    return { error: `base ref "${resolvedBase}" 를 찾을 수 없음`, errorKind: 'base-missing' };
  }
  return { base: resolvedBase };
}

function run(cmd, args, { cwd }) {
  return new Promise((resolve, reject) => {
    // stdin은 닫는다 — codex exec 는 stdin 이 열려 있으면 추가 입력을 기다리며 영원히 멈춘다
    // (`< /dev/null` 계약). 다른 엔진에도 해가 없다.
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    child.stdout.on('data', c => out.push(c));
    child.stderr.on('data', c => err.push(c));
    child.on('error', reject);
    child.on('close', code => resolve({
      exitCode: code ?? 1,
      stdout: Buffer.concat(out).toString('utf8'),
      stderr: Buffer.concat(err).toString('utf8'),
    }));
  });
}

// 엔진 runner 표 — commands/harness-review.md 그대로(pin 테스트). model 이 null 이면 모델 인자를 넣지 않는다 —
// 모델을 고르지 않은 실행의 argv 는 이 기능 이전과 바이트 단위로 같다. 값은 `modelIssue` 를 통과한 것만 온다.
// claude 는 `--output-format json` 으로 돌린다 — 리뷰 본문은 `result` 에, 세션 id·비용 추정치는 같은 객체에 온다.
// text 출력에는 둘 다 없어 리뷰 한 회의 비용을 기록할 길이 없었다(2026-12-12 harness-audit, Opus 5.5 대상).
export function engineArgv(engine, { prompt, model = null }) {
  if (engine === 'codex') return ['exec', '--sandbox', 'read-only', ...(model ? ['-m', model] : []), prompt];
  if (engine === 'claude') return ['-p', '--permission-mode', 'plan', '--output-format', 'json', ...(model ? ['--model', model] : []), prompt];
  throw new Error(`engineArgv: argv 를 만드는 엔진이 아님 — ${engine}`);
}

export async function runEngine({ engine, command, prompt, model = null, targetDir }) {
  if (engine === 'codex' || engine === 'claude') return run(engine, engineArgv(engine, { prompt, model }), { cwd: targetDir });
  // custom: {prompt} 를 POSIX 단일 인용 리터럴로 치환해 sh -c. 치환 외의 문자열은 추가·해석하지 않는다.
  return run('sh', ['-c', command.split('{prompt}').join(posixSingleQuote(prompt))], { cwd: targetDir });
}

function tailLines(text, n = 20) {
  const lines = text.trimEnd().split('\n').filter(l => l.length);
  return lines.slice(-n);
}

// claude `--output-format json` 결과 → 리뷰 본문 + 기록할 실행 정보 + 실행 오류 여부. 문서가 보장한 필드(`result`·
// `session_id`·`total_cost_usd`)와 `is_error`만 읽는다 — `is_error` 는 tests/sim 이 같은 판정(`!json?.is_error`)에 쓰는 선례가
// 있고 2026-12-12 실측 결과에도 있다. exit 0 이어도 `is_error: true` 면 그 `result` 는 오류 문장이지 리뷰가 아니다(리뷰 P2).
// JSON 이 아니거나 `result` 가 문자열이 아니면 stdout 을 그대로 본문으로 쓴다 — 종전(text 출력)과 같은 결과라 파싱 실패가
// 리뷰를 잃게 하지 않는다. 비용은 CLI 의 클라이언트 측 추정치다.
export function unwrapClaudeJson(stdout) {
  let parsed;
  try { parsed = JSON.parse(stdout); } catch { return { text: stdout, accounting: {}, isError: false }; }
  if (!parsed || typeof parsed !== 'object') return { text: stdout, accounting: {}, isError: false };
  const isError = parsed.is_error === true;
  if (typeof parsed.result !== 'string') return { text: stdout, accounting: {}, isError };
  const accounting = {};
  if (typeof parsed.session_id === 'string') accounting.sessionId = parsed.session_id;
  if (typeof parsed.total_cost_usd === 'number') accounting.costUsd = parsed.total_cost_usd;
  return { text: parsed.result, accounting, isError };
}

// scope 오류의 retry 는 원인 종류(`resolveScope` 의 errorKind)로 고른다. 한 문장으로 두었더니 `--scope worktree --base <없는 ref>`
// 에 이미 준 `--scope worktree` 를 다시 권했다 — worktree 도 사람이 준 base 가 없으면 같은 오류다(followups 19).
// 모르는 종류는 'default-base' 문장으로 떨어진다.
const SCOPE_ERROR_RETRY = {
  'base-missing': '존재하는 `--base <ref>` 를 주고 다시 실행',
  'default-base': '`--scope worktree` 를 명시하거나 존재하는 `--base <ref>` 를 주고 다시 실행',
  // git 저장소가 아니면 base 를 줘도 같은 오류다 — worktree 만 base 검사 전에 degrade 한다.
  'not-git': '`--scope worktree` 를 명시해 다시 실행',
  // base 는 이미 존재한다. 흔한 실패는 merge-base 가 없을 때다(관계없는 히스토리·커밋 없는 HEAD).
  'diff-failed': 'HEAD 와 공통 조상이 있는 `--base <ref>` 를 주거나(`git merge-base <ref> HEAD` 로 확인) `--scope worktree` 로 다시 실행 — worktree 는 merge-base 를 못 잡으면 미커밋만 본다',
};

function emitError(json, summary, packet) {
  process.exitCode = 1;
  if (json) {
    emitObservation(buildEnvelope({ command: 'review', status: 'error', summary, error: packet }));
  } else {
    console.log(`✗ review: ${summary}`);
    for (const line of renderErrorPacket(packet)) console.log(line);
  }
  return { recorded: false, error: summary };
}

// 실행할 리뷰어를 알려 주기만 한다. CLI 는 에이전트가 비대화형으로 부르므로 스스로 묻지 못한다 — 확인은 명령 문서가
// 사용자에게 받고, 동의한 값을 `command` 그대로(위치 인자 엔진 + --model) 실행한다.
async function emitProposal(json, resolved, { targetDir, which: probe }) {
  const { engine, model = null, profile = null, probed = false } = resolved;
  const source = resolved.source ?? (probed ? 'probe' : 'argument');
  const available = [];
  for (const candidate of PROBE_CHAIN) {
    if (await probe(candidate, process.env, targetDir)) available.push(candidate);
  }
  const command = `harness-team review ${engine}${model ? ` --model ${model}` : ''}`;
  const summary = `제안: ${engine}${model ? ` · ${model}` : ''} (${source}${profile ? ` · 프로필 ${profile}` : ''}) — 실행하지 않았다`;
  if (json) {
    emitObservation(buildEnvelope({
      command: 'review',
      status: 'success',
      summary,
      nextActions: [`사용자에게 확인한 뒤 \`${command}\``],
      extra: { recorded: false, proposal: { engine, model, profile, source, command }, available },
    }));
  } else {
    console.log(`review: ${summary}`);
    console.log(`available: ${available.join(', ') || '(none)'}`);
    console.log(`next: 사용자에게 확인한 뒤 \`${command}\``);
  }
  return { recorded: false, reason: 'proposal', engine, model, source };
}

export async function runReview(ctx, deps = {}) {
  const flags = ctx.flags || {};
  const json = !!flags.json;
  const positional = ctx.taskArgs || [];
  const requestedEngine = ENGINES.includes(positional[0]) ? positional[0] : undefined;
  const focus = requestedEngine ? positional.slice(1) : positional;

  const active = await readActive(ctx.targetDir);
  // --propose 는 판정만 한다(실행·기록 없음) — 활성 task 가 없어도 답할 수 있다.
  const propose = !!flags.propose;
  if (!propose && (!active || !active.task)) {
    return emitError(json, '활성 task 없음', buildErrorPacket({
      cause: '.harness/active.json 에 활성 task가 없어 리뷰 증거를 기록할 곳이 없음',
      retry: '`harness-team task <name>` 로 task를 활성화한 뒤 다시 실행',
      alternatives: ['기록 없이 리뷰만 보려면 엔진 CLI를 직접 실행한다 — 단 그 결과는 done 가드에 보이지 않는다'],
      safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
      stop: 'task가 하나도 없으면 먼저 task를 생성하라',
    }));
  }

  // --rubric 은 testcritic 의 루브릭 선택자다. 열거 밖·다른 프레이밍과의 조합은 엔진을 고르기 전에 거른다.
  const rubric = flags.rubric;
  if (rubric !== undefined) {
    if (!RUBRICS.includes(rubric)) {
      return emitError(json, `알 수 없는 rubric "${rubric}"`, buildErrorPacket({
        cause: `--rubric ${rubric} 은 허용 값(${RUBRICS.join('|')}) 밖`,
        retry: '허용 값 중 하나로 다시 실행',
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: 'rubric 값을 지어내지 말 것',
      }));
    }
    if (flags.framing !== 'testcritic') {
      return emitError(json, '--rubric 은 --framing testcritic 전용', buildErrorPacket({
        cause: `--rubric 은 testcritic 의 루브릭(${RUBRICS.join('·')})을 고르는 선택자인데 framing 이 ${flags.framing ?? '없음'}`,
        retry: '`--framing testcritic --rubric <이름>` 으로 다시 실행하거나 --rubric 을 뺀다',
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: '다른 프레이밍에 rubric 을 기록하지 말 것',
      }));
    }
  }

  // --model 은 위치 인자 엔진에 붙는다(우선순위 ①). 모델 id 는 벤더별이라 probe·프로필이 고른 엔진에 붙이면 다른 벤더로
  // 갈 수 있고, custom 은 셸 템플릿에 실을 자리가 없다. 값은 argv 한 칸으로 엔진에 가므로 실행 전에 검사한다.
  const model = flags.model;
  if (model !== undefined) {
    const cause = requestedEngine === 'custom'
      ? '--model 은 custom 엔진과 함께 쓸 수 없음 — 셸 템플릿(custom.command)에 모델을 실을 자리가 없다'
      : !requestedEngine
        ? '--model 은 엔진 위치 인자(codex|claude)와 함께만 쓴다 — 모델 id 는 엔진마다 달라 probe·프로필이 고른 엔진에 붙이지 않는다'
        : modelIssue(model) && `--model ${JSON.stringify(model)} 은 ${modelIssue(model)}`;
    if (cause) {
      return emitError(json, '--model 을 쓸 수 없음', buildErrorPacket({
        cause,
        retry: '`harness-team review codex|claude --model <id>` 형식으로 다시 실행하거나 --model 을 뺀다',
        alternatives: [`엔진·모델을 팀 기본으로 두려면 ${REVIEWERS_REL} 의 profiles·default 를 쓴다`],
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: '모델 값을 고쳐 지어내지 말 것',
      }));
    }
  }

  // 엔진 생략 경로만 spec 을 읽는다(task 프로필). 위치 인자 엔진은 프로필을 보지 않는다.
  let spec = null;
  if (!requestedEngine && active?.task) {
    // 없는 spec 만 "task 프로필 없음"이다. 권한·I/O 실패를 없음으로 보면 task 가 고른 리뷰어를 조용히 건너뛴다.
    try { spec = await readFile(taskFilePath(ctx.targetDir, active.user, active.task, 'spec.md'), 'utf8'); } catch (err) {
      if (err.code !== 'ENOENT') {
        return emitError(json, '엔진을 결정할 수 없음', buildErrorPacket({
          cause: `${taskFileRel(active.user, active.task, 'spec.md')} 을 읽을 수 없어 task 프로필을 판정할 수 없음: ${err.code || err.message}`,
          retry: 'spec 파일 권한·상태를 확인한 뒤 다시 실행',
          alternatives: ['엔진을 위치 인자로 명시하면 프로필을 보지 않는다: `harness-team review codex` (또는 claude)'],
          safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
          stop: '고른 프로필을 확인하지 못한 채 다른 엔진으로 돌리지 말 것',
        }));
      }
    }
  }
  const resolved = await resolveReviewer({ requested: requestedEngine, model: model ?? null, spec, targetDir: ctx.targetDir, which: deps.which });
  if (resolved.error) {
    return emitError(json, '엔진을 결정할 수 없음', buildErrorPacket({
      cause: resolved.error,
      retry: resolved.profileError
        ? `${REVIEWERS_REL} 의 profiles·default 또는 spec 의 Done evidence "reviewer" 를 고친 뒤 다시 실행`
        : `엔진 CLI를 설치·인증하거나 \`${REVIEWERS_REL}\` 을 설정한 뒤 다시 실행`,
      alternatives: [requestedEngine
        ? '다른 엔진을 명시한다: `harness-team review claude`'
        : '엔진을 위치 인자로 명시하면 프로필을 보지 않는다: `harness-team review codex` (또는 claude)'],
      safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
      stop: '가용 엔진이 없으면 리뷰를 건너뛰지 말고 사용자에게 알릴 것 — 고른 프로필을 다른 엔진으로 바꿔 돌리지 말 것',
    }));
  }
  if (propose) return emitProposal(json, resolved, { targetDir: ctx.targetDir, which: deps.which ?? which });
  const { engine, command } = resolved;

  const kindResult = buildReviewKind(engine, flags.framing);
  if (kindResult.error) {
    return emitError(json, '프레이밍 열거 밖', buildErrorPacket({
      cause: kindResult.error,
      retry: '허용 접미사 중 하나로 다시 실행',
      safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
      stop: '열거 밖 프레이밍을 기록하지 말 것 — verify 가드가 세지 않는 항목이 조용히 생긴다',
    }));
  }
  const { kind } = kindResult;

  // 프레이밍 템플릿 — --prompt-file 이 없을 때만 src 상수를 쓴다(있으면 override). task-docs target 은
  // scope 기본값이 task-docs 이고 다른 scope 명시는 거부한다 — 프롬프트가 diff 를 보지 않는데 diff 로
  // 기록하면 거짓 기록이다. git target 프레이밍(공용 프롬프트 포함)에 task-docs 를 붙이는 것도 같은 이유.
  let template = null;
  if (flags.framing !== undefined && !flags['prompt-file']) {
    const found = findFramingTemplate(flags.framing, rubric);
    if (found.error) {
      return emitError(json, '프레이밍 템플릿을 결정할 수 없음', buildErrorPacket({
        cause: found.error,
        retry: found.retry,
        alternatives: ['프롬프트를 직접 주려면 `--prompt-file <path>` (kind 는 --framing 그대로)'],
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: '템플릿 없이 프레이밍 kind 를 기록하지 말 것',
      }));
    }
    template = found.template;
  }
  let requestedScope = flags.scope;
  if (template && template.target === 'task-docs') {
    if (requestedScope !== undefined && requestedScope !== 'task-docs') {
      return emitError(json, `${flags.framing} 프레이밍은 task-docs scope 전용`, buildErrorPacket({
        cause: `${flags.framing} 템플릿은 엔진에게 활성 task 의 spec/plan 을 읽으라고 지시한다 — --scope ${requestedScope} 로 기록하면 거짓 기록`,
        retry: '`--scope` 를 빼거나 `--scope task-docs` 로 다시 실행',
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: 'scope 와 프롬프트 대상이 다른 기록을 남기지 말 것',
      }));
    }
    requestedScope = 'task-docs';
  }
  if (requestedScope === 'task-docs' && !flags['prompt-file'] && !(template && template.target === 'task-docs')) {
    return emitError(json, 'task-docs scope 에는 task-docs 프레이밍 또는 --prompt-file 이 필요', buildErrorPacket({
      cause: 'task-docs 는 git diff 가 아니라 spec/plan 문서를 대상으로 하므로 공용·git target 프롬프트를 쓸 수 없음',
      retry: '`--framing contrarian|simplifier` 로 src 템플릿을 쓰거나, 문서 리뷰 프롬프트를 `--prompt-file <path>` 로 주고 다시 실행',
      safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
      stop: '문서 리뷰 프롬프트 없이 task-docs 를 기록하지 말 것',
    }));
  }

  const scoped = await resolveScope({ targetDir: ctx.targetDir, scope: requestedScope, base: flags.base });
  if (scoped.error) {
    return emitError(json, 'scope 를 결정할 수 없음', buildErrorPacket({
      cause: scoped.error,
      retry: SCOPE_ERROR_RETRY[scoped.errorKind] ?? SCOPE_ERROR_RETRY['default-base'],
      safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
      stop: 'scope 를 추측해 기록하지 말 것',
    }));
  }
  if (scoped.empty) {
    if (json) {
      emitObservation(buildEnvelope({ command: 'review', status: 'success', summary: `리뷰할 것 없음 — ${scoped.base} 대비 diff 가 비어 있음`, extra: { recorded: false } }));
    } else {
      console.log(`review: 리뷰할 것 없음 — ${scoped.base} 대비 diff 가 비어 있음 (기록하지 않음)`);
    }
    return { recorded: false, reason: 'empty-diff' };
  }
  const { scope, base, mergeBase, tip } = scoped;
  const degradeWarning = scoped.degraded ? degradeWarningFor(scoped.degraded) : null;

  let promptText = null;
  if (flags['prompt-file']) {
    try { promptText = await readFile(flags['prompt-file'], 'utf8'); } catch (err) {
      return emitError(json, '프롬프트 파일을 읽을 수 없음', buildErrorPacket({
        cause: `${flags['prompt-file']}: ${err.code || err.message}`,
        retry: '경로를 확인하고 다시 실행',
        safeDefault: '엔진을 실행하지 않았고 어느 파일도 바뀌지 않았다',
        stop: '프롬프트 없이 엔진을 돌리지 말 것',
      }));
    }
  }
  const taskPaths = {
    spec: taskFileRel(active.user, active.task, 'spec.md'),
    plan: taskFileRel(active.user, active.task, 'plan.md'),
    artifact: taskFileRel(active.user, active.task, 'artifact.md'),
  };
  const built = buildPrompt({ scope, base, mergeBase, focus, promptText, template: template ? template.template : null, taskPaths });
  const prompt = withReviewSessionFacts({ engine, prompt: built, promptText });

  let result;
  const startedAt = Date.now();
  try {
    result = await (deps.runEngine || runEngine)({ engine, command, prompt, model: resolved.model, targetDir: ctx.targetDir });
  } catch (err) {
    result = { exitCode: 1, stdout: '', stderr: err.message };
  }
  const durationMs = Date.now() - startedAt;

  // claude 는 json 봉투로 온다 — 이후 실패 원인·빈 출력 판정·바이트 수·artifact 는 봉투가 아니라 리뷰 본문을 본다.
  const { text: output, accounting, isError } = engine === 'claude' ? unwrapClaudeJson(result.stdout) : { text: result.stdout, accounting: {}, isError: false };

  // 실패한 실행은 증거가 아니다 — meta 도 artifact 도 건드리지 않는다. claude 의 `is_error: true` 는 exit 0 이어도 실패다.
  // 원인은 stdout 에도 있다: claude -p 는 실행 중 실패(인증 없음 등)를 stdout 에 결과로 찍는다(Claude Code headless 문서).
  // stderr 만 보이면 작성 세션은 원인 없는 "exit 1" 만 받는다(2026-12-12 harness-audit F5). 엔진을 가리지 않는다.
  if (result.exitCode !== 0 || isError) {
    const how = result.exitCode !== 0 ? `exit ${result.exitCode}` : 'exit 0 · is_error: true';
    return emitError(json, `${engine} 이 ${how} 로 끝남`, buildErrorPacket({
      cause: [`${engine} ${how}`, ...tailLines(output).map(l => `stdout: ${l}`), ...tailLines(result.stderr).map(l => `stderr: ${l}`)],
      retry: '원인을 해소한 뒤 같은 명령을 다시 실행',
      alternatives: [engine === 'claude'
        ? 'claude CLI 의 인증·모델 설정을 확인한다'
        : `사용자에게 claude/${FALLBACK_CLAUDE_MODEL} 로 대신 돌릴지 묻고, 동의하면 \`harness-team review claude --model ${FALLBACK_CLAUDE_MODEL}\``],
      safeDefault: '증거는 기록되지 않았다 — meta.reviews 와 artifact 는 그대로다',
      stop: '실패한 실행을 리뷰로 치지 말 것',
    }));
  }

  // 빈 출력은 증거가 아니다 — exit 0 만 보면 "아무것도 출력하지 않는" 잘못 설정된 custom reviewer 가
  // `verify: required` 를 통과시킨다 (2026-09-11 codex 리뷰 P3). artifact 템플릿 생성보다 **앞**에 둔다:
  // 거부한 실행이 파일을 만들면 아래 safeDefault 가 거짓말이 된다.
  if (!output.trim()) {
    return emitError(json, `${engine} 이 exit 0 이지만 출력이 비어 있음`, buildErrorPacket({
      cause: [`${engine} stdout 0 B (공백만) — 리뷰 내용이 없는 실행은 증거로 치지 않는다`, ...tailLines(result.stderr).map(l => `stderr: ${l}`)],
      retry: '엔진이 stdout 으로 리뷰를 내도록 설정을 고친 뒤 다시 실행 (custom 은 .harness/reviewers.json 의 command 확인)',
      alternatives: ['다른 엔진을 명시한다: `harness-team review claude`'],
      safeDefault: '증거는 기록되지 않았다 — meta.reviews 와 artifact 는 그대로다',
      stop: '내용 없는 실행을 리뷰로 치지 말 것',
    }));
  }

  const at = new Date().toISOString();
  const { user, task } = active;
  const artifactRel = taskFileRel(user, task, 'artifact.md');
  const artifactPath = taskFilePath(ctx.targetDir, user, task, 'artifact.md');
  if (!(await exists(artifactPath))) await writeText(artifactPath, taskArtifactTemplate(task));

  const outputBytes = Buffer.byteLength(output, 'utf8');
  // git scope 는 base·mergeBase 를 항상 둘 다 남긴다 — mergeBase..tip(+ worktree 면 그 시점 미커밋)이 리뷰 범위의 사후 증명이다
  // (base ref 는 움직이고 머지 뒤 merge-base 는 재계산할 수 없다). degrade 는 null 이지 생략이 아니다: 두 키가 없는 worktree
  // 항목은 "넓어지기 전의 과거 기록(미커밋만)"의 표지라 겹치면 안 된다. task-docs 는 git 범위가 아니라 넣지 않는다.
  const range = scope === 'task-docs' ? {} : { base: base ?? null, mergeBase: mergeBase ?? null };
  // model 은 null 이지 생략이 아니다 — null 은 엔진 기본 모델, 키 없음은 이 필드 이전의 기록이다(base·mergeBase 선례).
  const entry = { kind, engine, model: resolved.model, scope, ...range, tip, at, exitCode: 0, outputBytes, durationMs, ...accounting, ...(rubric !== undefined ? { rubric } : {}) };

  // meta 에 `reviews` 키가 있는 task(새 템플릿)만 meta 에 쓴다 — 가드의 verify 정본이고, artifact
  // 쓰기가 실패해도 증거는 남도록 먼저 쓴다. 키가 없는 구 task 에는 키를 **만들지 않는다**: 여기서
  // 키를 만들면 가드가 그 순간 CLI 소유로 전환돼 이미 있던 손 마커 증거가 무효가 된다(2026-09-10
  // adversarial 리뷰 P1). 구 task 의 증거는 아래 artifact 마커(CLI 가 쓴다)이고 판정도 종전 그대로다.
  // 옮기는 인가 경로는 `harness-team migrate --adopt-reviews` 하나뿐이다 — 잃는 증거를 세어 보여주고
  // 확인을 받는다. 여기서 조용히 만들지 않는 이유가 거기서 묻는 이유다.
  const meta = await readTaskMeta(ctx.targetDir, user, task);
  const cliOwned = Boolean(meta && Array.isArray(meta.reviews));
  if (cliOwned) {
    await writeTaskMeta(ctx.targetDir, user, task, { ...meta, user, task, reviews: [...meta.reviews, entry] });
  }
  const block = renderReviewBlock({ ...entry, output });
  await writeText(artifactPath, insertReviewBlock(await readFile(artifactPath, 'utf8'), block));

  const summary = `${kind} recorded (exit 0, ${outputBytes} B)`;
  const nextActions = [
    ...(degradeWarning ? [degradeWarning] : []),
    `${artifactRel} 의 새 블록 아래에 발견 판별(진짜 결함/오탐)과 조치를 산문으로 남긴다 — harness-review.md 4단계`,
  ];
  const metaFileRel = taskFileRel(user, task, 'meta.json');
  if (json) {
    emitObservation(buildEnvelope({
      command: 'review', status: 'success', summary, nextActions,
      artifacts: cliOwned ? [artifactRel, metaFileRel] : [artifactRel],
      extra: { ...entry, probed: !!resolved.probed, ...(resolved.profile ? { profile: resolved.profile, profileSource: resolved.source } : {}), recorded: true, metaRecorded: cliOwned },
    }));
  } else {
    const chosenBy = resolved.probed ? ` — probe 체인이 ${engine} 선택`
      : resolved.profile ? ` — 프로필 ${resolved.profile}(${resolved.source === 'task' ? 'task spec' : 'reviewers.json default'})이 ${engine}${resolved.model ? ` · ${resolved.model}` : ''} 선택` : '';
    console.log(`review: ${summary}${chosenBy}`);
    console.log(cliOwned
      ? `recorded: ${artifactRel} · meta.reviews[${meta.reviews.length}]`
      : `recorded: ${artifactRel} (구 task — meta 에 reviews 키가 없어 artifact 마커만, 판정도 종전 그대로; 옮기려면 \`harness-team migrate --adopt-reviews\`)`);
    for (const n of nextActions) console.log(`next: ${n}`);
  }
  return { recorded: true, metaRecorded: cliOwned, entry };
}
