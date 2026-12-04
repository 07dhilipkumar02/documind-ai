import { describe, expect, it } from "vitest";
import { extractCitations, type Source } from "../../src/services/rag.service.js";

const src = (index: number): Source => ({
  index,
  chunkId: `c${index}`,
  documentId: "d",
  documentName: "doc.pdf",
  pageUnit: "PAGE",
  pageNumber: index,
  similarity: 0.7,
  snippet: "…",
});
const sources = [src(1), src(2), src(3)];

describe("extractCitations", () => {
  it("returns cited sources in order of first use, without duplicates", () => {
    const cited = extractCitations("B is true [2]. A too [1][2]. Also [2, 3].", sources);
    expect(cited.map((c) => c.index)).toEqual([2, 1, 3]);
  });

  it("ignores numbers that don't match a source", () => {
    expect(extractCitations("See [0] and [7] and [12].", sources)).toEqual([]);
  });

  it("is empty when the answer cites nothing", () => {
    expect(extractCitations("I couldn't find that.", sources)).toEqual([]);
  });
});
