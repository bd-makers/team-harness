// Markdown 코드 fence 추적 — artifact 에 리뷰 블록을 끼워 넣는 쪽(review insertBeforeHeading)과 리뷰 마커를 읽는 쪽
// (task parseReviewMarkers)이 같은 규칙을 쓴다. 두 벌이면 fence 규칙이 갈린다.

// 줄마다 fence(여닫는 줄 포함) 안인가. 닫는 fence 는 같은 문자로, 연 길이 이상이어야 한다 (CommonMark).
export function fencedLines(lines) {
  const mask = [];
  let fence = null;
  for (const line of lines) {
    const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && !line.slice(open[0].length).trim()) fence = null;
      mask.push(true);
      continue;
    }
    if (open) fence = open[1];
    mask.push(Boolean(open));
  }
  return mask;
}

// fence 밖 줄만 남긴다.
export function stripFenced(text) {
  const lines = text.split('\n');
  const inFence = fencedLines(lines);
  return lines.filter((_, i) => !inFence[i]).join('\n');
}
