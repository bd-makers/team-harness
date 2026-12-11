// Markdown 코드 fence 추적 — artifact 에 리뷰 블록을 끼워 넣는 쪽(review insertBeforeHeading)과 리뷰 마커를 읽는 쪽
// (task parseReviewMarkers)이 같은 규칙을 쓴다. 두 벌이면 fence 규칙이 갈린다.
//
// CommonMark 를 전부 구현하지 않고, 어긋나면 실제 마커를 숨기거나 인용 마커를 세는 경우만 따른다(codex 3차 리뷰 P2):
// - 목록 항목(`- `·`1. `)·인용(`> `) 접두 뒤의 fence 도 fence 다. 그 안 줄은 들여쓰기·`>` 가 붙어 닫힌다.
// - 백틱 fence 의 info string 에는 백틱이 없다 — "```npm test```" 한 줄은 인라인 코드이지 fence 가 아니다.
// - 닫는 줄은 같은 문자, 연 길이 이상, 뒤에 공백만(접두 들여쓰기·`>` 는 허용).
// - 목록·인용 접두는 섞여 겹칠 수 있다(`- > ```` — shipcheck S1). 줄 끝 CR 은 떼고 본다 — CRLF 작업 트리(Windows autocrlf)에서
//   `.`·`$` 가 `\r` 에 걸려 fence 를 놓쳤다(shipcheck S1).
const OPEN_RE = /^(?:[ \t]*(?:>[ \t]*|(?:[-*+]|\d{1,9}[.)])[ \t]+))*[ \t]*(`{3,}|~{3,})(.*)$/;
const CLOSE_RE = /^[ \t]*(?:>[ \t]*)*(`{3,}|~{3,})[ \t]*$/;

// 줄마다 fence(여닫는 줄 포함) 안인가.
export function fencedLines(lines) {
  const mask = [];
  let fence = null;
  for (const raw of lines) {
    const line = raw.replace(/\r$/, '');
    if (fence) {
      const close = line.match(CLOSE_RE);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      mask.push(true);
      continue;
    }
    const open = line.match(OPEN_RE);
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = open[1];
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
