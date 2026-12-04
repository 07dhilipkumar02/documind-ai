import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Source } from "@/lib/ask";
import { AnswerText } from "./answer-text";

const source: Source = {
  index: 1,
  chunkId: "c1",
  documentId: "d1",
  documentName: "policy.pdf",
  pageUnit: "PAGE",
  pageNumber: 3,
  similarity: 0.7,
  snippet: "…",
};

afterEach(cleanup);

describe("AnswerText", () => {
  it("renders citations as clickable chips that open the source", () => {
    const onCite = vi.fn();
    render(<AnswerText text="Leave is 20 days [1]." sources={[source]} onCite={onCite} />);
    const chip = screen.getByRole("button", { name: "1" });
    expect(chip.getAttribute("title")).toBe("policy.pdf, page 3");
    fireEvent.click(chip);
    expect(onCite).toHaveBeenCalledWith(source);
  });

  it("neutralizes javascript: links from document text echoed by the model", () => {
    const { container } = render(<AnswerText text="[click me](javascript:alert(1))" sources={[]} />);
    const link = container.querySelector("a");
    expect(link?.getAttribute("href") ?? "").not.toMatch(/javascript:/i);
  });

  it("opens ordinary links in a new tab without referrer", () => {
    const { container } = render(<AnswerText text="[site](https://example.com)" sources={[]} />);
    const link = container.querySelector("a")!;
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("does not render raw HTML from the answer", () => {
    const { container } = render(<AnswerText text={'<img src=x onerror="alert(1)">Hi'} sources={[]} />);
    expect(container.querySelector("img")).toBeNull();
  });
});
