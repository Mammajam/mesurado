// Read the content pack (plan 3.2). Only items with a license record are exposed (license-record rule).
// Passage offsets in the pack count Unicode code points (Python); JavaScript strings count UTF-16 units.

export function parsePassages(jsonl) {
  return jsonl.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
}

export function licensed(item) {
  return Boolean(item.license && item.source_url && item.revision && item.attribution);
}

export function codePointToIndex(text, offsets) {
  // Convert ascending-or-not code point offsets to string indexes in one pass.
  const wanted = new Set(offsets);
  const found = new Map();
  let index = 0, point = 0;
  for (const ch of text) {
    if (wanted.has(point)) found.set(point, index);
    index += ch.length;
    point += 1;
  }
  if (wanted.has(point)) found.set(point, index);
  return offsets.map((o) => found.get(o));
}

// The passage's place in the article as string indexes, or null if the text there is not the passage text.
export function passageRange(articleText, passage) {
  const [start, end] = codePointToIndex(articleText, [passage.start, passage.end]);
  return start !== undefined && end !== undefined && articleText.slice(start, end) === passage.text ? { start, end } : null;
}

export async function openPack(info, fetcher = fetch) {
  const read = async (path) => {
    const res = await fetcher(info.base + path);
    if (!res.ok) throw new Error(`Could not read ${path} (${res.status})`);
    return res;
  };
  const [manifest, jsonl] = await Promise.all([
    read("manifest.json").then((r) => r.json()),
    read("passages.jsonl").then((r) => r.text()),
  ]);
  const articles = new Map(manifest.items.filter((i) => i.type === "article" && licensed(i)).map((i) => [i.id, i]));
  const passages = new Map();
  const byArticle = new Map();
  for (const p of parsePassages(jsonl)) {
    if (!articles.has(p.article)) continue;
    passages.set(p.id, p);
    if (!byArticle.has(p.article)) byArticle.set(p.article, []);
    byArticle.get(p.article).push(p);
  }
  return {
    info,
    articles,
    getPassage: (id) => passages.get(id) ?? null,
    passagesOf: (articleId) => byArticle.get(articleId) ?? [],
    articleText: (articleId) => read(articles.get(articleId).text_file.split("/").map(encodeURIComponent).join("/")).then((r) => r.text()),
    attribution: () => read("attribution.md").then((r) => r.text()),
  };
}
