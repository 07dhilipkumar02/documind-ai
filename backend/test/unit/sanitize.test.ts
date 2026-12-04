import { describe, expect, it } from "vitest";
import { sanitizeSummary, summaryZ } from "../../src/services/summary.service.js";
import { resultZ, sanitizeComparison, type ComparedDocument } from "../../src/services/comparison.service.js";

describe("summary output validation", () => {
  it("drops impossible page numbers, dedupes topics and nulls unknown fact pages", () => {
    const raw = summaryZ.parse({
      title: " T ",
      documentType: "Policy",
      overview: "Overview.",
      keyPoints: [{ text: "Point", pages: [3, 3, 0, 99, 1] }],
      keyFacts: [
        { label: "Leave", value: "20 days", page: 2 },
        { label: "X", value: "Y", page: 0 },
        { label: "Z", value: "W", page: 50 },
      ],
      actionItems: [],
      topics: ["HR", "HR", " ", "Leave"],
    });
    const s = sanitizeSummary(raw, 5);
    expect(s.title).toBe("T");
    expect(s.keyPoints[0].pages).toEqual([1, 3]);
    expect(s.keyFacts.map((f) => f.page)).toEqual([2, null, null]);
    expect(s.topics).toEqual(["HR", "Leave"]);
  });

  it("rejects a response without an overview", () => {
    expect(() => summaryZ.parse({ title: "x" })).toThrow();
  });
});

describe("comparison output validation", () => {
  const docs: ComparedDocument[] = [
    { key: "A", id: "a", name: "a.txt", type: "TXT", pageUnit: "PAGE", pageCount: 2, truncated: false },
    { key: "B", id: "b", name: "b.txt", type: "TXT", pageUnit: "PAGE", pageCount: 1, truncated: false },
  ];

  it("removes references to unknown documents and out-of-range pages", () => {
    const raw = resultZ.parse({
      overview: "o",
      similarities: [{ text: "same", refs: [{ doc: "A", pages: [1, 5] }, { doc: "Z", pages: [1] }] }],
      differences: [
        { aspect: "Leave", values: [{ doc: "A", text: "20", pages: [2] }, { doc: "C", text: "?", pages: [1] }] },
        { aspect: "Ghost", values: [{ doc: "Q", text: "?", pages: [] }] },
      ],
      unique: [{ doc: "B", points: [{ text: "only B", pages: [1, 2] }] }, { doc: "X", points: [{ text: "?", pages: [] }] }],
      conflicts: [],
      conclusion: "c",
    });
    const r = sanitizeComparison(raw, docs);
    expect(r.similarities[0].refs).toEqual([{ doc: "A", pages: [1] }]);
    expect(r.differences).toHaveLength(1);
    expect(r.differences[0].values).toEqual([{ doc: "A", text: "20", pages: [2] }]);
    expect(r.unique).toEqual([{ doc: "B", points: [{ text: "only B", pages: [1] }] }]);
  });
});
