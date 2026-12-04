"use client";

// Client-only: load with next/dynamic({ ssr: false }). The worker must be configured in the same
// module that renders <Document>.
import { useCallback, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { Loader2 } from "lucide-react";
import { locateRange } from "@/lib/locate";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface PdfPageProps {
  url: string;
  pageNumber: number;
  width: number;
  /** Passage to highlight on the page */
  snippet?: string;
  onPageCount?: (n: number) => void;
  onError?: (message: string) => void;
}

/** Renders one page of a PDF with its text layer, highlighting the cited passage. */
export default function PdfPage({ url, pageNumber, width, snippet, onPageCount, onError }: PdfPageProps) {
  // Character range of each text item, and which items fall inside the cited passage
  const [highlighted, setHighlighted] = useState<Set<number>>(new Set());
  const rootRef = useRef<HTMLDivElement>(null);

  // Stable object identity, or react-pdf reloads the document every render
  const file = useMemo(() => ({ url }), [url]);
  const options = useMemo(() => ({ withCredentials: true }), []);

  const onText = useCallback(
    (content: { items: unknown[] }) => {
      if (!snippet) return setHighlighted(new Set());
      let text = "";
      const ranges: [number, number][] = [];
      for (const item of content.items as { str?: string; hasEOL?: boolean }[]) {
        const str = item.str ?? "";
        ranges.push([text.length, text.length + str.length]);
        text += str + (item.hasEOL ? "\n" : " ");
      }
      const r = locateRange(text, snippet);
      const hit = new Set<number>();
      if (r) ranges.forEach(([s, e], i) => e > r.start && s < r.end && e > s && hit.add(i));
      setHighlighted(hit);
    },
    [snippet],
  );

  const renderText = useCallback(
    ({ str, itemIndex }: { str: string; itemIndex: number }) =>
      highlighted.has(itemIndex) ? `<mark class="pdf-hl">${escapeHtml(str)}</mark>` : escapeHtml(str),
    [highlighted],
  );

  const spinner = (
    <div className="grid h-64 place-items-center">
      <Loader2 className="size-6 animate-spin text-blue-500" />
    </div>
  );

  return (
    <div ref={rootRef}>
      <Document
        file={file}
        options={options}
        suspense={false}
        loading={spinner}
        error={<p className="p-5 text-sm text-rose-600">Could not load the PDF.</p>}
        onLoadSuccess={(pdf) => onPageCount?.(pdf.numPages)}
        onLoadError={(err) => onError?.(err.message)}
      >
        <Page
          key={`${pageNumber}:${snippet ?? ""}`}
          pageNumber={pageNumber}
          width={width}
          suspense={false}
          loading={spinner}
          renderAnnotationLayer={false}
          onGetTextSuccess={onText}
          customTextRenderer={renderText}
          onRenderTextLayerSuccess={() =>
            rootRef.current?.querySelector(".pdf-hl")?.scrollIntoView({ block: "center", behavior: "smooth" })
          }
        />
      </Document>
    </div>
  );
}
