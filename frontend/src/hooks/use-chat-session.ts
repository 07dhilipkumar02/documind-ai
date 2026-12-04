"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AskStage, Source } from "@/lib/ask";
import { chatsApi, type ChatMessage, type ChatStreamHandlers, type ChatSummary, type Feedback } from "@/lib/chat-api";

export interface PendingAnswer {
  stage: AskStage | null;
  sources: Source[];
  answer: string;
  model: string | null;
}

interface State {
  chat: ChatSummary | null; // null = new chat, not saved until the first message
  messages: ChatMessage[];
  loading: boolean;
  loadError: string | null;
  pending: PendingAnswer | null;
  error: string | null;
  /** The message to resend if sending failed before the server stored it */
  failedContent: string | null;
}

const empty: State = {
  chat: null,
  messages: [],
  loading: false,
  loadError: null,
  pending: null,
  error: null,
  failedContent: null,
};

const errMessage = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong");

function localMessage(role: ChatMessage["role"], content: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: `local-${role}-${Date.now()}`,
    role,
    content,
    sources: [],
    citations: [],
    model: null,
    latencyMs: null,
    grounded: null,
    stopped: false,
    feedback: null,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

export interface ChatSessionOptions {
  onCreated?: (chat: ChatSummary) => void;
  /** Title generated, scope changed, or a message saved: lists should refresh */
  onChanged?: (chat: ChatSummary) => void;
}

/**
 * One conversation: loads it, streams answers (creating the chat on the first message),
 * and keeps local state in step with what the server persisted.
 */
export function useChatSession(opts: ChatSessionOptions = {}) {
  const [state, setState] = useState<State>(empty);
  const [draftScope, setDraftScope] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const chatRef = useRef<ChatSummary | null>(null);
  const loadIdRef = useRef(0);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const setChat = useCallback((chat: ChatSummary | null) => {
    chatRef.current = chat;
    setState((s) => ({ ...s, chat }));
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  /** Re-reads messages from the server (after a stop or an error) unless another stream started. */
  const sync = useCallback(async (chatId: string) => {
    try {
      const { chat } = await chatsApi.get(chatId);
      if (chatRef.current?.id !== chatId || abortRef.current) return;
      const { messages, ...summary } = chat;
      chatRef.current = summary;
      setState((s) => ({ ...s, chat: summary, messages }));
    } catch {
      /* keep what we have */
    }
  }, []);

  const load = useCallback(async (chatId: string) => {
    abortRef.current?.abort();
    abortRef.current = null;
    chatRef.current = null;
    const loadId = ++loadIdRef.current;
    setState({ ...empty, loading: true });
    try {
      const { chat } = await chatsApi.get(chatId);
      // Another chat was opened, or the user started a new one, meanwhile
      if (loadId !== loadIdRef.current || abortRef.current || chatRef.current) return;
      const { messages, ...summary } = chat;
      chatRef.current = summary;
      setState({ ...empty, chat: summary, messages });
    } catch (err) {
      if (loadId === loadIdRef.current) setState({ ...empty, loadError: errMessage(err) });
    }
  }, []);

  const reset = useCallback((scope: string[] = []) => {
    abortRef.current?.abort();
    abortRef.current = null;
    chatRef.current = null;
    loadIdRef.current++;
    setDraftScope(scope);
    setState(empty);
  }, []);

  /** Shared streaming plumbing for send and regenerate. */
  const run = useCallback(
    async (start: (chatId: string, h: ChatStreamHandlers, signal: AbortSignal) => Promise<void>, content: string | null) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const live = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
        if (!ctrl.signal.aborted) fn(...a);
      };
      const patchPending = (p: Partial<PendingAnswer>) =>
        setState((s) => (s.pending ? { ...s, pending: { ...s.pending, ...p } } : s));

      let chat = chatRef.current;
      let saved = false;
      try {
        if (!chat) {
          chat = (await chatsApi.create({ documentIds: draftScope })).chat;
          if (ctrl.signal.aborted) return;
          setChat(chat);
          optsRef.current.onCreated?.(chat);
        }
        const chatId = chat.id;
        await start(
          chatId,
          {
            onUserMessage: live((m) =>
              setState((s) => ({ ...s, messages: s.messages.map((x) => (x.id.startsWith("local-user") ? m : x)) }))
            ),
            onStage: live((stage) => patchPending({ stage })),
            onSources: live((sources) => patchPending({ sources })),
            onModel: live((model) => patchPending({ model })),
            onDelta: live((text) =>
              setState((s) => (s.pending ? { ...s, pending: { ...s.pending, answer: s.pending.answer + text } } : s))
            ),
            onSaved: live((m) => {
              saved = true;
              setState((s) => ({ ...s, messages: [...s.messages, m], pending: null }));
            }),
            onTitle: live((title) => {
              const next = { ...chatRef.current!, title };
              setChat(next);
              optsRef.current.onChanged?.(next);
            }),
          },
          ctrl.signal
        );
        if (ctrl.signal.aborted) return;
        abortRef.current = null;
        if (!saved) {
          setState((s) => ({ ...s, pending: null, error: "The answer was interrupted. Try again." }));
          void sync(chatId);
        }
        optsRef.current.onChanged?.(chatRef.current!);
      } catch (err) {
        if (ctrl.signal.aborted) return;
        abortRef.current = null;
        const storedQuestion = !!chat; // the server stores the question before answering
        setState((s) => ({
          ...s,
          pending: null,
          error: errMessage(err),
          // Not stored (e.g. chat couldn't be created): drop the optimistic bubble, offer to resend
          messages: storedQuestion ? s.messages : s.messages.filter((m) => !m.id.startsWith("local-user")),
          failedContent: storedQuestion ? null : content,
        }));
        if (chat) void sync(chat.id);
      }
    },
    [draftScope, setChat, sync]
  );

  const send = useCallback(
    (content: string) => {
      const text = content.trim();
      if (text.length < 2 || abortRef.current) return;
      setState((s) => ({
        ...s,
        error: null,
        failedContent: null,
        messages: [...s.messages, localMessage("user", text)],
        pending: { stage: null, sources: [], answer: "", model: null },
      }));
      void run((id, h, signal) => chatsApi.send(id, text, h, signal), text);
    },
    [run]
  );

  const regenerate = useCallback(() => {
    if (!chatRef.current || abortRef.current) return;
    setState((s) => {
      const last = s.messages.at(-1);
      return {
        ...s,
        error: null,
        failedContent: null,
        messages: last?.role === "assistant" ? s.messages.slice(0, -1) : s.messages,
        pending: { stage: null, sources: [], answer: "", model: null },
      };
    });
    void run((id, h, signal) => chatsApi.regenerate(id, h, signal), null);
  }, [run]);

  /** Retry after an error: resend if the question never reached the server, otherwise regenerate. */
  const retry = useCallback(() => {
    if (state.failedContent) send(state.failedContent);
    else regenerate();
  }, [state.failedContent, send, regenerate]);

  const stop = useCallback(() => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    abortRef.current = null;
    setState((s) => ({
      ...s,
      pending: null,
      messages: s.pending?.answer.trim()
        ? [...s.messages, localMessage("assistant", s.pending.answer, { sources: s.pending.sources, stopped: true })]
        : s.messages,
    }));
    // The server saves the partial answer as "stopped"; pick up the real ids shortly after
    const id = chatRef.current?.id;
    if (id) setTimeout(() => void sync(id), 1000);
  }, [sync]);

  const setFeedback = useCallback(async (messageId: string, feedback: Feedback | null) => {
    const chatId = chatRef.current?.id;
    if (!chatId || messageId.startsWith("local-")) return;
    const patch = (fb: Feedback | null) =>
      setState((s) => ({ ...s, messages: s.messages.map((m) => (m.id === messageId ? { ...m, feedback: fb } : m)) }));
    const before = state.messages.find((m) => m.id === messageId)?.feedback ?? null;
    patch(feedback);
    try {
      await chatsApi.feedback(chatId, messageId, feedback);
    } catch {
      patch(before);
    }
  }, [state.messages]);

  /** Limit which documents this chat searches ([] = all ready documents). */
  const setScope = useCallback(
    async (documentIds: string[]) => {
      const chat = chatRef.current;
      if (!chat) return setDraftScope(documentIds);
      const { chat: updated } = await chatsApi.update(chat.id, { documentIds });
      if (chatRef.current?.id !== updated.id) return;
      setChat(updated);
      optsRef.current.onChanged?.(updated);
    },
    [setChat]
  );

  const rename = useCallback(
    async (title: string) => {
      const chat = chatRef.current;
      if (!chat || !title.trim()) return;
      const { chat: updated } = await chatsApi.update(chat.id, { title: title.trim() });
      setChat(updated);
      optsRef.current.onChanged?.(updated);
    },
    [setChat]
  );

  const scope = state.chat ? state.chat.documents.map((d) => d.id) : draftScope;

  return {
    ...state,
    scope,
    streaming: !!state.pending,
    /** Id of the chat in this session right now (also when state hasn't re-rendered yet) */
    currentChatId: useCallback(() => chatRef.current?.id, []),
    load,
    reset,
    send,
    regenerate,
    retry,
    stop,
    setFeedback,
    setScope,
    rename,
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
