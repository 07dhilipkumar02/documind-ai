"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, Download, ExternalLink, Loader2, MessageSquare, RotateCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DocStatusBadge,
  DocTypeIcon,
  OcrBadge,
  formatDate,
  isPending,
  pageSummary,
  unitLabel,
} from "@/components/documents/doc-meta";
import { useUploads } from "@/components/documents/upload-provider";
import { SummaryCard } from "@/components/documents/summary-card";
import { useAsync, usePolling } from "@/hooks/use-async";
import { documentsApi, type DocumentPages } from "@/lib/api";
import { formatBytes } from "@/lib/utils";

const BATCH = 20;

function ExtractedText({ id, ready, unit }: { id: string; ready: boolean; unit: DocumentPages["pageUnit"] }) {
  const [pages, setPages] = useState<DocumentPages["items"]>([]);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (from: number) => {
      setLoading(true);
      try {
        const res = await documentsApi.pages(id, from, BATCH);
        setPages((prev) => (from === 1 ? res.items : [...prev, ...res.items]));
        setDone(res.items.length < BATCH);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load text");
      } finally {
        setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    if (ready) void load(1);
  }, [ready, load]);

  // Deep links from search results (#page-N): scroll once that page's text is on screen
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (scrolled || !pages.length) return;
    const el = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setScrolled(true);
    }
  }, [pages, scrolled]);

  if (!ready) return <p className="text-sm text-muted">Text will appear here once processing finishes.</p>;

  const label = unitLabel(unit);
  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-rose-400">{error}</p>}
      {pages.map((p) => (
        <section
          key={p.pageNumber}
          id={`page-${p.pageNumber}`}
          className="scroll-mt-6 rounded-xl border border-border bg-white/2 target:ring-2 target:ring-blue-500/60"
        >
          <header className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted">
            {label} {p.pageNumber}
            {p.usedOcr && <OcrBadge />}
          </header>
          <pre className="whitespace-pre-wrap break-words px-4 py-3 font-sans text-sm leading-relaxed text-slate-200">
            {p.text || <span className="italic text-muted">No text on this {label}.</span>}
          </pre>
        </section>
      ))}
      {loading && <Loader2 className="mx-auto size-6 animate-spin text-blue-400" />}
      {!loading && !done && pages.length > 0 && (
        <Button variant="outline" className="w-full" onClick={() => void load(pages[pages.length - 1].pageNumber + 1)}>
          Load more
        </Button>
      )}
    </div>
  );
}

export default function DocumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { notifyChanged } = useUploads();
  const [busy, setBusy] = useState<"retry" | "delete" | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, error, reload } = useAsync(() => documentsApi.get(id), [id]);
  const doc = data?.document;
  // Poll while processing, and while a background summary is being written
  usePolling(!!doc && (isPending(doc.status) || doc.summaryStatus === "PENDING"), () => void reload(true), 3000);

  async function retry() {
    setBusy("retry");
    setActionError(null);
    try {
      await documentsApi.reprocess(id);
      await reload(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!doc || !window.confirm(`Delete "${doc.originalName}"? This cannot be undone.`)) return;
    setBusy("delete");
    try {
      await documentsApi.remove(id);
      notifyChanged();
      router.replace("/documents");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed");
      setBusy(null);
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link href="/documents" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground">
          <ArrowLeft className="size-4" /> My Documents
        </Link>
        <Card className="p-10 text-center text-muted">{error}</Card>
      </div>
    );
  }
  if (!doc) return <Loader2 className="mx-auto mt-20 size-8 animate-spin text-blue-400" />;

  const facts: [string, string | null][] = [
    ["Type", doc.type],
    ["Size", formatBytes(doc.sizeBytes)],
    ["Length", pageSummary(doc)],
    ["Characters", doc.charCount != null ? doc.charCount.toLocaleString() : null],
    ["Search chunks", doc.status === "READY" && doc._count ? String(doc._count.chunks) : null],
    ["Title", doc.title],
    ["Author", doc.author],
    ["Uploaded", formatDate(doc.createdAt)],
    ["Processed", doc.processedAt ? formatDate(doc.processedAt) : null],
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/documents" className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground print:hidden">
        <ArrowLeft className="size-4" /> My Documents
      </Link>

      <header className="flex flex-wrap items-start gap-4">
        <DocTypeIcon type={doc.type} className="size-12" />
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-bold tracking-tight">{doc.originalName}</h1>
          <div className="mt-1 flex items-center gap-2">
            <DocStatusBadge status={doc.status} error={doc.error} />
            {doc.usedOcr && <OcrBadge />}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {doc.status === "READY" && (
            <Button asChild>
              <Link href={`/chat?doc=${doc.id}`}>
                <MessageSquare /> Chat about this document
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <a href={documentsApi.fileUrl(doc.id)} target="_blank" rel="noreferrer">
              <ExternalLink /> Open
            </a>
          </Button>
          <Button variant="outline" asChild>
            <a href={documentsApi.fileUrl(doc.id, true)}>
              <Download /> Download
            </a>
          </Button>
          <Button variant="outline" onClick={() => void remove()} disabled={busy === "delete"} className="hover:text-rose-400">
            {busy === "delete" ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </Button>
        </div>
      </header>

      {actionError && <p className="text-sm text-rose-400">{actionError}</p>}

      {doc.status === "FAILED" && (
        <Card className="flex flex-wrap items-center gap-3 border-rose-500/30 p-4">
          <AlertTriangle className="size-5 text-rose-400" />
          <p className="flex-1 text-sm">{doc.error ?? "Processing failed."}</p>
          <Button size="sm" onClick={() => void retry()} disabled={busy === "retry"}>
            <RotateCw className={busy === "retry" ? "animate-spin" : undefined} /> Retry
          </Button>
        </Card>
      )}

      {doc.warnings.length > 0 && (
        <Card className="space-y-1 border-amber-500/30 p-4">
          {doc.warnings.map((w) => (
            <p key={w} className="flex items-center gap-2 text-sm text-amber-300">
              <AlertTriangle className="size-4 shrink-0" /> {w}
            </p>
          ))}
        </Card>
      )}

      <SummaryCard doc={doc} onUpdated={() => void reload(true)} />

      <div className="grid gap-6 lg:grid-cols-3 print:hidden">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2 text-sm">
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-muted">{k}</dt>
                    <dd className="truncate text-right" title={v ?? undefined}>
                      {v}
                    </dd>
                  </div>
                ))}
            </dl>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Extracted text</CardTitle>
          </CardHeader>
          <CardContent>
            <ExtractedText id={doc.id} ready={doc.status === "READY"} unit={doc.pageUnit} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

