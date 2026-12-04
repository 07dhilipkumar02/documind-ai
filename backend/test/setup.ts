import { afterAll, beforeEach, vi } from "vitest";
import { resetMocks } from "./mock-state";

// No Redis in tests: record enqueued jobs instead of sending them
vi.mock("../src/lib/queue.js", () => ({
  DOCUMENT_QUEUE: "document-processing-test",
  redisConnection: {},
  documentQueue: { add: vi.fn(), close: vi.fn() },
  enqueueDocument: vi.fn(async () => {}),
  enqueueSummary: vi.fn(async () => {}),
}));

// No Gemini: scripted responses from mock-state
vi.mock("../src/lib/llm.js", async () => {
  const { llm } = await import("./mock-state");
  return {
    streamWithFallback: vi.fn(async function* (opts) {
      llm.calls.push(opts);
      if (llm.error) throw llm.error;
      yield { type: "model", model: llm.model };
      for (const piece of llm.reply.match(/.{1,12}/gs) ?? []) yield { type: "text", text: piece };
      yield { type: "end", finishReason: "STOP", usage: { inputTokens: 100, outputTokens: 20 } };
    }),
    generateText: vi.fn(async (opts) => {
      llm.calls.push(opts);
      return llm.text;
    }),
    generateJson: vi.fn(async (opts, parse: (v: unknown) => unknown) => {
      llm.calls.push(opts);
      if (llm.error) throw llm.error;
      return { data: parse(llm.json), model: llm.model, usage: {} };
    }),
  };
});

// No Python processor: a "document" is the uploaded file's text, pages separated by form feeds (\f)
vi.mock("../src/services/processor.client.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/services/processor.client.js")>();
  const fs = await import("node:fs/promises");
  const { processor } = await import("./mock-state");
  return {
    ...actual,
    extractDocument: vi.fn(async (absPath: string) => {
      if (processor.error) throw processor.error;
      const raw = await fs.readFile(absPath, "utf8").catch(() => "");
      const pages = raw.split("\f").map((text, i) => ({ number: i + 1, text: text.trim(), ocr: false }));
      return { page_count: pages.length, page_unit: "page", used_ocr: false, pages, title: null, author: null, warnings: [] };
    }),
  };
});

beforeEach(() => resetMocks());

afterAll(async () => {
  const { prisma } = await import("../src/lib/prisma.js");
  await prisma.$disconnect();
});
