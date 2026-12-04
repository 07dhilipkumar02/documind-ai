"use client";

import { createContext, useContext, useState } from "react";
import type { Source } from "@/lib/ask";

interface CitationContextValue {
  selected: Source | null;
  select: (source: Source | null) => void;
}

const CitationContext = createContext<CitationContextValue | null>(null);

/** Links the dashboard's Ask card and Document Viewer: clicking a citation shows that page. */
export function CitationProvider({ children }: { children: React.ReactNode }) {
  const [selected, select] = useState<Source | null>(null);
  return <CitationContext.Provider value={{ selected, select }}>{children}</CitationContext.Provider>;
}

export function useCitation() {
  const ctx = useContext(CitationContext);
  if (!ctx) throw new Error("useCitation must be used inside <CitationProvider>");
  return ctx;
}
