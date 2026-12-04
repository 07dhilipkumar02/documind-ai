"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileText, FileType2, Printer } from "lucide-react";
import type { ExportFormat } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ExportMenuProps {
  /** Download URL for each server-side format */
  urlFor: (format: ExportFormat) => string;
  /** Print the page (the browser's print dialog can save as PDF) */
  printable?: boolean;
  disabled?: boolean;
  size?: "sm" | "default";
  className?: string;
}

/** Export dropdown: Markdown, Word, and Print / Save as PDF. */
export function ExportMenu({ urlFor, printable = true, disabled, size = "sm", className }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10";

  return (
    <div ref={ref} className={cn("relative print:hidden", className)}>
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border border-border font-medium hover:bg-white/5 disabled:pointer-events-none disabled:opacity-50",
          size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm"
        )}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Download className="size-3.5" /> Export <ChevronDown className="size-3.5" />
      </button>
      {open && (
        <div role="menu" className="glass absolute right-0 z-30 mt-2 w-52 rounded-xl p-1.5 shadow-2xl">
          <a role="menuitem" href={urlFor("docx")} className={item} onClick={() => setOpen(false)}>
            <FileType2 className="size-4 text-blue-300" /> Word (.docx)
          </a>
          <a role="menuitem" href={urlFor("md")} className={item} onClick={() => setOpen(false)}>
            <FileText className="size-4 text-slate-300" /> Markdown (.md)
          </a>
          {printable && (
            <button
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                setTimeout(() => window.print(), 50);
              }}
            >
              <Printer className="size-4 text-rose-300" /> Print / Save as PDF
            </button>
          )}
        </div>
      )}
    </div>
  );
}
