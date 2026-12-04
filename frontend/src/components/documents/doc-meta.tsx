import { FileText, FileType2, Loader2, Presentation, ScanText, ScrollText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DocumentItem, DocumentStatus, DocumentType, PageUnit } from "@/lib/api";
import { cn } from "@/lib/utils";

const typeStyle: Record<DocumentType, { className: string; icon: typeof FileText }> = {
  PDF: { className: "bg-rose-500/20 text-rose-300", icon: FileText },
  DOCX: { className: "bg-blue-500/20 text-blue-300", icon: FileType2 },
  PPTX: { className: "bg-orange-500/20 text-orange-300", icon: Presentation },
  TXT: { className: "bg-slate-500/20 text-slate-300", icon: ScrollText },
};

export function DocTypeIcon({ type, className }: { type: DocumentType; className?: string }) {
  const { className: tone, icon: Icon } = typeStyle[type];
  return (
    <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", tone, className)} title={type}>
      <Icon className="size-4" />
    </div>
  );
}

const statusStyle: Record<DocumentStatus, { label: string; variant: "info" | "warning" | "success" | "danger" }> = {
  UPLOADED: { label: "Queued", variant: "info" },
  PROCESSING: { label: "Processing", variant: "warning" },
  READY: { label: "Ready", variant: "success" },
  FAILED: { label: "Failed", variant: "danger" },
};

export const isPending = (status: DocumentStatus) => status === "UPLOADED" || status === "PROCESSING";

export function DocStatusBadge({ status, error }: { status: DocumentStatus; error?: string | null }) {
  const s = statusStyle[status];
  return (
    <Badge variant={s.variant} title={error ?? undefined}>
      {isPending(status) && <Loader2 className="size-3 animate-spin" />}
      {s.label}
    </Badge>
  );
}

export function OcrBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-1.5 py-px text-[10px] font-medium text-violet-300"
      title="Text was read from scanned images with OCR"
    >
      <ScanText className="size-3" /> OCR
    </span>
  );
}

const unitWord: Record<PageUnit, [string, string]> = {
  PAGE: ["page", "pages"],
  SLIDE: ["slide", "slides"],
  SECTION: ["section", "sections"],
};

export function unitLabel(unit: PageUnit, n = 1) {
  return unitWord[unit][n === 1 ? 0 : 1];
}

/** "3 pages" / "12 slides" / "4 sections", or null before processing. */
export function pageSummary(doc: Pick<DocumentItem, "pageCount" | "pageUnit">) {
  return doc.pageCount == null ? null : `${doc.pageCount} ${unitLabel(doc.pageUnit, doc.pageCount)}`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
