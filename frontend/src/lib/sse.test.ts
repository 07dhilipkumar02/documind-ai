import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, UNAUTHORIZED_EVENT } from "./api";
import { postEventStream } from "./sse";

/** A fetch Response whose body arrives in the given pieces (like a real network stream). */
function streamResponse(pieces: string[]) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      pieces.forEach((p) => c.enqueue(enc.encode(p)));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("postEventStream", () => {
  it("parses events split across network chunks and skips heartbeats", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      streamResponse([
        ": heartbeat\n\n",
        'event: delta\ndata: {"text":"Hel',
        'lo"}\n\nevent: done\n',
        'data: {"answer":"Hello"}\n\n',
      ])
    ));
    const events: [string, unknown][] = [];
    await postEventStream("/ask", { question: "q" }, (e, d) => events.push([e, d]));
    expect(events).toEqual([
      ["delta", { text: "Hello" }],
      ["done", { answer: "Hello" }],
    ]);
  });

  it("throws server error events as ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => streamResponse(['event: error\ndata: {"message":"Model overloaded"}\n\n'])));
    await expect(postEventStream("/ask", {}, () => {})).rejects.toThrow("Model overloaded");
  });

  it("turns JSON errors returned before streaming into ApiError with field errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ error: "Please fix the highlighted fields", fieldErrors: { question: "Too short" } }, { status: 400 })
    ));
    const err = await postEventStream("/ask", {}, () => {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 400, fieldErrors: { question: "Too short" } });
  });

  it("reports an unreachable server clearly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(postEventStream("/ask", {}, () => {})).rejects.toThrow(/Cannot reach the server/);
  });

  it("signals an expired session so the app can redirect to login", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Session expired" }, { status: 401 })));
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await postEventStream("/chats/x/messages", {}, () => {}).catch(() => {});
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(listener).toHaveBeenCalledOnce();
  });
});
