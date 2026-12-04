export interface PageInput {
  pageNumber: number;
  text: string;
}

export interface Chunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  tokenCount: number;
}

export interface ChunkOptions {
  size: number; // target max characters per chunk
  overlap: number; // characters repeated from the previous chunk for context continuity
}

// Coarse → fine separators. Each level is only used when a piece is still too large.
const SEPARATORS: RegExp[] = [
  /\n{2,}/, // paragraphs
  /\n/, // lines
  /(?<=[.!?。])\s+/, // sentences
  /\s+/, // words
];

/** ~4 characters per token for English; good enough for budgeting prompts. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Breaks text into pieces no longer than `size`, preferring natural boundaries. */
function splitRecursive(text: string, size: number, level = 0): string[] {
  if (text.length <= size) return [text];
  if (level >= SEPARATORS.length) {
    // No natural boundary left (e.g. a giant token): hard-cut
    const out: string[] = [];
    for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
    return out;
  }
  return text
    .split(SEPARATORS[level])
    .filter((p) => p.trim())
    .flatMap((part) => splitRecursive(part, size, level + 1));
}

/** Greedily packs pieces into chunks ≤ size, starting each new chunk with ~overlap chars of the previous one. */
function pack(pieces: string[], { size, overlap }: ChunkOptions): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let length = 0;
  const joinLen = (parts: string[]) => parts.reduce((n, p) => n + p.length, 0) + Math.max(0, parts.length - 1);

  for (const piece of pieces) {
    if (current.length && length + 1 + piece.length > size) {
      chunks.push(current.join("\n"));
      // Carry trailing pieces forward as overlap (never the whole previous chunk)
      const carry: string[] = [];
      for (let i = current.length - 1; i > 0; i--) {
        if (joinLen([current[i], ...carry]) > overlap) break;
        carry.unshift(current[i]);
      }
      // Last piece longer than the overlap (the usual case for real paragraphs): carry its tail,
      // starting at a word boundary, so text cut at the chunk boundary keeps its context
      if (!carry.length && overlap > 0) {
        const last = current[current.length - 1];
        let tail = last.slice(-overlap);
        const space = tail.search(/\s/);
        if (tail.length < last.length && space >= 0 && space < tail.length - 1) tail = tail.slice(space + 1);
        if (tail.trim()) carry.push(tail.trim());
      }
      current = carry;
      length = joinLen(current);
      if (current.length && length + 1 + piece.length > size) {
        current = [];
        length = 0;
      }
    }
    current.push(piece);
    length = joinLen(current);
  }
  if (current.length) chunks.push(current.join("\n"));
  return chunks;
}

/**
 * Splits each page into overlapping chunks. Chunks never span pages, so every chunk
 * has exactly one page number for citations.
 */
export function chunkPages(pages: PageInput[], opts: ChunkOptions): Chunk[] {
  const overlap = Math.min(opts.overlap, Math.floor(opts.size / 2));
  const chunks: Chunk[] = [];
  for (const page of pages) {
    const text = page.text.trim();
    if (!text) continue;
    const pieces = splitRecursive(text, opts.size).map((p) => p.trim()).filter(Boolean);
    for (const content of pack(pieces, { size: opts.size, overlap })) {
      chunks.push({
        chunkIndex: chunks.length,
        pageNumber: page.pageNumber,
        content,
        tokenCount: estimateTokens(content),
      });
    }
  }
  return chunks;
}
