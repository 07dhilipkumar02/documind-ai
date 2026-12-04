import { ApiError } from "@google/genai";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Fake Gemini client: each model's behaviour is scripted per test
const behaviour = vi.hoisted(() => ({ byModel: {} as Record<string, "ok" | "503" | "400" | "midstream" | "empty"> }));

vi.mock("../../src/lib/gemini.js", () => ({
  isAiConfigured: () => true,
  gemini: () => ({
    models: {
      generateContentStream: async ({ model }: { model: string }) => {
        const mode = behaviour.byModel[model] ?? "ok";
        if (mode === "503") throw new ApiError({ message: "overloaded", status: 503 });
        if (mode === "400") throw new ApiError({ message: "API key not valid", status: 400 });
        return (async function* () {
          if (mode === "empty") return;
          yield { text: `hello from ${model}`, candidates: [{ finishReason: undefined }] };
          if (mode === "midstream") throw new ApiError({ message: "connection reset", status: 500 });
          yield { text: "!", candidates: [{ finishReason: "STOP" }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3 } };
        })();
      },
    },
  }),
}));

// setup.ts mocks llm.js for every other test; here we want the real one
const { streamWithFallback, generateJson } = await vi.importActual<typeof import("../../src/lib/llm.js")>("../../src/lib/llm.js");

async function collect(models: string[]) {
  const out: { model?: string; text: string } = { text: "" };
  for await (const ev of streamWithFallback({ contents: "hi" }, models)) {
    if (ev.type === "model") out.model = ev.model;
    if (ev.type === "text") out.text += ev.text;
  }
  return out;
}

let n = 0;
const fresh = () => [`m${++n}-a`, `m${n}-b`]; // new names per test: the circuit breaker is module state

beforeEach(() => {
  behaviour.byModel = {};
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("streamWithFallback", () => {
  it("uses the first model when it works", async () => {
    const [a, b] = fresh();
    expect(await collect([a, b])).toEqual({ model: a, text: `hello from ${a}!` });
  });

  it("fails over to the next model on overload (503) and skips the broken one next time", async () => {
    const [a, b] = fresh();
    behaviour.byModel[a] = "503";
    expect((await collect([a, b])).model).toBe(b);
    // circuit breaker: a is now cooling down, so b is tried first even though a would work
    behaviour.byModel[a] = "ok";
    expect((await collect([a, b])).model).toBe(b);
  });

  it("fails over when a model returns nothing", async () => {
    const [a, b] = fresh();
    behaviour.byModel[a] = "empty";
    expect((await collect([a, b])).model).toBe(b);
  });

  it("does not try other models for a bad API key", async () => {
    const [a, b] = fresh();
    behaviour.byModel[a] = "400";
    await expect(collect([a, b])).rejects.toThrow(/API key is invalid/);
  });

  it("never stitches answers from two models after streaming started", async () => {
    const [a, b] = fresh();
    behaviour.byModel[a] = "midstream";
    await expect(collect([a, b])).rejects.toThrow(/overloaded|didn't respond/);
  });

  it("reports a friendly error when every model is down", async () => {
    const [a, b] = fresh();
    behaviour.byModel[a] = "503";
    behaviour.byModel[b] = "503";
    await expect(collect([a, b])).rejects.toThrow("The AI service is overloaded right now. Please try again shortly.");
  });
});

describe("generateJson", () => {
  it("rejects output that isn't JSON", async () => {
    const [a] = fresh();
    await expect(generateJson({ contents: "x", responseJsonSchema: {} }, (v) => v, [a])).rejects.toThrow(/unreadable/);
  });
});
