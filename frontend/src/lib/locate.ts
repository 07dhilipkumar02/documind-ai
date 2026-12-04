const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function words(snippet: string) {
  return snippet.replace(/…$/, "").trim().split(/\s+/).filter(Boolean);
}

function find(text: string, ws: string[], from = 0) {
  if (!ws.length) return null;
  const re = new RegExp(ws.map(escape).join("\\s+"), "g");
  re.lastIndex = from;
  const m = re.exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

/**
 * Finds a cited passage in page text. Chunks are re-joined with newlines when split at
 * sentence/word boundaries and PDF text layers split lines differently, so words are matched
 * with flexible whitespace; if the whole passage doesn't match, its first and last words anchor
 * the range instead.
 */
export function locateRange(text: string, snippet: string): { start: number; end: number } | null {
  const ws = words(snippet);
  const exact = find(text, ws.slice(0, 80));
  if (exact) return exact;

  const head = find(text, ws.slice(0, 8));
  if (!head) return null;
  const tail = ws.length > 16 ? find(text, ws.slice(-8), head.end) : null;
  const end = tail && tail.end - head.start < snippet.length * 2 ? tail.end : Math.min(text.length, head.start + snippet.length);
  return { start: head.start, end };
}

/** Splits page text around the cited passage so it can be highlighted. */
export function locate(pageText: string, snippet: string) {
  const r = locateRange(pageText, snippet);
  if (!r) return null;
  return { before: pageText.slice(0, r.start), match: pageText.slice(r.start, r.end), after: pageText.slice(r.end) };
}
