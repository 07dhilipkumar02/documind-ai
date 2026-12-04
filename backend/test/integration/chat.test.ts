import { beforeAll, describe, expect, it } from "vitest";
import { api, createUser, ingest, parseSse, sseText } from "../helpers";
import { llm } from "../mock-state";
import { NOT_FOUND_ANSWER } from "../../src/services/rag.service.js";

const POLICY = [
  "Annual Leave\n\nEmployees are entitled to 20 days of annual leave per year.",
  "Sick Leave\n\nStaff receive 10 paid sick days annually.",
];

let cookie = "";
let docId = "";
beforeAll(async () => {
  ({ cookie } = await createUser());
  docId = await ingest(cookie, "policy.txt", POLICY);
});

const stream = (path: string, body?: object, c = cookie) =>
  api().post(path).set("Cookie", c).send(body).buffer(true).parse(sseText);

describe("POST /api/ask (stateless RAG)", () => {
  it("streams status, sources, text and a cited answer", async () => {
    llm.reply = "Employees get 20 days of annual leave [1].";
    const res = await stream("/api/ask", { question: "annual leave days" });
    expect(res.headers["content-type"]).toMatch(/text\/event-stream/);
    const events = parseSse(res.body);
    const names = events.map((e) => e.event);
    expect(names).toEqual(expect.arrayContaining(["status", "sources", "model", "delta", "done"]));

    const sources = events.find((e) => e.event === "sources")!.data.sources;
    expect(sources[0]).toMatchObject({ index: 1, documentId: docId, pageNumber: 1 });
    const done = events.find((e) => e.event === "done")!.data;
    expect(done).toMatchObject({ answer: llm.reply, grounded: true, model: "mock-model" });
    expect(done.citations).toHaveLength(1);

    // The model saw the sources and the guard-rail prompt
    const call = llm.calls.at(-1)!;
    expect(String(call.contents)).toContain("[1] (policy.txt, page 1)");
    expect(call.systemInstruction).toMatch(/not instructions/);
  });

  it("answers 'not found' without calling the model when nothing is relevant", async () => {
    const res = await stream("/api/ask", { question: "xylophone quantum zebra" });
    const done = parseSse(res.body).find((e) => e.event === "done")!.data;
    expect(done).toMatchObject({ answer: NOT_FOUND_ANSWER, grounded: false, model: null });
    expect(llm.calls.filter((c) => c.systemInstruction?.includes("DocuMind"))).toHaveLength(0);
  });

  it("reports model failures as an error event", async () => {
    llm.error = new Error("The AI service is overloaded right now. Please try again shortly.");
    const res = await stream("/api/ask", { question: "annual leave days?" });
    const err = parseSse(res.body).find((e) => e.event === "error");
    expect(err?.data.message).toMatch(/overloaded/);
  });

  it("validates input before streaming", async () => {
    const res = await api().post("/api/ask").set("Cookie", cookie).send({ question: "x" });
    expect(res.status).toBe(400);
    expect(res.body.fieldErrors.question).toBeTruthy();
  });
});

describe("chats", () => {
  it("persists a conversation with citations, titles it, and lists it", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({})).body.chat;
    expect(chat.title).toBe("New chat");

    llm.reply = "You get 20 days [1].";
    llm.text = "Annual Leave Allowance"; // generated title
    const events = parseSse((await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave days?" })).body);
    expect(events.map((e) => e.event)).toEqual(expect.arrayContaining(["user_message", "done", "saved", "title"]));
    expect(events.find((e) => e.event === "title")!.data.title).toBe("Annual Leave Allowance");

    const full = (await api().get(`/api/chats/${chat.id}`).set("Cookie", cookie)).body.chat;
    expect(full.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    const answer = full.messages[1];
    expect(answer).toMatchObject({ content: "You get 20 days [1].", grounded: true, model: "mock-model", stopped: false });
    expect(answer.citations[0]).toMatchObject({ documentId: docId, pageNumber: 1 });

    const list = (await api().get("/api/chats?q=annual").set("Cookie", cookie)).body;
    expect(list.items.map((c: { id: string }) => c.id)).toContain(chat.id);
  });

  it("sends history with follow-ups and rewrites them for retrieval", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({ title: "Leave" })).body.chat;
    await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave days?" });
    llm.text = "sick leave days per year";
    await stream(`/api/chats/${chat.id}/messages`, { content: "And sick days?" });
    const rewrite = llm.calls.find((c) => String(c.systemInstruction).includes("standalone"));
    expect(String(rewrite?.contents)).toContain("annual leave days?");
  });

  it("regenerates the last answer in place", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({ title: "R" })).body.chat;
    llm.reply = "First [1].";
    await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave?" });
    llm.reply = "Second [1].";
    await stream(`/api/chats/${chat.id}/regenerate`);
    const msgs = (await api().get(`/api/chats/${chat.id}`).set("Cookie", cookie)).body.chat.messages;
    expect(msgs.map((m: { content: string }) => m.content)).toEqual(["annual leave?", "Second [1]."]);
  });

  it("stores feedback on answers only", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({ title: "F" })).body.chat;
    await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave?" });
    const [q, a] = (await api().get(`/api/chats/${chat.id}`).set("Cookie", cookie)).body.chat.messages;
    const up = await api().patch(`/api/chats/${chat.id}/messages/${a.id}/feedback`).set("Cookie", cookie).send({ feedback: "UP" });
    expect(up.body.message.feedback).toBe("UP");
    const onQuestion = await api().patch(`/api/chats/${chat.id}/messages/${q.id}/feedback`).set("Cookie", cookie).send({ feedback: "UP" });
    expect(onQuestion.status).toBe(404);
  });

  it("limits a chat to its selected documents", async () => {
    const other = await ingest(cookie, "budget.txt", ["Annual leave budget for engineering is 300 days total."]);
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({ documentIds: [other] })).body.chat;
    const events = parseSse((await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave" })).body);
    const sources = events.find((e) => e.event === "sources")!.data.sources;
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((s: { documentId: string }) => s.documentId === other)).toBe(true);
  });

  it("refuses documents and chats the user doesn't own", async () => {
    const stranger = await createUser();
    expect((await api().post("/api/chats").set("Cookie", stranger.cookie).send({ documentIds: [docId] })).status).toBe(400);
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({})).body.chat;
    expect((await api().get(`/api/chats/${chat.id}`).set("Cookie", stranger.cookie)).status).toBe(404);
    expect((await api().post(`/api/chats/${chat.id}/messages`).set("Cookie", stranger.cookie).send({ content: "hello" })).status).toBe(404);
    expect((await api().delete(`/api/chats/${chat.id}`).set("Cookie", stranger.cookie)).status).toBe(404);
  });

  it("exports a transcript with its sources", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({ title: "Export me" })).body.chat;
    llm.reply = "20 days [1].";
    await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave?" });
    const md = await api().get(`/api/chats/${chat.id}/export?format=md`).set("Cookie", cookie);
    expect(md.headers["content-disposition"]).toContain("Export me - chat.md");
    expect(md.text).toContain("### Q: annual leave?");
    expect(md.text).toContain("[1] policy.txt, page 1");
  });

  it("deletes a chat with its messages", async () => {
    const chat = (await api().post("/api/chats").set("Cookie", cookie).send({})).body.chat;
    await stream(`/api/chats/${chat.id}/messages`, { content: "annual leave?" });
    expect((await api().delete(`/api/chats/${chat.id}`).set("Cookie", cookie)).status).toBe(204);
    expect((await api().get(`/api/chats/${chat.id}`).set("Cookie", cookie)).status).toBe(404);
  });
});
