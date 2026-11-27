// Split passage text into sentences by offset (spec: ask-mode R2.1; task 3.1). Same rules as pipeline/text.py.
// Offsets, never re-joined words, so an extract keeps the passage's own spacing and punctuation.

const ABBREVIATIONS = new Set(
  ("mr mrs ms dr prof sr jr st mt gen col capt lt sgt rev hon vs etc no nos inc co ltd fig ca approx dept gov " +
    "pres sen rep ft cf ed eds vol pp esp ie eg al").split(" "),
);
const BOUNDARY = /([.!?])(["')\]”’]*)(\s+)(?=["'(\[“‘]?[\p{Lu}0-9])/gu;

function splitLine(text) {
  const spans = [];
  let start = 0;
  for (const m of text.matchAll(BOUNDARY)) {
    const end = m.index + m[1].length + m[2].length; // right after the closing punctuation
    if (m[1] === ".") {
      const before = text.slice(start, m.index).replace(/\.+$/, "");
      const raw = before.match(/(?:[A-Za-z]+|\d+)$/)?.[0] ?? "";
      const initial = /^[A-Z]$/.test(raw); // "J. J. Roberts"
      if (ABBREVIATIONS.has(raw.toLowerCase()) || initial || /\b(?:e\.g|i\.e)$/i.test(before)) continue;
    }
    if (end > start) spans.push([start, end]);
    start = m.index + m[0].length;
  }
  const last = text.trimEnd().length;
  if (start < last) spans.push([start, last]);
  return spans;
}

// Sentences of each block (blocks are separated by blank lines), so no sentence crosses a heading.
// Returns [{ start, end, block }] with offsets into text.
export function sentences(text) {
  const out = [];
  let block = 0;
  for (const m of text.matchAll(/(?:[^\n]|\n(?!\n))+/g)) {
    const offset = m.index + (m[0].length - m[0].trimStart().length);
    const body = m[0].trim();
    if (!body) continue;
    for (const [start, end] of splitLine(body)) out.push({ start: offset + start, end: offset + end, block });
    block += 1;
  }
  return out;
}
