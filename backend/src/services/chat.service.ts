import type { Feedback, Message, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { generateText } from "../lib/llm.js";
import { HttpError } from "../middleware/error-handler.js";
import { answerQuestion, type ChatTurn, type RagEvent, type Source } from "./rag.service.js";

const DEFAULT_TITLE = "New chat";
const HISTORY_TURNS = 10; // previous messages sent to the model for context

const chatSummary = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { messages: true } },
  documents: { select: { document: { select: { id: true, originalName: true, type: true, status: true } } } },
} satisfies Prisma.ChatSelect;

type ChatRow = Prisma.ChatGetPayload<{ select: typeof chatSummary }>;

function toPublicChat(c: ChatRow) {
  return {
    id: c.id,
    title: c.title,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    messageCount: c._count.messages,
    documents: c.documents.map((d) => d.document),
  };
}

interface StoredCitations {
  sources: Source[];
  cited: number[];
}

/** Messages are returned with `sources` (what the model saw) and `citations` (what it cited). */
export function toPublicMessage(m: Message) {
  const stored = (m.citations as unknown as StoredCitations | null) ?? { sources: [], cited: [] };
  return {
    id: m.id,
    role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
    content: m.content,
    sources: stored.sources,
    citations: stored.cited.map((n) => stored.sources[n - 1]).filter(Boolean),
    model: m.model,
    latencyMs: m.latencyMs,
    grounded: m.grounded,
    stopped: m.stopped,
    feedback: m.feedback,
    createdAt: m.createdAt,
  };
}

async function assertDocumentsOwned(userId: string, documentIds: string[]) {
  if (!documentIds.length) return;
  const count = await prisma.document.count({ where: { userId, id: { in: documentIds } } });
  if (count !== new Set(documentIds).size) throw new HttpError(400, "One or more selected documents don't exist.");
}

async function findOwned(userId: string, chatId: string) {
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, userId },
    include: { documents: { select: { documentId: true } } },
  });
  if (!chat) throw new HttpError(404, "Chat not found");
  return chat;
}

export async function list(userId: string, opts: { q?: string; page: number; pageSize: number }) {
  const where: Prisma.ChatWhereInput = {
    userId,
    ...(opts.q && {
      OR: [
        { title: { contains: opts.q, mode: "insensitive" } },
        { messages: { some: { content: { contains: opts.q, mode: "insensitive" } } } },
      ],
    }),
  };
  const [rows, total] = await prisma.$transaction([
    prisma.chat.findMany({
      where,
      select: {
        ...chatSummary,
        // Preview of the latest message for history lists
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { content: true, role: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.chat.count({ where }),
  ]);
  return {
    items: rows.map((r) => ({ ...toPublicChat(r), lastMessage: r.messages[0]?.content.slice(0, 160) ?? null })),
    total,
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function create(userId: string, input: { title?: string; documentIds?: string[] }) {
  const documentIds = [...new Set(input.documentIds ?? [])];
  await assertDocumentsOwned(userId, documentIds);
  const chat = await prisma.chat.create({
    data: {
      userId,
      title: input.title?.trim() || DEFAULT_TITLE,
      documents: { create: documentIds.map((documentId) => ({ documentId })) },
    },
    select: chatSummary,
  });
  return toPublicChat(chat);
}

export async function get(userId: string, chatId: string) {
  await findOwned(userId, chatId);
  const [chat, messages] = await Promise.all([
    prisma.chat.findUniqueOrThrow({ where: { id: chatId }, select: chatSummary }),
    prisma.message.findMany({ where: { chatId }, orderBy: { createdAt: "asc" }, take: 500 }),
  ]);
  return { ...toPublicChat(chat), messages: messages.map(toPublicMessage) };
}

export async function update(userId: string, chatId: string, input: { title?: string; documentIds?: string[] }) {
  await findOwned(userId, chatId);
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  if (input.documentIds) {
    const ids = [...new Set(input.documentIds)];
    await assertDocumentsOwned(userId, ids);
    ops.push(
      prisma.chatDocument.deleteMany({ where: { chatId } }),
      prisma.chatDocument.createMany({ data: ids.map((documentId) => ({ chatId, documentId })) })
    );
  }
  ops.push(prisma.chat.update({ where: { id: chatId }, data: { ...(input.title && { title: input.title.trim() }) } }));
  await prisma.$transaction(ops);
  return toPublicChat(await prisma.chat.findUniqueOrThrow({ where: { id: chatId }, select: chatSummary }));
}

export async function remove(userId: string, chatId: string) {
  await findOwned(userId, chatId);
  await prisma.chat.delete({ where: { id: chatId } }); // cascades messages + document links
}

export async function setFeedback(userId: string, chatId: string, messageId: string, feedback: Feedback | null) {
  await findOwned(userId, chatId);
  const msg = await prisma.message.findFirst({ where: { id: messageId, chatId, role: "ASSISTANT" } });
  if (!msg) throw new HttpError(404, "Message not found");
  return toPublicMessage(await prisma.message.update({ where: { id: msg.id }, data: { feedback } }));
}

async function generateTitle(question: string): Promise<string> {
  const fallback = question.length > 60 ? `${question.slice(0, 57).trimEnd()}…` : question;
  try {
    const title = await generateText({
      systemInstruction:
        "Write a short title (3 to 6 words) for a conversation that starts with the user's question. No quotes, no trailing punctuation. Output only the title.",
      contents: question.slice(0, 1000),
      temperature: 0.3,
      maxOutputTokens: 30,
    });
    const clean = title.replace(/^["'#*\s]+|["'.\s]+$/g, "").slice(0, 80);
    return clean || fallback;
  } catch {
    return fallback;
  }
}

export type ChatStreamEvent =
  | RagEvent
  | { type: "user_message"; message: ReturnType<typeof toPublicMessage> }
  | { type: "saved"; message: ReturnType<typeof toPublicMessage> }
  | { type: "title"; title: string };

/**
 * Answers in a chat and persists both sides. `content: null` regenerates the answer to the last
 * user message (replacing the previous answer).
 */
export async function* reply(
  userId: string,
  chatId: string,
  content: string | null,
  signal: AbortSignal
): AsyncGenerator<ChatStreamEvent> {
  const chat = await findOwned(userId, chatId);
  const previous = await prisma.message.findMany({
    where: { chatId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_TURNS + 2,
  });
  previous.reverse();

  let question: string;
  if (content === null) {
    // Regenerate: drop a trailing assistant answer, re-answer the last user message
    const lastUserIdx = previous.map((m) => m.role).lastIndexOf("USER");
    if (lastUserIdx < 0) throw new HttpError(400, "There is no question to regenerate an answer for.");
    const stale = previous.slice(lastUserIdx + 1).filter((m) => m.role === "ASSISTANT");
    if (stale.length) await prisma.message.deleteMany({ where: { id: { in: stale.map((m) => m.id) } } });
    question = previous[lastUserIdx].content;
    previous.splice(lastUserIdx); // history = everything before that question
  } else {
    question = content;
    const userMessage = await prisma.message.create({ data: { chatId, role: "USER", content } });
    yield { type: "user_message", message: toPublicMessage(userMessage) };
  }

  const history: ChatTurn[] = previous
    .slice(-HISTORY_TURNS)
    .filter((m) => m.content.trim())
    .map((m) => ({ role: m.role === "USER" ? "user" : "assistant", content: m.content }));
  const documentIds = chat.documents.map((d) => d.documentId);

  let sources: Source[] = [];
  let done: Extract<RagEvent, { type: "done" }> | null = null;
  let partial = "";

  try {
    for await (const ev of answerQuestion(userId, { question, history, documentIds: documentIds.length ? documentIds : undefined }, signal)) {
      if (ev.type === "sources") sources = ev.sources;
      if (ev.type === "delta") partial += ev.text;
      if (ev.type === "done") done = ev;
      else yield ev;
    }
  } finally {
    // Persist even when the client stopped mid-answer, so the history matches what they saw
    const answer = done?.answer ?? partial;
    if (answer.trim()) {
      const stopped = signal.aborted || !done; // stopped by the user, or cut off by an error
      const saved = await prisma.message.create({
        data: {
          chatId,
          role: "ASSISTANT",
          content: answer,
          citations: {
            sources,
            cited: (done?.citations ?? []).map((c) => c.index),
          } as unknown as Prisma.InputJsonValue,
          model: done?.model ?? null,
          latencyMs: done?.latencyMs ?? null,
          grounded: done?.grounded ?? null,
          inputTokens: done?.usage?.inputTokens ?? null,
          outputTokens: done?.usage?.outputTokens ?? null,
          stopped,
        },
      });
      await prisma.chat.update({ where: { id: chatId }, data: { updatedAt: new Date() } });
      if (!stopped && done) {
        yield done;
        yield { type: "saved", message: toPublicMessage(saved) };
      }
    }
  }

  // Name the chat after its first question
  if (!signal.aborted && chat.title === DEFAULT_TITLE && content !== null) {
    const title = await generateTitle(question);
    await prisma.chat.update({ where: { id: chatId }, data: { title } });
    yield { type: "title", title };
  }
}
