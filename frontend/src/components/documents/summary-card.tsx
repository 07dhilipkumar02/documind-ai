"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, RotateCw, Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ExportMenu } from "@/components/ui/export-menu";
import { AnswerText } from "@/components/answer/answer-text";
import { unitLabel } from "./doc-meta";
import { documentsApi, type DocumentItem, type PageUnit, type SummaryLength } from "@/lib/api";
import { cn } from "@/lib/utils";

const LENGTHS: { value: SummaryLength; label: string }[] = [
  { value: "brief", label: "Brief" },
  { value: "standard", label: "Standard" },
  { value: "detailed", label: "Detailed" },
];

/** "p. 3" links that jump to the page in the extracted text below. */
function PageLinks({ pages, unit }: { pages: number[]; unit: PageUnit }) {
  if (!pages.length) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
      {pages.map((p) => (
        <a
          key={p}
          href={`#page-${p}`}
          className="rounded bg-blue-500/20 px-1.5 text-[10px] font-medium text-blue-200 hover:bg-blue-500/40 print:bg-transparent print:text-slate-500"
          title={`Go to ${unitLabel(unit)} ${p}`}
        >
          {unit === "PAGE" ? "p." : unitLabel(unit)} {p}
        </a>
      ))}
    </span>
  );
}

interface SummaryCardProps {
  doc: DocumentItem;
  onUpdated: () => void;
}

export function SummaryCard({ doc, onUpdated }: SummaryCardProps) {
  const s = doc.summary;
  const [length, setLength] = useState<SummaryLength>(s?.length ?? "standard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = doc.status === "READY";
  const generating = busy || doc.summaryStatus === "PENDING";

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      await documentsApi.summarize(doc.id, length);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Summary failed");
    } finally {
      setBusy(false);
      onUpdated();
    }
  }

  const failure = error ?? (doc.summaryStatus === "FAILED" ? doc.summaryError : null);

  return (
    <Card className="summary-print">
      <CardHeader className="flex-wrap gap-3">
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-indigo-300 print:hidden" /> AI Summary
        </CardTitle>
        {ready && (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="flex rounded-lg bg-white/5 p-0.5 text-xs" role="radiogroup" aria-label="Summary length">
              {LENGTHS.map((l) => (
                <button
                  key={l.value}
                  role="radio"
                  aria-checked={length === l.value}
                  onClick={() => setLength(l.value)}
                  disabled={generating}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-muted hover:text-foreground",
                    length === l.value && "bg-white/15 text-foreground"
                  )}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <Button size="sm" variant={s ? "outline" : "default"} onClick={() => void generate()} disabled={generating}>
              {generating ? <Loader2 className="animate-spin" /> : s ? <RotateCw /> : <Sparkles />}
              {s ? "Regenerate" : "Summarize"}
            </Button>
            {s && <ExportMenu urlFor={(f) => documentsApi.summaryExportUrl(doc.id, f)} />}
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {!ready && <p className="text-sm text-muted">The summary is available once the document has been processed.</p>}

        {ready && generating && (
          <p className="flex items-center gap-2 rounded-xl bg-indigo-500/10 px-4 py-3 text-sm text-indigo-200 print:hidden">
            <Loader2 className="size-4 animate-spin" />
            Reading the document and writing a summary… this can take up to a minute.
          </p>
        )}

        {ready && failure && !generating && (
          <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300 print:hidden">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span className="flex-1">
              {s ? "Couldn't regenerate the summary: " : "Couldn't summarize this document: "}
              {failure}
            </span>
            <button onClick={() => void generate()} className="font-medium underline-offset-2 hover:underline">
              Try again
            </button>
          </p>
        )}

        {ready && !s && !generating && !failure && (
          <p className="text-sm text-muted">
            Get an overview, key points, key facts and action items, each linked to the {unitLabel(doc.pageUnit)} it comes from.
          </p>
        )}

        {s && (
          <div className={cn("space-y-5", generating && "opacity-50")}>
            <div>
              {s.title && <h3 className="text-lg font-semibold">{s.title}</h3>}
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {s.documentType && (
                  <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs text-indigo-200">{s.documentType}</span>
                )}
                {s.topics
                  .filter((t) => t.toLowerCase() !== s.documentType.toLowerCase())
                  .map((t) => (
                    <span key={t} className="rounded-md bg-white/8 px-2 py-0.5 text-xs text-muted">
                      {t}
                    </span>
                  ))}
              </div>
            </div>

            <AnswerText text={s.overview} sources={[]} />

            {s.keyPoints.length > 0 && (
              <section>
                <h4 className="mb-2 text-sm font-semibold">Key points</h4>
                <ul className="space-y-1.5 text-sm text-slate-200">
                  {s.keyPoints.map((p, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="print-dot mt-2 size-1.5 shrink-0 rounded-full bg-blue-400" />
                      <span>
                        {p.text}
                        <PageLinks pages={p.pages} unit={doc.pageUnit} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {s.keyFacts.length > 0 && (
              <section>
                <h4 className="mb-2 text-sm font-semibold">Key facts</h4>
                <dl className="grid gap-2 sm:grid-cols-2">
                  {s.keyFacts.map((f, i) => (
                    <div key={i} className="rounded-xl border border-border bg-white/3 px-3 py-2">
                      <dt className="flex items-center justify-between gap-2 text-xs text-muted">
                        {f.label}
                        {f.page && <PageLinks pages={[f.page]} unit={doc.pageUnit} />}
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {s.actionItems.length > 0 && (
              <section>
                <h4 className="mb-2 text-sm font-semibold">Action items</h4>
                <ul className="space-y-1.5 text-sm text-slate-200">
                  {s.actionItems.map((p, i) => (
                    <li key={i} className="flex gap-2">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                      <span>
                        {p.text}
                        <PageLinks pages={p.pages} unit={doc.pageUnit} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <p className="text-[11px] text-muted">
              {s.length[0].toUpperCase() + s.length.slice(1)} summary · {new Date(s.generatedAt).toLocaleString()}
              {s.model && ` · ${s.model}`} · {(s.latencyMs / 1000).toFixed(1)}s
              {s.sections > 1 && ` · summarized in ${s.sections} parts`}
              {s.truncated && " · very long document: only the first part was summarized"}
              {" · AI-generated: verify important details against the source"}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
