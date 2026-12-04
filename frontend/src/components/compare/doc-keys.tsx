import type { DocKey } from "@/lib/compare-api";
import { cn } from "@/lib/utils";

export const KEYS: DocKey[] = ["A", "B", "C", "D"];

export const KEY_STYLE: Record<DocKey, string> = {
  A: "bg-blue-500/25 text-blue-200 ring-blue-400/40",
  B: "bg-violet-500/25 text-violet-200 ring-violet-400/40",
  C: "bg-emerald-500/25 text-emerald-200 ring-emerald-400/40",
  D: "bg-amber-500/25 text-amber-200 ring-amber-400/40",
};

/** The A/B/C/D badge that identifies a document throughout a comparison. */
export function KeyBadge({ k, className }: { k: DocKey; className?: string }) {
  return (
    <span
      className={cn(
        "inline-grid size-5 shrink-0 place-items-center rounded-md text-[11px] font-bold ring-1",
        KEY_STYLE[k],
        className
      )}
    >
      {k}
    </span>
  );
}
