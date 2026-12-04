export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fieldErrors: Record<string, string> = {},
    /** Server-side reference for unexpected errors (shown so users can report it) */
    public requestId?: string
  ) {
    super(message);
  }
}

/** Fired when the session expires mid-use; the AuthProvider sends the user to the login page. */
export const UNAUTHORIZED_EVENT = "documind:unauthorized";

/** Builds an ApiError from a failed response's JSON body, and signals expired sessions. */
export function toApiError(path: string, status: number, data: { error?: string; fieldErrors?: Record<string, string>; requestId?: string }) {
  if (status === 401 && !path.startsWith("/auth/") && typeof window !== "undefined") {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  let message = data.error ?? (status >= 500 ? "The server had a problem. Please try again." : `Request failed (${status})`);
  if (data.requestId) message += ` (reference ${data.requestId.slice(0, 8)})`;
  return new ApiError(status, message, data.fieldErrors ?? {}, data.requestId);
}

/** JSON fetch against the Express API. Sends the httpOnly auth cookie automatically. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: {
        ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Is the backend running?");
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw toApiError(path, res.status, data);
  return data as T;
}

export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export const authApi = {
  me: () => api<{ user: User }>("/auth/me"),
  login: (body: { email: string; password: string }) =>
    api<{ user: User }>("/auth/login", { method: "POST", body: JSON.stringify(body) }),
  register: (body: { name: string; email: string; password: string }) =>
    api<{ user: User }>("/auth/register", { method: "POST", body: JSON.stringify(body) }),
  logout: () => api<void>("/auth/logout", { method: "POST" }),
  updateProfile: (body: { name: string }) =>
    api<{ user: User }>("/auth/me", { method: "PATCH", body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api<void>("/auth/change-password", { method: "POST", body: JSON.stringify(body) }),
};

// ---------- Documents ----------

export type DocumentType = "PDF" | "DOCX" | "TXT" | "PPTX";
export type DocumentStatus = "UPLOADED" | "PROCESSING" | "READY" | "FAILED";
export type PageUnit = "PAGE" | "SLIDE" | "SECTION";

export type SummaryStatus = "NONE" | "PENDING" | "READY" | "FAILED";
export type SummaryLength = "brief" | "standard" | "detailed";
export type ExportFormat = "md" | "docx";

export interface SummaryPoint {
  text: string;
  pages: number[];
}

export interface DocumentSummary {
  title: string;
  documentType: string;
  overview: string;
  keyPoints: SummaryPoint[];
  keyFacts: { label: string; value: string; page: number | null }[];
  actionItems: SummaryPoint[];
  topics: string[];
  length: SummaryLength;
  pageUnit: PageUnit;
  model: string | null;
  latencyMs: number;
  generatedAt: string;
  truncated: boolean;
  sections: number;
}

export interface DocumentItem {
  id: string;
  originalName: string;
  type: DocumentType;
  mimeType: string;
  sizeBytes: number;
  pageCount: number | null;
  status: DocumentStatus;
  error: string | null;
  usedOcr: boolean;
  pageUnit: PageUnit;
  title: string | null;
  author: string | null;
  warnings: string[];
  charCount: number | null;
  processedAt: string | null;
  summaryStatus: SummaryStatus;
  /** Only on the single-document endpoint */
  summary?: DocumentSummary | null;
  summaryError?: string | null;
  _count?: { chunks: number };
  createdAt: string;
  updatedAt: string;
}

export interface DocumentList {
  items: DocumentItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DocumentStats {
  documents: number;
  documentsThisWeek: number;
  storageBytes: number;
  byStatus: Partial<Record<DocumentStatus, number>>;
  questions: number;
  questionsThisWeek: number;
  activity: { uploads: string[]; questions: string[] };
  /** Completed answers in the last 30 days */
  answers: {
    count: number;
    avgResponseMs: number | null;
    groundedRate: number | null;
    helpfulRate: number | null;
    ratings: number;
  };
}

export interface DocumentPages {
  pageUnit: PageUnit;
  pageCount: number | null;
  status: DocumentStatus;
  items: { pageNumber: number; text: string; usedOcr: boolean }[];
}

export interface ListParams {
  q?: string;
  type?: DocumentType;
  status?: DocumentStatus;
  page?: number;
  pageSize?: number;
}

export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".txt", ".pptx"];
export const MAX_UPLOAD_MB = 25;

export const documentsApi = {
  list: (params: ListParams = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== "")
        .map(([k, v]) => [k, String(v)])
    ).toString();
    return api<DocumentList>(`/documents${qs ? `?${qs}` : ""}`);
  },
  stats: () => api<DocumentStats>("/documents/stats"),
  get: (id: string) => api<{ document: DocumentItem }>(`/documents/${id}`),
  remove: (id: string) => api<void>(`/documents/${id}`, { method: "DELETE" }),
  reprocess: (id: string) => api<{ document: DocumentItem }>(`/documents/${id}/reprocess`, { method: "POST" }),
  pages: (id: string, from = 1, limit = 20) =>
    api<DocumentPages>(`/documents/${id}/pages?from=${from}&limit=${limit}`),
  summarize: (id: string, length: SummaryLength) =>
    api<{ document: DocumentItem }>(`/documents/${id}/summary`, { method: "POST", body: JSON.stringify({ length }) }),
  summaryExportUrl: (id: string, format: ExportFormat) => `${API_URL}/documents/${id}/summary/export?format=${format}`,
  fileUrl: (id: string, download = false) => `${API_URL}/documents/${id}/file${download ? "?download=1" : ""}`,

  /** Upload with progress reporting (fetch can't report upload progress, XHR can). */
  upload(file: File, onProgress: (pct: number) => void, signal?: AbortSignal) {
    return new Promise<DocumentItem>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_URL}/documents`);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () => {
        let data: { document?: DocumentItem; error?: string; requestId?: string } = {};
        try {
          data = JSON.parse(xhr.responseText);
        } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && data.document) resolve(data.document);
        else reject(toApiError("/documents", xhr.status, { ...data, error: data.error ?? `Upload failed (${xhr.status})` }));
      };
      xhr.onerror = () => reject(new ApiError(0, "Cannot reach the server. Is the backend running?"));
      xhr.onabort = () => reject(new ApiError(0, "Upload cancelled"));
      signal?.addEventListener("abort", () => xhr.abort());

      const body = new FormData();
      body.append("file", file);
      xhr.send(body);
    });
  },
};

// ---------- Search ----------

export interface SearchHit {
  chunkId: string;
  documentId: string;
  documentName: string;
  documentType: DocumentType;
  pageUnit: PageUnit;
  pageNumber: number | null;
  content: string;
  similarity: number | null;
  score: number;
  matchedBy: ("semantic" | "keyword")[];
}

export interface SearchResponse {
  query: string;
  tookMs: number;
  mode: "hybrid" | "keyword";
  notice?: string;
  results: SearchHit[];
}

export const searchApi = {
  search: (q: string, opts: { documentIds?: string[]; limit?: number; signal?: AbortSignal } = {}) => {
    const qs = new URLSearchParams({ q, limit: String(opts.limit ?? 15) });
    if (opts.documentIds?.length) qs.set("documentIds", opts.documentIds.join(","));
    return api<SearchResponse>(`/search?${qs}`, { signal: opts.signal });
  },
};
