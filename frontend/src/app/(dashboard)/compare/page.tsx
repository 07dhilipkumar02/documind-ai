"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Columns2, GitCompareArrows, History, Loader2, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DocPicker } from "@/components/compare/doc-picker";
import { ComparisonView } from "@/components/compare/comparison-view";
import { KeyBadge } from "@/components/compare/doc-keys";
import { SourceViewer } from "@/components/viewer/source-viewer";
import { relativeTime } from "@/components/chat/chat-list";
import { useAsync } from "@/hooks/use-async";
import type { Source } from "@/lib/ask";
import { comparisonsApi, type Comparison } from "@/lib/compare-api";
import { cn } from "@/lib/utils";

const FOCUS_IDEAS = ["Prices and payment terms", "Obligations and deadlines", "Leave and benefits", "Risks and liabilities"];

function ComparePage() {
  const router = useRouter();
  const openId = useSearchParams().get("id");

  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState("");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [current, setCurrent] = useState<Comparison | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const history = useAsync(() => comparisonsApi.list(1, 30), [historyVersion]);

  // Follow ?id= : open a saved comparison
  useEffect(() => {
    setSource(null);
    setLoadError(null);
    if (!openId) return setCurrent(null);
    if (current?.id === openId) return;
    let cancelled = false;
    comparisonsApi
      .get(openId)
      .then(({ comparison }) => !cancelled && setCurrent(comparison))
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : "Could not load the comparison"));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the URL drives loading
  }, [openId]);

  async function run() {
    setRunning(true);
    setRunError(null);
    try {
      const { comparison } = await comparisonsApi.create(selected, focus);
      setCurrent(comparison);
      setHistoryVersion((v) => v + 1);
      router.push(`/compare?id=${comparison.id}`, { scroll: false });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "The comparison failed");
    } finally {
      setRunning(false);
    }
  }

  async function remove() {
    if (!current || !confirm(`Delete "${current.title}"?`)) return;
    setDeleting(true);
    try {
      await comparisonsApi.remove(current.id);
      setHistoryVersion((v) => v + 1);
      router.push("/compare");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not delete");
    } finally {
      setDeleting(false);
    }
  }

  const showSetup = !openId;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Columns2 className="size-6 text-blue-400" /> Compare Documents
          </h1>
          <p className="mt-1 text-sm text-muted">
            Side-by-side differences, similarities and conflicts between 2–4 documents, with page references.
          </p>
        </div>
        {!showSetup && (
          <Button variant="outline" onClick={() => router.push("/compare")}>
            <Plus /> New comparison
          </Button>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="space-y-6 print:hidden">
          {showSetup && (
            <Card>
              <CardHeader>
                <CardTitle>1. Choose documents</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <DocPicker value={selected} onChange={setSelected} disabled={running} />

                <div>
                  <label htmlFor="focus" className="text-sm font-semibold">
                    2. Focus <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <input
                    id="focus"
                    value={focus}
                    onChange={(e) => setFocus(e.target.value.slice(0, 300))}
                    disabled={running}
                    placeholder="e.g. leave policies, pricing, deadlines"
                    className="mt-2 w-full rounded-xl border border-border bg-white/5 px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-blue-400/60"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FOCUS_IDEAS.map((f) => (
                      <button
                        key={f}
                        onClick={() => setFocus(f)}
                        disabled={running}
                        className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-muted hover:bg-white/10 hover:text-foreground"
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <Button className="w-full" onClick={() => void run()} disabled={running || selected.length < 2}>
                  {running ? <Loader2 className="animate-spin" /> : <GitCompareArrows />}
                  {running ? "Comparing…" : `Compare ${selected.length >= 2 ? selected.length : ""} documents`}
                </Button>
                {runError && (
                  <p className="flex items-start gap-2 text-sm text-rose-400">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" /> {runError}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4 text-muted" /> Past comparisons
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              {history.loading && !history.data && <Loader2 className="mx-auto size-5 animate-spin text-muted" />}
              {history.data && !history.data.items.length && <p className="text-sm text-muted">No comparisons yet.</p>}
              <ul className="space-y-1">
                {history.data?.items.map((h) => (
                  <li key={h.id}>
                    <button
                      onClick={() => router.push(`/compare?id=${h.id}`, { scroll: false })}
                      className={cn(
                        "w-full rounded-xl px-3 py-2 text-left hover:bg-white/5",
                        h.id === openId && "bg-white/10 hover:bg-white/10"
                      )}
                    >
                      <span className="block truncate text-sm font-medium">{h.title}</span>
                      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                        {h.documents.map((d) => (
                          <KeyBadge key={d.key} k={d.key} className="size-4 text-[9px]" />
                        ))}
                        <span className="ml-1">{relativeTime(h.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0">
          {running && (
            <Card className="grid min-h-80 place-items-center p-10 text-center">
              <div>
                <Loader2 className="mx-auto size-8 animate-spin text-blue-400" />
                <p className="mt-4 font-medium">Reading and comparing your documents…</p>
                <p className="mt-1 text-sm text-muted">This usually takes 10–60 seconds, depending on their length.</p>
              </div>
            </Card>
          )}

          {!running && loadError && <Card className="p-10 text-center text-sm text-rose-400">{loadError}</Card>}

          {!running && !loadError && openId && !current && <Loader2 className="mx-auto mt-16 size-7 animate-spin text-muted" />}

          {!running && current && openId === current.id && (
            <ComparisonView
              comparison={current}
              onOpen={setSource}
              activeId={source?.chunkId}
              onDelete={() => void remove()}
              deleting={deleting}
            />
          )}

          {!running && showSetup && (
            <Card className="grid min-h-80 place-items-center p-10 text-center">
              <div className="max-w-md">
                <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-blue-500/15">
                  <GitCompareArrows className="size-7 text-blue-300" />
                </div>
                <p className="mt-4 font-medium">Pick two to four documents to compare</p>
                <p className="mt-1 text-sm text-muted">
                  For example two versions of a policy, competing offers, or contracts from different vendors. You get a
                  table of differences, shared points, conflicts, and what only one document covers, each linked to its page.
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>

      {source && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 print:hidden" onClick={() => setSource(null)} />
          <Card className="fixed inset-y-4 right-4 z-50 flex w-[min(600px,calc(100vw-2rem))] flex-col p-4 print:hidden">
            <SourceViewer source={source} onClose={() => setSource(null)} className="flex-1" />
          </Card>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <ComparePage />
    </Suspense>
  );
}
