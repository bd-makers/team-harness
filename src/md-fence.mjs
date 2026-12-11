// Markdown 코드 fence 추적 — artifact 에 리뷰 블록을 끼워 넣는 쪽(review insertBeforeHeading)과 리뷰 마커를 읽는 쪽
// (task parseReviewMarkers)이 같은 규칙을 쓴다. 두 벌이면 fence 규칙이 갈린다.
//
// CommonMark 를 전부 구현하지 않고, 어긋나면 실제 마커를 숨기거나 인용 마커를 세는 경우만 따른다(codex 3차 리뷰·shipcheck S1):
// - 목록 항목(`- `·`1. `)·인용(`> `) 접두 뒤의 fence 도 fence 다. 접두는 섞여 겹칠 수 있다(`- > ````).
// - 백틱 fence 의 info string 에는 백틱이 없다 — "```npm test```" 한 줄은 인라인 코드이지 fence 가 아니다.
// - 닫는 줄은 같은 문자, 연 길이 이상, 뒤에 공백만이고, 줄머리 인용 `>` 를 뗀 들여쓰기가 여는 fence 의 열 + 3 이하다 —
//   본문 안 4칸 들여쓴 ``` 는 닫는 줄이 아니다(목록 항목 안 fence 는 여는 열이 깊어 그만큼 깊게 닫힌다).
// - 인용·목록 안에서 연 fence 는 그 컨테이너가 끝나면 닫힌다 — 인용 fence 는 `>` 없는 줄에서, 목록 fence 는 내용 열보다
//   덜 들여쓴 비어 있지 않은 줄에서. 그 줄은 fence 밖으로 다시 판정한다(닫는 fence 를 잊은 항목 뒤 실제 마커를 숨기지 않는다).
// - 범위 밖: 지연 연속(lazy continuation)·HTML 블록·들여쓴 코드 블록 안의 ``` 는 따로 다루지 않는다.
// - 줄 끝 CR 은 떼고 본다 — CRLF 작업 트리(Windows autocrlf)에서 `.`·`$` 가 `\r` 에 걸려 fence 를 놓쳤다.
const QUOTE_RE = /^(?:[ \t]*>)*/;
const LIST_MARKER_RE = /(?:^|[ \t>])(?:[-*+]|\d{1,9}[.)])[ \t]+$/;
const OPEN_RE = /^((?:[ \t]*(?:>[ \t]*|(?:[-*+]|\d{1,9}[.)])[ \t]+))*[ \t]*)(`{3,}|~{3,})(.*)$/;
const CLOSE_RE = /^([ \t]*)(`{3,}|~{3,})[ \t]*$/;

// 탭은 다음 4의 배수 열까지 — CommonMark 의 탭 정지와 같다.
function width(prefix) {
  let col = 0;
  for (const ch of prefix) col = ch === '\t' ? col + 4 - (col % 4) : col + 1;
  return col;
}

// 줄마다 fence(여닫는 줄 포함) 안인가.
export function fencedLines(lines) {
  const mask = [];
  let fence = null; // { run, col, quoted, listed }
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    const quote = line.match(QUOTE_RE)[0];
    const body = line.slice(quote.length);
    if (fence && fence.quoted && !quote.includes('>')) fence = null;
    if (fence && fence.listed && body.trim() && width(body.match(/^[ \t]*/)[0]) < fence.col) fence = null;
    if (fence) {
      const close = body.match(CLOSE_RE);
      if (close && close[2][0] === fence.run[0] && close[2].length >= fence.run.length && width(close[1]) <= fence.col + 3) fence = null;
      mask.push(true);
      continue;
    }
    const open = body.match(OPEN_RE);
    if (open && !(open[2][0] === '`' && open[3].includes('`'))) {
      fence = { run: open[2], col: width(open[1]), quoted: quote.includes('>') || open[1].includes('>'), listed: LIST_MARKER_RE.test(open[1]) };
      mask.push(true);
      continue;
    }
    mask.push(false);
  }
  return mask;
}

// fence 밖 줄만 남긴다.
export function stripFenced(text) {
  const lines = text.split('\n');
  const inFence = fencedLines(lines);
  return lines.filter((_, i) => !inFence[i]).join('\n');
}
