"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Files, Loader2 } from "lucide-react";
import { DocTypeIcon } from "@/components/documents/doc-meta";
import { useAsync } from "@/hooks/use-async";
import { documentsApi } from "@/lib/api";
import { cn } from "@/lib/utils";

interface ScopePickerProps {
  value: string[];
  onChange: (ids: string[]) => void | Promise<void>;
  disabled?: boolean;
}

/** Chooses which documents a chat searches. Nothing selected = all ready documents. */
export function ScopePicker({ value, onChange, disabled }: ScopePickerProps) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const { data, loading } = useAsync(() => documentsApi.list({ status: "READY", pageSize: 100 }), []);
  const docs = data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function apply(ids: string[]) {
    setSaving(true);
    setError(null);
    try {
      await onChange(ids);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    } finally {
      setSaving(false);
    }
  }

  const toggle = (id: string) => apply(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  const selectedName = value.length === 1 ? docs.find((d) => d.id === value[0])?.originalName : null;
  const label = !value.length ? "All documents" : selectedName ?? `${value.length} documents`;
  const shown = docs.filter((d) => d.originalName.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        className="flex max-w-56 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-white/5 hover:text-foreground disabled:opacity-50"
        title="Choose which documents this chat searches"
      >
        {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Files className="size-3.5" />}
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 shrink-0" />
      </button>

      {open && (
        <div className="glass absolute right-0 z-30 mt-2 w-80 rounded-xl p-2 shadow-2xl">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter documents…"
            className="mb-2 w-full rounded-lg bg-white/5 px-3 py-1.5 text-sm outline-none placeholder:text-muted"
            autoFocus
          />
          <button
            onClick={() => apply([])}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5"
          >
            <span className={cn("grid size-4 place-items-center rounded border border-border", !value.length && "bg-primary")}>
              {!value.length && <Check className="size-3" />}
            </span>
            All documents
          </button>
          <div className="my-1 border-t border-border" />
          <div className="max-h-64 overflow-y-auto">
            {loading && <Loader2 className="mx-auto my-3 size-4 animate-spin text-muted" />}
            {!loading && !docs.length && (
              <p className="px-2 py-3 text-xs text-muted">
                No processed documents yet.{" "}
                <Link href="/documents" className="text-blue-400 hover:underline">
                  Upload one
                </Link>
              </p>
            )}
            {shown.map((d) => {
              const on = value.includes(d.id);
              return (
                <button
                  key={d.id}
                  onClick={() => toggle(d.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5"
                >
                  <span className={cn("grid size-4 shrink-0 place-items-center rounded border border-border", on && "bg-primary")}>
                    {on && <Check className="size-3" />}
                  </span>
                  <DocTypeIcon type={d.type} className="size-6 rounded-md" />
                  <span className="truncate" title={d.originalName}>
                    {d.originalName}
                  </span>
                </button>
              );
            })}
          </div>
          {error && <p className="px-2 pt-2 text-xs text-rose-400">{error}</p>}
        </div>
      )}
    </div>
  );
}
