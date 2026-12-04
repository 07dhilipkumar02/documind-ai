import { api, API_URL, type DocumentStatus, type DocumentType, type ExportFormat } from "./api";
import { dispatchRagEvent, type AskHandlers, type Source } from "./ask";
import { postEventStream } from "./sse";

export type Feedback = "UP" | "DOWN";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  citations: Source[];
  model: string | null;
  latencyMs: number | null;
  grounded: boolean | null;
  stopped: boolean;
  feedback: Feedback | null;
  createdAt: string;
}

export interface ChatDocumentRef {
  id: string;
  originalName: string;
  type: DocumentType;
  status: DocumentStatus;
}

export interface ChatSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  documents: ChatDocumentRef[];
  lastMessage?: string | null;
}

export interface ChatDetail extends ChatSummary {
  messages: ChatMessage[];
}

export interface ChatList {
  items: ChatSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ChatStreamHandlers extends AskHandlers {
  onUserMessage?: (m: ChatMessage) => void;
  onSaved?: (m: ChatMessage) => void;
  onTitle?: (title: string) => void;
}

function chatEvents(h: ChatStreamHandlers) {
  return (event: string, data: unknown) => {
    const d = data as { message: ChatMessage; title: string };
    if (event === "user_message") h.onUserMessage?.(d.message);
    else if (event === "saved") h.onSaved?.(d.message);
    else if (event === "title") h.onTitle?.(d.title);
    else dispatchRagEvent(event, data, h);
  };
}

export const chatsApi = {
  list: (params: { q?: string; page?: number; pageSize?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.page) qs.set("page", String(params.page));
    if (params.pageSize) qs.set("pageSize", String(params.pageSize));
    return api<ChatList>(`/chats${qs.size ? `?${qs}` : ""}`);
  },
  create: (body: { title?: string; documentIds?: string[] } = {}) =>
    api<{ chat: ChatSummary }>("/chats", { method: "POST", body: JSON.stringify(body) }),
  get: (id: string) => api<{ chat: ChatDetail }>(`/chats/${id}`),
  update: (id: string, body: { title?: string; documentIds?: string[] }) =>
    api<{ chat: ChatSummary }>(`/chats/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => api<void>(`/chats/${id}`, { method: "DELETE" }),
  exportUrl: (id: string, format: ExportFormat) => `${API_URL}/chats/${id}/export?format=${format}`,
  feedback: (chatId: string, messageId: string, feedback: Feedback | null) =>
    api<{ message: ChatMessage }>(`/chats/${chatId}/messages/${messageId}/feedback`, {
      method: "PATCH",
      body: JSON.stringify({ feedback }),
    }),
  send: (chatId: string, content: string, h: ChatStreamHandlers, signal?: AbortSignal) =>
    postEventStream(`/chats/${chatId}/messages`, { content }, chatEvents(h), signal),
  regenerate: (chatId: string, h: ChatStreamHandlers, signal?: AbortSignal) =>
    postEventStream(`/chats/${chatId}/regenerate`, undefined, chatEvents(h), signal),
};
