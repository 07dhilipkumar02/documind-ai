import { describe, expect, it } from "vitest";
import { linkCitations } from "./citations";

describe("linkCitations", () => {
  it("turns [n] and [n, m] markers into citation links", () => {
    expect(linkCitations("A [1]. B [2, 3].", 3)).toBe("A [1](cite:1). B [2](cite:2)[3](cite:3).");
  });

  it("leaves numbers without a matching source alone", () => {
    expect(linkCitations("Array index [0] and [9]", 3)).toBe("Array index [0] and [9]");
    expect(linkCitations("[2, 9]", 3)).toBe("[2](cite:2)");
  });

  it("does not touch existing markdown links", () => {
    expect(linkCitations("[1](https://example.com)", 3)).toBe("[1](https://example.com)");
  });
});
