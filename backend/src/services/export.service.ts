import { prisma } from "../lib/prisma.js";
import { formatDate, pageRef, type Block } from "../lib/report.js";
import { HttpError } from "../middleware/error-handler.js";
import type { StoredSummary } from "./summary.service.js";
import type { ComparisonResult } from "./comparison.service.js";
import * as comparisonService from "./comparison.service.js";
import * as chatService from "./chat.service.js";

const withPages = (text: string, unit: string, pages: number[]) => (pages.length ? `${text} (${pageRef(unit, pages)})` : text);

export async function summaryReport(userId: string, documentId: string) {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, userId },
    select: { originalName: true, pageCount: true, pageUnit: true, summary: true },
  });
  if (!doc) throw new HttpError(404, "Document not found");
  const s = doc.summary as unknown as StoredSummary | null;
  if (!s) throw new HttpError(404, "This document has no summary yet.");
  const unit = s.pageUnit ?? doc.pageUnit;

  const blocks: Block[] = [
    { kind: "h1", text: s.title || doc.originalName },
    {
      kind: "meta",
      text: [
        `Summary of ${doc.originalName}`,
        s.documentType,
        doc.pageCount ? `${doc.pageCount} ${unit.toLowerCase()}${doc.pageCount > 1 ? "s" : ""}` : null,
        `generated ${formatDate(s.generatedAt)}`,
        s.model,
      ]
        .filter(Boolean)
        .join(" · "),
    },
    { kind: "h2", text: "Overview" },
    { kind: "p", text: s.overview },
  ];
  if (s.truncated) blocks.push({ kind: "meta", text: "Very long document: only the first part was summarized." });
  if (s.keyPoints.length) {
    blocks.push({ kind: "h2", text: "Key points" }, { kind: "ul", items: s.keyPoints.map((p) => withPages(p.text, unit, p.pages)) });
  }
  if (s.keyFacts.length) {
    blocks.push(
      { kind: "h2", text: "Key facts" },
      { kind: "table", header: ["Fact", "Value", "Source"], rows: s.keyFacts.map((f) => [f.label, f.value, f.page ? pageRef(unit, [f.page]) : ""]) }
    );
  }
  if (s.actionItems.length) {
    blocks.push({ kind: "h2", text: "Action items" }, { kind: "ul", items: s.actionItems.map((p) => withPages(p.text, unit, p.pages)) });
  }
  if (s.topics.length) blocks.push({ kind: "h2", text: "Topics" }, { kind: "p", text: s.topics.join(", ") });

  return { blocks, title: s.title || doc.originalName, filename: `${doc.originalName.replace(/\.[^.]+$/, "")} - summary` };
}

export async function comparisonReport(userId: string, id: string) {
  const c = await comparisonService.get(userId, id);
  const r: ComparisonResult = c.result;
  const docs = new Map(r.documents.map((d) => [d.key as string, d]));
  const label = (key: string) => `${key}: ${docs.get(key)?.name ?? "?"}`;
  const refText = (refs: { doc: string; pages: number[] }[]) =>
    refs.length ? ` (${refs.map((x) => `${x.doc}${x.pages.length ? ` ${pageRef(docs.get(x.doc)?.pageUnit ?? "PAGE", x.pages)}` : ""}`).join("; ")})` : "";

  const blocks: Block[] = [
    { kind: "h1", text: c.title },
    { kind: "meta", text: [`Compared ${formatDate(c.createdAt)}`, c.focus ? `Focus: ${c.focus}` : null, c.model].filter(Boolean).join(" · ") },
    { kind: "h2", text: "Documents" },
    { kind: "ul", items: r.documents.map((d) => `**${d.key}**: ${d.name}${d.truncated ? " (only the first part was compared)" : ""}`) },
    { kind: "h2", text: "Overview" },
    { kind: "p", text: r.overview },
  ];
  if (r.differences.length) {
    blocks.push(
      { kind: "h2", text: "Differences" },
      {
        kind: "table",
        header: ["Aspect", ...r.documents.map((d) => label(d.key))],
        rows: r.differences.map((d) => [
          d.aspect,
          ...r.documents.map((doc) => {
            const v = d.values.find((x) => x.doc === doc.key);
            return v ? withPages(v.text, doc.pageUnit, v.pages) : "—";
          }),
        ]),
      }
    );
  }
  if (r.similarities.length) {
    blocks.push({ kind: "h2", text: "Similarities" }, { kind: "ul", items: r.similarities.map((s) => s.text + refText(s.refs)) });
  }
  if (r.conflicts.length) {
    blocks.push({ kind: "h2", text: "Conflicts" }, { kind: "ul", items: r.conflicts.map((s) => s.text + refText(s.refs)) });
  }
  for (const u of r.unique) {
    const d = docs.get(u.doc);
    blocks.push({ kind: "h3", text: `Only in ${label(u.doc)}` }, { kind: "ul", items: u.points.map((p) => withPages(p.text, d?.pageUnit ?? "PAGE", p.pages)) });
  }
  if (r.conclusion) blocks.push({ kind: "h2", text: "Conclusion" }, { kind: "p", text: r.conclusion });

  return { blocks, title: c.title, filename: `${c.title} - comparison` };
}

export async function chatReport(userId: string, chatId: string) {
  const chat = await chatService.get(userId, chatId);
  const blocks: Block[] = [
    { kind: "h1", text: chat.title },
    {
      kind: "meta",
      text: `Chat exported ${formatDate(new Date())} · ${
        chat.documents.length ? `Documents: ${chat.documents.map((d) => d.originalName).join(", ")}` : "All documents"
      }`,
    },
  ];
  for (const m of chat.messages) {
    if (m.role === "user") {
      blocks.push({ kind: "h3", text: `Q: ${m.content}` });
      continue;
    }
    blocks.push({ kind: "p", text: m.content + (m.stopped ? "\n\n*(stopped before finishing)*" : "") });
    if (m.citations.length) {
      blocks.push({ kind: "meta", text: "Sources:" }, {
        kind: "ul",
        items: m.citations.map((s) => `[${s.index}] ${s.documentName}${s.pageNumber != null ? `, ${s.pageUnit.toLowerCase()} ${s.pageNumber}` : ""}`),
      });
    }
  }
  return { blocks, title: chat.title, filename: `${chat.title} - chat` };
}
