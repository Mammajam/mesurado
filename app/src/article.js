// Turn article text into blocks for the reader (plan 3.2). Pure functions: no DOM.
// Blocks are separated by blank lines. A block is a heading when it matches the next name in a passage heading path.

export function toBlocks(text, passages) {
  const headings = new Map(); // name -> shallowest level it appears at (1 = section)
  for (const p of passages) {
    p.heading_path.forEach((name, i) => headings.set(name, Math.min(i + 1, headings.get(name) ?? Infinity)));
  }
  const blocks = [];
  for (const m of text.matchAll(/(?:[^\n]|\n(?!\n))+/g)) {
    const lead = m[0].length - m[0].trimStart().length;
    const body = m[0].trim();
    if (!body) continue;
    const start = m.index + lead;
    blocks.push({ text: body, start, end: start + body.length, level: headings.get(body) ?? 0 });
  }
  return blocks;
}

// Split one block into [text, highlighted] pieces for a range of the article. Joined, they equal the block text.
export function segments(block, range) {
  if (!range || range.end <= block.start || range.start >= block.end) return [[block.text, false]];
  const from = Math.max(0, range.start - block.start);
  const to = Math.min(block.text.length, range.end - block.start);
  return [
    [block.text.slice(0, from), false],
    [block.text.slice(from, to), true],
    [block.text.slice(to), false],
  ].filter(([t]) => t);
}

// Routes live in the URL hash, so the app needs no server rewrites: #/  #/about  #/article/<id>[/<passage number>]
export function parseRoute(hash) {
  const parts = hash.replace(/^#\/?/, "").split("/");
  if (!parts[0]) return { name: "home" };
  if (parts[0] === "about" && parts.length === 1) return { name: "about" };
  if (parts[0] === "article" && parts[1] && parts.length <= 3) {
    try {
      const articleId = decodeURIComponent(parts[1]);
      const passageId = parts[2] && /^\d+$/.test(parts[2]) ? `${articleId}#${parts[2]}` : null;
      return { name: "article", articleId, passageId };
    } catch {
      return { name: "missing" };
    }
  }
  return { name: "missing" };
}

export function articleHref(articleId, passageId = null) {
  const n = passageId?.split("#").pop();
  return `#/article/${encodeURIComponent(articleId)}${n ? `/${n}` : ""}`;
}

export function foldTitle(s) {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}
