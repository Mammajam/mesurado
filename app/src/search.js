// Keyword search over the pack (plan 3.3; spec: search R1, R2, R4.3, R4.4, R5). Pure functions: no DOM, no network.
// Reads keyword.idx written by pipeline/stages/index.py; the tokenizer and BM25 here must match that file.

export const LIMITS = { results: 20, perArticle: 3, suggestions: 8, excerpt: 240, expansions: 40, queryChars: 300 };
const WEIGHT = { exact: 1, prefix: 0.7, typo: 0.6 };
const TITLE_BOOST = 1.5; // times the term's rarity, when the matched word is in the article title
const LEAD_BOOST = 1.5; // for an article's first passage, when the query names every word of its title
const PHRASE_BOOST = 0.5; // share of the score added when the typed words appear together, in order
const PHRASE_POOL = 200;
const WORD = /[\p{L}\p{N}\p{M}]+/gu;

export function fold(text) {
  return text.toLowerCase().normalize("NFKD").replace(/\p{Mn}/gu, "");
}

function words(text) {
  return fold(text).split(/[^0-9a-z]+/).filter(Boolean);
}

export function tokenize(text, { stopwords, minLength }) {
  return words(text).filter((t) => t.length >= minLength && !stopwords.has(t));
}

// True if one insertion, deletion, substitution or swap of neighbours turns a into b (or they are equal).
export function withinOneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return short.slice(i) === long.slice(i + 1);
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// pack: { articles: Map<id, manifest item>, getPassage(id) } as returned by openPack (licensed articles only).
export function createSearch(index, pack) {
  if (index.format !== "mesurado-keyword-1") throw new Error(`Unknown search index: ${index.format}`);
  const config = { stopwords: new Set(index.tokenizer.stopwords), minLength: index.tokenizer.min_length };
  const { k1, b } = index.bm25;
  const n = index.n_docs;
  const terms = Object.keys(index.postings).sort(compare);
  const df = (term) => index.postings[term].length / 2;
  const idf = (count) => Math.log(1 + (n - count + 0.5) / (count + 0.5));

  const passages = index.doc_ids.map((id) => pack.getPassage(id)); // null if the article has no license record
  if (passages.length !== n) throw new Error("The search index does not match the pack");
  const titleWords = new Map([...pack.articles.values()].map((a) => [a.id, new Set(tokenize(a.title, config))]));

  function startingWith(prefix) {
    let lo = 0, hi = terms.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (terms[mid] < prefix) lo = mid + 1;
      else hi = mid;
    }
    const out = [];
    while (lo < terms.length && terms[lo].startsWith(prefix)) out.push(terms[lo++]);
    return out.sort((x, y) => df(y) - df(x) || compare(x, y));
  }

  // The index words that stand for one typed word: itself, completions of the last word, or near spellings.
  function expand(word, isPrefix) {
    const found = new Map();
    if (Object.hasOwn(index.postings, word)) found.set(word, WEIGHT.exact);
    if (isPrefix) {
      for (const t of startingWith(word).slice(0, LIMITS.expansions)) if (!found.has(t)) found.set(t, WEIGHT.prefix);
    }
    if (!found.size && word.length >= 5) {
      for (const t of terms) if (withinOneEdit(word, t)) found.set(t, WEIGHT.typo);
    }
    return found;
  }

  function parse(query) {
    const text = query.slice(0, LIMITS.queryChars);
    const all = words(text);
    const typed = /[\p{L}\p{N}]$/u.test(text) ? all.at(-1) : null; // still being typed: no space after it
    const kept = [...new Set(all.filter((w) => w.length >= config.minLength && !config.stopwords.has(w)))];
    return { all, typed, kept };
  }

  // BM25 for each typed word; where several index words stand for one typed word, only the best counts.
  function rank({ typed, kept }) {
    const docs = new Map(); // doc number -> { score, covered, matched }
    let rarity = 0;
    for (const word of kept) {
      const expansions = expand(word, word === typed);
      const exact = expansions.get(word) === WEIGHT.exact;
      const weightOfWord = idf(exact ? df(word) : expansions.size ? df(expansions.keys().next().value) : 0);
      rarity += weightOfWord;
      const best = new Map();
      for (const [term, weight] of expansions) {
        const flat = index.postings[term];
        const termIdf = idf(df(term));
        let doc = 0;
        for (let k = 0; k < flat.length; k += 2) {
          doc += flat[k];
          const passage = passages[doc];
          if (!passage) continue;
          const tf = flat[k + 1];
          const norm = tf + k1 * (1 - b + (b * index.doc_len[doc]) / (index.avgdl || 1));
          let score = (weight * termIdf * tf * (k1 + 1)) / norm;
          if (titleWords.get(passage.article).has(term)) score += weight * termIdf * TITLE_BOOST;
          const previous = best.get(doc);
          if (!previous || score > previous.score) best.set(doc, { score, weight, term });
        }
      }
      for (const [doc, hit] of best) {
        if (!docs.has(doc)) docs.set(doc, { score: 0, covered: 0, matched: new Set() });
        const entry = docs.get(doc);
        entry.score += hit.score;
        entry.covered += weightOfWord * hit.weight;
        for (const term of expansions.keys()) entry.matched.add(term);
      }
    }
    return [...docs].map(([doc, e]) => {
      const passage = passages[doc];
      const title = [...titleWords.get(passage.article)];
      const named = passage.id.endsWith("#000") && title.length > 0 && title.every((w) => e.matched.has(w));
      const lead = named ? LEAD_BOOST * title.reduce((sum, w) => sum + idf(df(w)), 0) : 0;
      return { passage, score: e.score + lead, relevance: Math.min(1, e.covered / rarity), matched: e.matched };
    });
  }

  // A query of only common words ("the who") is not in the index, so look for the words in the text itself.
  function rankCommonWords(all) {
    const wanted = new Set(all);
    const out = [];
    for (const passage of passages) {
      if (!passage) continue;
      const inTitle = words(pack.articles.get(passage.article).title).filter((w) => wanted.has(w)).length;
      const inText = words(passage.text).filter((w) => wanted.has(w)).length;
      if (inTitle + inText) out.push({ passage, score: inTitle * 100 + inText, relevance: 0, matched: wanted });
    }
    return out;
  }

  const order = (x, y) => y.score - x.score || compare(x.passage.id, y.passage.id);

  function boostPhrases(ranked, all) {
    if (all.length < 2) return ranked;
    const phrase = ` ${all.join(" ")} `;
    for (const hit of ranked.slice(0, PHRASE_POOL)) {
      const title = pack.articles.get(hit.passage.article).title;
      if (` ${words(`${title} . ${hit.passage.text}`).join(" ")} `.includes(phrase)) hit.score *= 1 + PHRASE_BOOST;
    }
    return ranked.sort(order);
  }

  function search(query, { limit = LIMITS.results, subject = null } = {}) {
    const parsed = parse(String(query ?? ""));
    if (!parsed.all.length) return [];
    let ranked = parsed.kept.length ? rank(parsed) : rankCommonWords(parsed.all);
    if (subject) ranked = ranked.filter((h) => pack.articles.get(h.passage.article).subject === subject);
    ranked = boostPhrases(ranked.sort(order), parsed.all);
    const perArticle = new Map();
    const hits = [];
    for (const { passage, score, relevance, matched } of ranked) {
      if (hits.length >= limit) break;
      const used = perArticle.get(passage.article) ?? 0;
      if (used >= LIMITS.perArticle) continue;
      perArticle.set(passage.article, used + 1);
      const article = pack.articles.get(passage.article);
      hits.push({
        passageId: passage.id, articleId: article.id, license: article.license, title: article.title,
        headingPath: passage.heading_path, ...excerptOf(passage.text, matched), score, relevance,
        ranks: { keyword: hits.length + 1 },
      });
    }
    return hits;
  }

  function getPassage(id) {
    const p = pack.getPassage(id);
    return p && { id: p.id, articleId: p.article, headingPath: p.heading_path, text: p.text, start: p.start, end: p.end };
  }

  // The query's words with their rarity and the index words that stand for them; Ask scores sentences with these.
  function queryTerms(query) {
    const { typed, kept } = parse(String(query ?? ""));
    return kept.map((word) => {
      const found = expand(word, word === typed);
      const first = found.has(word) ? word : found.keys().next().value;
      return { word, weight: idf(first === undefined ? 0 : df(first)), forms: [...found.keys()] };
    });
  }

  // Up to 8 completions of what is being typed: article titles first, then common words from the pack.
  function suggest(prefix) {
    const typed = words(String(prefix ?? "").slice(0, LIMITS.queryChars));
    if (!typed.length || typed.at(-1).length < 2) return [];
    const wanted = typed.join(" ");
    const titles = [...pack.articles.values()]
      .map((a) => ({ title: a.title, at: ` ${words(a.title).join(" ")}`.indexOf(` ${wanted}`) }))
      .filter((t) => t.at >= 0)
      .sort((x, y) => x.at - y.at || compare(x.title, y.title))
      .map((t) => t.title);
    const head = typed.slice(0, -1);
    const common = startingWith(typed.at(-1))
      .filter((t) => t !== typed.at(-1) && df(t) >= 3)
      .map((t) => [...head, t].join(" "));
    const seen = new Set();
    return [...titles, ...common].filter((s) => !seen.has(fold(s)) && seen.add(fold(s))).slice(0, LIMITS.suggestions);
  }

  return { search, suggest, getPassage, queryTerms };
}

// A short piece of the passage around the most matches. `excerpt` is an exact slice; highlights are offsets in it.
export function excerptOf(text, matched, size = LIMITS.excerpt) {
  const marks = [];
  for (const m of text.matchAll(WORD)) {
    if (words(m[0]).some((w) => matched.has(w))) marks.push([m.index, m.index + m[0].length]);
  }
  let from = 0;
  if (text.length > size) {
    let best = 0;
    for (let i = 0, j = 0; i < marks.length; i++) {
      while (j < marks.length && marks[j][1] <= marks[i][0] + size - 40) j++;
      if (j - i > best) {
        best = j - i;
        from = Math.max(0, marks[i][0] - 40);
      }
    }
    from = Math.min(from, text.length - size);
  }
  let to = Math.min(text.length, from + size);
  // Move the edges to spaces so that no word (or surrogate pair) is cut.
  if (from > 0 && !/\s/.test(text[from - 1])) {
    const space = text.slice(from, to).search(/\s/);
    if (space >= 0) from += space + 1;
  }
  if (to < text.length && !/\s/.test(text[to])) {
    const space = text.slice(from, to).search(/\s\S*$/);
    if (space > 0) to = from + space;
  }
  if (/[\uDC00-\uDFFF]/.test(text[from] ?? "")) from += 1;
  if (/[\uD800-\uDBFF]/.test(text[to - 1] ?? "")) to -= 1;
  return {
    excerpt: text.slice(from, to),
    cutStart: from > 0,
    cutEnd: to < text.length,
    highlights: marks.filter(([s, e]) => s >= from && e <= to).map(([s, e]) => [s - from, e - from]),
  };
}
