import { describe, expect, it } from "vitest";
import { pageRef, toDocx, toMarkdown, type Block } from "../../src/lib/report.js";

const blocks: Block[] = [
  { kind: "h1", text: "Title" },
  { kind: "meta", text: "generated today" },
  { kind: "p", text: "Some **bold** text." },
  { kind: "ul", items: ["one", "two"] },
  { kind: "table", header: ["Aspect", "A | B"], rows: [["Leave", "20 days\n(p. 1)"]] },
];

describe("report rendering", () => {
  it("renders Markdown, escaping pipes and newlines inside table cells", () => {
    const md = toMarkdown(blocks);
    expect(md).toContain("# Title");
    expect(md).toContain("*generated today*");
    expect(md).toContain("- one\n- two");
    expect(md).toContain("| Aspect | A \\| B |");
    expect(md).toContain("| Leave | 20 days<br>(p. 1) |");
  });

  it("renders a valid Word file (a ZIP container)", async () => {
    const buf = await toDocx(blocks, "Title");
    expect(buf.subarray(0, 2).toString("latin1")).toBe("PK");
    expect(buf.length).toBeGreaterThan(3000);
  });

  it("formats page references per unit", () => {
    expect(pageRef("PAGE", [1, 3])).toBe("p. 1, 3");
    expect(pageRef("SLIDE", [2])).toBe("slide 2");
    expect(pageRef("PAGE", [])).toBe("");
  });
});
