import { describe, expect, it } from "vitest";
import { chunkPages, estimateTokens } from "../../src/services/chunking.js";

const para = (n: number, words = 40) =>
  Array.from({ length: words }, (_, i) => `word${n}_${i}`).join(" ") + ".";

describe("chunkPages", () => {
  it("keeps a short page as a single chunk", () => {
    const chunks = chunkPages([{ pageNumber: 1, text: "Hello world." }], { size: 1200, overlap: 200 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ pageNumber: 1, content: "Hello world." });
  });

  it("respects the size limit and numbers chunks in order", () => {
    const text = Array.from({ length: 30 }, (_, i) => para(i)).join("\n\n");
    const chunks = chunkPages([{ pageNumber: 1, text }], { size: 500, overlap: 100 });
    expect(chunks.length).toBeGreaterThan(5);
    chunks.forEach((c, i) => {
      expect(c.chunkIndex).toBe(i);
      // overlap is prepended, so allow size + overlap
      expect(c.content.length).toBeLessThanOrEqual(600);
    });
  });

  it("overlaps consecutive chunks so context isn't lost at boundaries", () => {
    const text = Array.from({ length: 20 }, (_, i) => para(i, 30)).join("\n\n");
    const [a, b] = chunkPages([{ pageNumber: 1, text }], { size: 400, overlap: 120 });
    const tail = a.content.slice(-40).split(" ").slice(1).join(" ");
    expect(b.content).toContain(tail);
  });

  it("never mixes text from different pages in one chunk", () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: "ALPHA ".repeat(150) },
        { pageNumber: 2, text: "BETA ".repeat(150) },
      ],
      { size: 300, overlap: 50 }
    );
    for (const c of chunks) {
      if (c.pageNumber === 1) expect(c.content).not.toContain("BETA");
      if (c.pageNumber === 2) expect(c.content).not.toContain("ALPHA");
    }
    expect(new Set(chunks.map((c) => c.pageNumber))).toEqual(new Set([1, 2]));
  });

  it("skips empty pages and splits a single giant word-free blob", () => {
    const chunks = chunkPages(
      [
        { pageNumber: 1, text: "   " },
        { pageNumber: 2, text: "x".repeat(2500) },
      ],
      { size: 1000, overlap: 0 }
    );
    expect(chunks.every((c) => c.pageNumber === 2)).toBe(true);
    expect(chunks.map((c) => c.content).join("")).toHaveLength(2500);
  });

  it("estimates tokens at ~4 chars each", () => {
    expect(estimateTokens("abcdefgh")).toBe(2);
  });
});
