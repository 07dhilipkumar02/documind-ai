"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileUp, Loader2, RotateCw, Search, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DocStatusBadge, DocTypeIcon, OcrBadge, formatDate, isPending, pageSummary } from "./doc-meta";
import { useUploads } from "./upload-provider";
import { useAsync, useDebounced, usePolling } from "@/hooks/use-async";
import { documentsApi, type DocumentItem, type DocumentStatus, type DocumentType } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";

const PAGE_SIZE = 10;
const TYPES: DocumentType[] = ["PDF", "DOCX", "PPTX", "TXT"];
const STATUSES: { value: DocumentStatus; label: string }[] = [
  { value: "UPLOADED", label: "Queued" },
  { value: "PROCESSING", label: "Processing" },
  { value: "READY", label: "Ready" },
  { value: "FAILED", label: "Failed" },
];

const selectClass =
  "h-10 rounded-xl border border-border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/60";

export function DocumentsTable() {
  const { version, notifyChanged, openPicker } = useUploads();
  const [q, setQ] = useState("");
  const [type, setType] = useState<DocumentType | "">("");
  const [status, setStatus] = useState<DocumentStatus | "">("");
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const query = useDebounced(q.trim());

  const { data, error, loading, reload } = useAsync(
    () =>
      documentsApi.list({
        q: query || undefined,
        type: type || undefined,
        status: status || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    [query, type, status, page, version]
  );
  // Live status updates while anything on screen is still being processed
  usePolling(!!data?.items.some((d) => isPending(d.status)), () => void reload(true));

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtered = Boolean(query || type || status);

  async function remove(doc: DocumentItem) {
    if (!window.confirm(`Delete "${doc.originalName}"? This also removes its chat references and cannot be undone.`)) return;
    setDeleting(doc.id);
    setActionError(null);
    try {
      await documentsApi.remove(doc.id);
      // Step back a page if we just emptied the last one
      if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      notifyChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(null);
    }
  }

  async function retry(doc: DocumentItem) {
    setRetrying(doc.id);
    setActionError(null);
    try {
      await documentsApi.reprocess(doc.id);
      await reload(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetrying(null);
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap gap-3 border-b border-border p-4">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search by file name..."
            className="pl-9"
            aria-label="Search documents"
          />
        </div>
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value as DocumentType | "");
            setPage(1);
          }}
          className={selectClass}
          aria-label="Filter by type"
        >
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as DocumentStatus | "");
            setPage(1);
          }}
          className={selectClass}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {(error || actionError) && <p className="px-4 pt-4 text-sm text-rose-400">{error ?? actionError}</p>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">Size</th>
              <th className="hidden px-4 py-3 font-medium sm:table-cell">Uploaded</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className={cn("divide-y divide-border", loading && data && "opacity-60")}>
            {loading && !data &&
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={5} className="px-4 py-3">
                    <div className="h-9 animate-pulse rounded-lg bg-white/5" />
                  </td>
                </tr>
              ))}

            {data?.items.map((d) => (
              <tr key={d.id} className="hover:bg-white/3">
                <td className="px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <DocTypeIcon type={d.type} />
                    <div className="min-w-0">
                      <Link
                        href={`/documents/${d.id}`}
                        className="block max-w-xs truncate font-medium hover:text-blue-300 hover:underline lg:max-w-md"
                        title={d.originalName}
                      >
                        {d.originalName}
                      </Link>
                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        {[d.type, pageSummary(d)].filter(Boolean).join(" · ")}
                        {d.usedOcr && <OcrBadge />}
                      </p>
                      {d.status === "FAILED" && d.error && (
                        <p className="mt-0.5 max-w-xs truncate text-xs text-rose-400 lg:max-w-md" title={d.error}>
                          {d.error}
                        </p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="hidden px-4 py-3 text-muted md:table-cell">{formatBytes(d.sizeBytes)}</td>
                <td className="hidden px-4 py-3 text-muted sm:table-cell">{formatDate(d.createdAt)}</td>
                <td className="px-4 py-3">
                  <DocStatusBadge status={d.status} error={d.error} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    {d.status === "FAILED" && (
                      <button
                        onClick={() => void retry(d)}
                        disabled={retrying === d.id}
                        title="Retry processing"
                        className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-foreground disabled:opacity-50"
                      >
                        <RotateCw className={cn("size-4", retrying === d.id && "animate-spin")} />
                      </button>
                    )}
                    <a
                      href={documentsApi.fileUrl(d.id)}
                      target="_blank"
                      rel="noreferrer"
                      title="Open"
                      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-foreground"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                    <a
                      href={documentsApi.fileUrl(d.id, true)}
                      title="Download"
                      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white/5 hover:text-foreground"
                    >
                      <Download className="size-4" />
                    </a>
                    <button
                      onClick={() => void remove(d)}
                      disabled={deleting === d.id}
                      title="Delete"
                      className="grid size-8 place-items-center rounded-lg text-muted hover:bg-rose-500/10 hover:text-rose-400 disabled:opacity-50"
                    >
                      {deleting === d.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data?.items.length === 0 && (
        <div className="flex flex-col items-center px-4 py-14 text-center">
          <FileUp className="size-10 text-muted" />
          <p className="mt-3 text-sm text-muted">{filtered ? "No documents match your filters." : "No documents yet."}</p>
          {!filtered && (
            <Button className="mt-4" onClick={openPicker}>
              Upload your first document
            </Button>
          )}
        </div>
      )}

      {data && data.total > 0 && (
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted">
          <span>
            {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, data.total)} of {data.total}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <ChevronLeft /> Prev
            </Button>
            <span>
              {page} / {totalPages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
