import { api, API_URL, type DocumentType, type ExportFormat, type PageUnit } from "./api";

export type DocKey = "A" | "B" | "C" | "D";
export const MAX_COMPARE = 4;

export interface ComparedDocument {
  key: DocKey;
  id: string;
  name: string;
  type: DocumentType;
  pageUnit: PageUnit;
  pageCount: number | null;
  truncated: boolean;
}

export interface DocRef {
  doc: DocKey;
  pages: number[];
}

export interface ComparisonResult {
  title: string;
  overview: string;
  similarities: { text: string; refs: DocRef[] }[];
  differences: { aspect: string; values: { doc: DocKey; text: string; pages: number[] }[] }[];
  unique: { doc: DocKey; points: { text: string; pages: number[] }[] }[];
  conflicts: { text: string; refs: DocRef[] }[];
  conclusion: string;
  documents: ComparedDocument[];
}

export interface Comparison {
  id: string;
  title: string;
  focus: string | null;
  documentIds: string[];
  model: string | null;
  latencyMs: number | null;
  createdAt: string;
  result: ComparisonResult;
}

export interface ComparisonSummary extends Omit<Comparison, "result"> {
  documents: { key: DocKey; id: string; name: string; type: DocumentType }[];
}

export const comparisonsApi = {
  list: (page = 1, pageSize = 20) =>
    api<{ items: ComparisonSummary[]; total: number; page: number; pageSize: number }>(
      `/comparisons?page=${page}&pageSize=${pageSize}`
    ),
  create: (documentIds: string[], focus?: string) =>
    api<{ comparison: Comparison }>("/comparisons", {
      method: "POST",
      body: JSON.stringify({ documentIds, focus: focus?.trim() || undefined }),
    }),
  get: (id: string) => api<{ comparison: Comparison }>(`/comparisons/${id}`),
  remove: (id: string) => api<void>(`/comparisons/${id}`, { method: "DELETE" }),
  exportUrl: (id: string, format: ExportFormat) => `${API_URL}/comparisons/${id}/export?format=${format}`,
};
