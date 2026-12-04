"use client";

import { AlertTriangle, CheckCircle2, GitCompareArrows, Lightbulb, Loader2, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ExportMenu } from "@/components/ui/export-menu";
import { AnswerText } from "@/components/answer/answer-text";
import { DocTypeIcon, unitLabel } from "@/components/documents/doc-meta";
import type { Source } from "@/lib/ask";
import { comparisonsApi, type Comparison, type ComparedDocument, type DocKey, type DocRef } from "@/lib/compare-api";
import { cn } from "@/lib/utils";
import { KEY_STYLE, KeyBadge } from "./doc-keys";

/** A page reference as a viewer source (no passage to highlight: comparisons cite whole pages). */
export function refSource(d: ComparedDocument, page: number): Source {
  return {
    index: 0,
    chunkId: `${d.id}:${page}`,
    documentId: d.id,
    documentName: d.name,
    pageUnit: d.pageUnit,
    pageNumber: page,
    similarity: null,
    snippet: "",
  };
}

interface ViewProps {
  comparison: Comparison;
  onOpen: (s: Source) => void;
  activeId?: string | null;
  onDelete: () => void;
  deleting?: boolean;
}

export function ComparisonView({ comparison: c, onOpen, activeId, onDelete, deleting }: ViewProps) {
  const r = c.result;
  const docs = new Map(r.documents.map((d) => [d.key, d]));

  /** Clickable "A p.3" chips */
  function refs(doc: DocKey, pages: number[]) {
    const d = docs.get(doc);
    if (!d || !pages.length) return null;
    return (
      <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
        {pages.map((p) => (
          <button
            key={p}
            onClick={() => onOpen(refSource(d, p))}
            className={cn(
              "rounded px-1.5 text-[10px] font-medium ring-1 hover:brightness-125",
              KEY_STYLE[doc],
              activeId === `${d.id}:${p}` && "ring-2"
            )}
            title={`${d.name}, ${unitLabel(d.pageUnit)} ${p}`}
          >
            {doc} · {d.pageUnit === "PAGE" ? "p." : unitLabel(d.pageUnit)} {p}
          </button>
        ))}
      </span>
    );
  }
  const refList = (list: DocRef[]) => list.map((x, i) => <span key={i}>{refs(x.doc, x.pages)}</span>);

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-semibold">{c.title}</h2>
              <p className="mt-1 text-xs text-muted">
                {new Date(c.createdAt).toLocaleString()}
                {c.focus && ` · Focus: ${c.focus}`}
                {c.model && ` · ${c.model}`}
                {c.latencyMs != null && ` · ${(c.latencyMs / 1000).toFixed(1)}s`}
              </p>
            </div>
            <ExportMenu urlFor={(f) => comparisonsApi.exportUrl(c.id, f)} />
            <button
              onClick={onDelete}
              disabled={deleting}
              className="grid size-8 place-items-center rounded-xl border border-border text-muted hover:text-rose-400 print:hidden"
              aria-label="Delete comparison"
              title="Delete comparison"
            >
              {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {r.documents.map((d) => (
              <div key={d.key} className="flex items-center gap-3 rounded-xl border border-border bg-white/3 px-3 py-2">
                <KeyBadge k={d.key} />
                <DocTypeIcon type={d.type} className="size-7" />
                <span className="min-w-0 flex-1 truncate text-sm" title={d.name}>
                  {d.name}
                </span>
                {d.truncated && (
                  <span className="text-[10px] text-amber-300" title="Only the first part of this long document was compared">
                    partial
                  </span>
                )}
              </div>
            ))}
          </div>

          <AnswerText text={r.overview} sources={[]} />
        </CardContent>
      </Card>

      {r.differences.length > 0 && (
        <Card>
          <CardContent>
            <h3 className="mb-3 flex items-center gap-2 font-semibold">
              <GitCompareArrows className="size-4 text-blue-300" /> Differences
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className="w-40 border-b border-border px-3 py-2 text-left text-xs font-medium text-muted">Aspect</th>
                    {r.documents.map((d) => (
                      <th key={d.key} className="border-b border-border px-3 py-2 text-left text-xs font-medium text-muted">
                        <span className="flex items-center gap-2">
                          <KeyBadge k={d.key} />
                          <span className="truncate" title={d.name}>
                            {d.name}
                          </span>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.differences.map((row, i) => (
                    <tr key={i} className="align-top">
                      <td className="border-b border-border px-3 py-2.5 font-medium">{row.aspect}</td>
                      {r.documents.map((d) => {
                        const v = row.values.find((x) => x.doc === d.key);
                        const missing = !v || /^not mentioned/i.test(v.text);
                        return (
                          <td key={d.key} className={cn("border-b border-border px-3 py-2.5", missing ? "italic text-muted" : "text-slate-200")}>
                            {v ? v.text : "Not mentioned"}
                            {v && refs(d.key, v.pages)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {r.similarities.length > 0 && (
          <Card>
            <CardContent>
              <h3 className="mb-3 flex items-center gap-2 font-semibold">
                <CheckCircle2 className="size-4 text-emerald-400" /> Similarities
              </h3>
              <ul className="space-y-2 text-sm text-slate-200">
                {r.similarities.map((s, i) => (
                  <li key={i}>
                    {s.text}
                    {refList(s.refs)}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {r.conflicts.length > 0 && (
          <Card className="border-amber-500/30">
            <CardContent>
              <h3 className="mb-3 flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4 text-amber-400" /> Conflicts
              </h3>
              <ul className="space-y-2 text-sm text-slate-200">
                {r.conflicts.map((s, i) => (
                  <li key={i}>
                    {s.text}
                    {refList(s.refs)}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {r.unique.map((u) => {
          const d = docs.get(u.doc);
          return (
            <Card key={u.doc}>
              <CardContent>
                <h3 className="mb-3 flex items-center gap-2 font-semibold">
                  <KeyBadge k={u.doc} /> <span className="truncate">Only in {d?.name ?? u.doc}</span>
                </h3>
                <ul className="space-y-2 text-sm text-slate-200">
                  {u.points.map((p, i) => (
                    <li key={i}>
                      {p.text}
                      {refs(u.doc, p.pages)}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {r.conclusion && (
        <Card className="border-indigo-500/30">
          <CardContent className="flex gap-3">
            <Lightbulb className="mt-0.5 size-5 shrink-0 text-indigo-300" />
            <div>
              <h3 className="font-semibold">Conclusion</h3>
              <p className="mt-1 text-sm text-slate-200">{r.conclusion}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <p className="text-center text-[11px] text-muted">AI-generated comparison: check the cited pages for anything important.</p>
    </div>
  );
}
