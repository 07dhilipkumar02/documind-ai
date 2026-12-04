"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Info, Loader2, Search as SearchIcon, Sparkles, Type } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DocTypeIcon, unitLabel } from "@/components/documents/doc-meta";
import { Highlight, excerpt } from "@/components/search/highlight";
import { useAsync } from "@/hooks/use-async";
import { documentsApi, searchApi, type SearchResponse } from "@/lib/api";

const EXAMPLES = ["How many days of annual leave do employees get?", "contract value", "remote work policy"];

function Relevance({ similarity }: { similarity: number | null }) {
  if (similarity == null) return null;
  const pct = Math.round(Math.max(0, Math.min(1, similarity)) * 100);
  return (
    <div className="flex items-center gap-2 text-xs text-muted" title={`Semantic similarity ${pct}%`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-linear-to-r from-blue-500 to-indigo-400" style={{ width: `${pct}%` }} />
      </div>
      {pct}%
    </div>
  );
}

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Only processed documents are searchable
  const { data: docs } = useAsync(() => documentsApi.list({ status: "READY", pageSize: 100 }), []);

  async function run(q = query) {
    const text = q.trim();
    if (text.length < 2) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      setResult(await searchApi.search(text, { documentIds: documentId ? [documentId] : undefined, signal: ctrl.signal }));
    } catch (err) {
      if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Search</h1>
        <p className="mt-1 text-muted">Find passages by meaning, not just exact words, across all your documents.</p>
      </header>

      <form
        className="flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <div className="relative min-w-64 flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask or describe what you're looking for..."
            className="h-12 pl-9 text-base"
            maxLength={500}
            aria-label="Search query"
            autoFocus
          />
        </div>
        <select
          value={documentId}
          onChange={(e) => setDocumentId(e.target.value)}
          className="h-12 max-w-64 rounded-xl border border-border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/60"
          aria-label="Limit to document"
        >
          <option value="">All documents</option>
          {docs?.items.map((d) => (
            <option key={d.id} value={d.id}>
              {d.originalName}
            </option>
          ))}
        </select>
        <Button type="submit" size="lg" disabled={loading || query.trim().length < 2}>
          {loading ? <Loader2 className="animate-spin" /> : <SearchIcon />} Search
        </Button>
      </form>

      {error && <p className="text-sm text-rose-400">{error}</p>}

      {result?.notice && (
        <Card className="flex items-start gap-3 border-amber-500/30 p-4 text-sm text-amber-200">
          <Info className="mt-0.5 size-4 shrink-0" /> {result.notice}
        </Card>
      )}

      {!result && !loading && (
        <Card className="p-8 text-center">
          <Sparkles className="mx-auto size-8 text-indigo-400" />
          <p className="mt-3 text-sm text-muted">Try a question or a phrase:</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => {
                  setQuery(ex);
                  void run(ex);
                }}
                className="rounded-lg bg-white/5 px-3 py-1.5 text-sm hover:bg-white/10"
              >
                {ex}
              </button>
            ))}
          </div>
        </Card>
      )}

      {result && (
        <div className={loading ? "space-y-3 opacity-60" : "space-y-3"}>
          <p className="text-sm text-muted">
            {result.results.length} result{result.results.length === 1 ? "" : "s"} · {result.tookMs} ms ·{" "}
            {result.mode === "hybrid" ? "semantic + keyword" : "keyword only"}
          </p>

          {result.results.length === 0 && (
            <Card className="p-8 text-center text-sm text-muted">
              No relevant passages found. Try different wording, or check that your documents have finished processing.
            </Card>
          )}

          {result.results.map((hit) => (
            <Card key={hit.chunkId} className="p-4">
              <div className="flex flex-wrap items-center gap-3">
                <DocTypeIcon type={hit.documentType} className="size-8" />
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/documents/${hit.documentId}${hit.pageNumber ? `#page-${hit.pageNumber}` : ""}`}
                    className="block truncate font-medium hover:text-blue-300 hover:underline"
                  >
                    {hit.documentName}
                  </Link>
                  {hit.pageNumber != null && (
                    <p className="text-xs capitalize text-muted">
                      {unitLabel(hit.pageUnit)} {hit.pageNumber}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex gap-1">
                    {hit.matchedBy.includes("semantic") && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        <Sparkles className="size-3" /> meaning
                      </span>
                    )}
                    {hit.matchedBy.includes("keyword") && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        <Type className="size-3" /> keyword
                      </span>
                    )}
                  </div>
                  <Relevance similarity={hit.similarity} />
                </div>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                <Highlight text={excerpt(hit.content, result.query)} query={result.query} />
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
