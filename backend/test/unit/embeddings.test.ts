import { describe, expect, it } from "vitest";
import { EMBEDDING_DIM, embedTexts, toVectorLiteral } from "../../src/services/embedding.service.js";

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

describe("local-hash embeddings (test provider)", () => {
  it("are deterministic, normalized and the right size", async () => {
    const [a, b] = await embedTexts(["annual leave policy", "annual leave policy"], "RETRIEVAL_DOCUMENT");
    expect(a).toHaveLength(EMBEDDING_DIM);
    expect(a).toEqual(b);
    expect(dot(a, a)).toBeCloseTo(1, 5);
  });

  it("score shared words higher than unrelated text", async () => {
    const [q, near, far] = await embedTexts(
      ["annual leave days", "employees get 20 annual leave days", "quarterly revenue grew"],
      "RETRIEVAL_QUERY"
    );
    expect(dot(q, near)).toBeGreaterThan(dot(q, far));
  });

  it("formats pgvector literals", () => {
    expect(toVectorLiteral([0.5, -1, 0])).toBe("[0.5,-1,0]");
  });
});
