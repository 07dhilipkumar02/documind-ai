"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Download, FileSearch, FileText, Image as ImageIcon, Loader2, Maximize2, Minus, Plus, X } from "lucide-react";
import { unitLabel } from "@/components/documents/doc-meta";
import { documentsApi } from "@/lib/api";
import type { Source } from "@/lib/ask";
import { locate } from "@/lib/locate";
import { cn } from "@/lib/utils";

const PdfPage = dynamic(() => import("./pdf-page"), {
  ssr: false,
  loading: () => <Loader2 className="mx-auto mt-16 size-6 animate-spin text-blue-500" />,
});

const isPdf = (name: string) => /\.pdf$/i.test(name);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Extracted text of the cited page with the passage highlighted (DOCX/PPTX/TXT, or PDF text mode). */
function PageText({ source, zoom }: { source: Source; zoom: number }) {
  const key = `${source.documentId}:${source.pageNumber ?? 1}`;
  const [page, setPage] = useState<{ key: string; text: string; total: number | null } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const markRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    documentsApi
      .pages(source.documentId, source.pageNumber ?? 1, 1)
      .then((res) => !cancelled && setPage({ key, text: res.items[0]?.text ?? "", total: res.pageCount }))
      .catch((err) => !cancelled && setError({ key, message: err instanceof Error ? err.message : "Could not load page" }));
    return () => {
      cancelled = true;
    };
  }, [key, source.documentId, source.pageNumber]);

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [page, source.chunkId]);

  const unit = unitLabel(source.pageUnit);
  const ready = page?.key === key;
  const parts = ready ? locate(page.text, source.snippet) : null;

  return (
    <div className="p-5 text-slate-800" style={{ fontSize: `${(zoom / 100) * 0.875}rem` }}>
      {!ready && error?.key !== key && <Loader2 className="mx-auto mt-8 size-6 animate-spin text-blue-500" />}
      {error?.key === key && <p className="text-rose-600">{error.message}</p>}
      {ready && (
        <p className="whitespace-pre-wrap leading-relaxed">
          {parts ? (
            <>
              <span className="text-slate-500">{parts.before}</span>
              <mark ref={markRef} className="rounded bg-blue-200 px-0.5 text-slate-900">
                {parts.match}
              </mark>
              <span className="text-slate-500">{parts.after}</span>
            </>
          ) : (
            page.text || <span className="italic text-slate-500">No text on this {unit}.</span>
          )}
        </p>
      )}
      {source.pageNumber != null && (
        <p className="mt-6 text-right text-[0.85em] text-slate-500">
          <span className="capitalize">{unit}</span> {source.pageNumber}
          {ready && page.total ? ` of ${page.total}` : ""}
        </p>
      )}
    </div>
  );
}

interface SourceViewerProps {
  source: Source | null;
  onClose?: () => void;
  emptyText?: string;
  className?: string;
}

/**
 * Shows a cited source: PDFs render the real page (with the passage highlighted in the text layer),
 * other formats show the extracted page/slide/section text with the passage highlighted.
 */
export function SourceViewer({ source, onClose, emptyText, className }: SourceViewerProps) {
  const [zoom, setZoom] = useState(100);
  const [mode, setMode] = useState<"page" | "text">("page");
  const [pdfFailed, setPdfFailed] = useState<string | null>(null);
  const [frameRef, frameWidth] = useWidth<HTMLDivElement>();

  const pdf = !!source && isPdf(source.documentName) && pdfFailed !== source.documentId;
  const showPdf = pdf && mode === "page";

  return (
    <div className={cn("flex min-h-0 flex-col gap-3", className)}>
      <div className="flex items-center gap-3 text-sm text-muted">
        <button onClick={() => setZoom((z) => Math.max(60, z - 10))} aria-label="Zoom out" disabled={!source}>
          <Minus className="size-4 hover:text-foreground" />
        </button>
        <span className="w-12 text-center text-foreground">{zoom}%</span>
        <button onClick={() => setZoom((z) => Math.min(200, z + 10))} aria-label="Zoom in" disabled={!source}>
          <Plus className="size-4 hover:text-foreground" />
        </button>

        {pdf && (
          <div className="ml-2 flex rounded-lg bg-white/5 p-0.5 text-xs">
            {(["page", "text"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={cn(
                  "flex items-center gap-1 rounded-md px-2 py-1",
                  mode === m ? "bg-white/15 text-foreground" : "hover:text-foreground"
                )}
              >
                {m === "page" ? <ImageIcon className="size-3.5" /> : <FileText className="size-3.5" />}
                {m === "page" ? "Page" : "Text"}
              </button>
            ))}
          </div>
        )}

        {source && (
          <div className="ml-auto flex items-center gap-3">
            <Link
              href={`/documents/${source.documentId}${source.pageNumber ? `#page-${source.pageNumber}` : ""}`}
              title="Open full document"
            >
              <Maximize2 className="size-4 hover:text-foreground" />
            </Link>
            <a href={documentsApi.fileUrl(source.documentId, true)} title="Download original">
              <Download className="size-4 hover:text-foreground" />
            </a>
            {onClose && (
              <button onClick={onClose} aria-label="Close viewer" title="Close">
                <X className="size-4 hover:text-foreground" />
              </button>
            )}
          </div>
        )}
      </div>

      {source && (
        <p className="truncate text-sm font-medium" title={source.documentName}>
          {source.documentName}
          {source.pageNumber != null && (
            <span className="font-normal capitalize text-muted">
              {" "}
              · {unitLabel(source.pageUnit)} {source.pageNumber}
            </span>
          )}
        </p>
      )}

      <div ref={frameRef} className="min-h-64 flex-1 overflow-auto rounded-xl bg-white">
        {!source && (
          <div className="grid h-full min-h-64 place-items-center p-6 text-center text-slate-500">
            <div>
              <FileSearch className="mx-auto size-10 text-slate-400" />
              <p className="mt-2 text-sm">{emptyText ?? "Click a citation to see the source passage here."}</p>
            </div>
          </div>
        )}

        {source && showPdf && frameWidth > 0 && (
          <PdfPage
            url={documentsApi.fileUrl(source.documentId)}
            pageNumber={source.pageNumber ?? 1}
            width={Math.round(frameWidth * (zoom / 100))}
            snippet={source.snippet}
            onError={() => setPdfFailed(source.documentId)}
          />
        )}

        {source && !showPdf && <PageText source={source} zoom={zoom} />}
      </div>
    </div>
  );
}
