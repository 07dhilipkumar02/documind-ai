import { Fragment } from "react";

const STOPWORDS = new Set(
  "a an and are as at be by for from how in is it of on or the to was what when where which who why with many much does do".split(" ")
);

/** Highlights the query's meaningful words inside text (case-insensitive). */
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter(
    (t) => t.length > 2 && !STOPWORDS.has(t)
  );
  if (!terms.length) return <>{text}</>;

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "giu");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded bg-blue-500/30 px-0.5 text-blue-100">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

/** Trims a long chunk to a window around the first query hit. */
export function excerpt(text: string, query: string, max = 420) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const first = (query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [])
    .map((t) => clean.toLowerCase().indexOf(t))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0];
  const start = Math.max(0, Math.min((first ?? 0) - 120, clean.length - max));
  return `${start > 0 ? "…" : ""}${clean.slice(start, start + max)}${start + max < clean.length ? "…" : ""}`;
}
