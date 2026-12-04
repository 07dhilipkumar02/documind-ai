import { describe, expect, it } from "vitest";
import { locate, locateRange } from "./locate";

const page = "Annual Leave\n\nEmployees are entitled to 20 days\nof annual leave per year.\n\nSick leave is 10 days.";

describe("locate", () => {
  it("finds a passage even when line breaks differ", () => {
    const r = locate(page, "Employees are entitled to 20 days of annual leave per year.");
    expect(r?.match).toBe("Employees are entitled to 20 days\nof annual leave per year.");
    expect(r?.before).toBe("Annual Leave\n\n");
  });

  it("ignores the trailing ellipsis of truncated snippets", () => {
    expect(locate(page, "Sick leave is 10…")?.match).toBe("Sick leave is 10");
  });

  it("treats regex characters in the snippet literally", () => {
    expect(locate("Cost (EUR) is $5.00 + tax", "(EUR) is $5.00 +")?.match).toBe("(EUR) is $5.00 +");
  });

  it("falls back to anchoring on the first words when the whole passage doesn't match", () => {
    const snippet = "Employees are entitled to 20 days of annual leave EVERY SINGLE year, which is generous indeed for staff";
    const r = locateRange(page, snippet);
    expect(r?.start).toBe(page.indexOf("Employees"));
  });

  it("returns null when the passage isn't on the page", () => {
    expect(locate(page, "quarterly revenue")).toBeNull();
    expect(locate(page, "")).toBeNull();
  });
});
