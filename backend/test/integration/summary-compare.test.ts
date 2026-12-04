import { beforeAll, describe, expect, it } from "vitest";
import { api, binary, createUser, ingest, upload } from "../helpers";
import { llm } from "../mock-state";
import { prisma } from "../../src/lib/prisma.js";

const summary = {
  title: "Leave Policy",
  documentType: "HR policy",
  overview: "Explains **leave** rules.",
  keyPoints: [{ text: "20 days of annual leave.", pages: [1, 9] }],
  keyFacts: [{ label: "Annual leave", value: "20 days", page: 1 }],
  actionItems: [],
  topics: ["Leave"],
};

let cookie = "";
let a = "";
let b = "";
beforeAll(async () => {
  ({ cookie } = await createUser());
  a = await ingest(cookie, "policy-2025.txt", ["Annual leave is 20 days.", "Sick leave is 10 days."]);
  b = await ingest(cookie, "policy-2026.txt", ["Annual leave is 25 days."]);
});

describe("summaries", () => {
  it("generates, validates and stores a structured summary", async () => {
    llm.json = summary;
    const res = await api().post(`/api/documents/${a}/summary`).set("Cookie", cookie).send({ length: "brief" });
    expect(res.status).toBe(200);
    const doc = res.body.document;
    expect(doc.summaryStatus).toBe("READY");
    expect(doc.summary).toMatchObject({ title: "Leave Policy", length: "brief", model: "mock-model", truncated: false });
    expect(doc.summary.keyPoints[0].pages).toEqual([1]); // page 9 doesn't exist
    expect(String(llm.calls[0].contents)).toContain('<page number="2">');
  });

  it("records failures and keeps the previous summary", async () => {
    llm.error = new Error("The AI service is overloaded right now. Please try again shortly.");
    const res = await api().post(`/api/documents/${a}/summary`).set("Cookie", cookie).send({});
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/overloaded/);
    const doc = (await api().get(`/api/documents/${a}`).set("Cookie", cookie)).body.document;
    expect(doc).toMatchObject({ summaryStatus: "FAILED", summaryError: expect.stringMatching(/overloaded/) });
    expect(doc.summary.title).toBe("Leave Policy");
  });

  it("rejects invalid model output", async () => {
    llm.json = { title: "missing overview" };
    const res = await api().post(`/api/documents/${b}/summary`).set("Cookie", cookie).send({});
    expect(res.status).toBe(502);
  });

  it("refuses documents that aren't processed yet", async () => {
    const id = (await upload(cookie, "pending.txt", "x")).body.document.id;
    expect((await api().post(`/api/documents/${id}/summary`).set("Cookie", cookie).send({})).status).toBe(409);
  });

  it("exports Markdown and Word", async () => {
    llm.json = summary;
    await api().post(`/api/documents/${b}/summary`).set("Cookie", cookie).send({});
    const md = await api().get(`/api/documents/${b}/summary/export?format=md`).set("Cookie", cookie);
    expect(md.text).toContain("# Leave Policy");
    expect(md.text).toContain("| Annual leave | 20 days | p. 1 |");
    const docx = await api().get(`/api/documents/${b}/summary/export?format=docx`).set("Cookie", cookie).buffer(true).parse(binary);
    expect(docx.headers["content-type"]).toMatch(/wordprocessingml/);
    expect((docx.body as Buffer).subarray(0, 2).toString()).toBe("PK");
  });

  it("404s an export when there's no summary", async () => {
    const id = await ingest(cookie, "nosummary.txt", ["text"]);
    expect((await api().get(`/api/documents/${id}/summary/export`).set("Cookie", cookie)).status).toBe(404);
  });
});

describe("comparisons", () => {
  const result = {
    title: "2025 vs 2026",
    overview: "Leave increased.",
    similarities: [],
    differences: [{ aspect: "Annual leave", values: [{ doc: "A", text: "20 days", pages: [1] }, { doc: "B", text: "25 days", pages: [1] }] }],
    unique: [{ doc: "A", points: [{ text: "Sick leave rules", pages: [2] }] }],
    conflicts: [],
    conclusion: "2026 is more generous.",
  };

  it("compares documents in the chosen order and saves the result", async () => {
    llm.json = result;
    const res = await api().post("/api/comparisons").set("Cookie", cookie).send({ documentIds: [a, b], focus: "leave" });
    expect(res.status).toBe(201);
    const c = res.body.comparison;
    expect(c.result.documents.map((d: { key: string; id: string }) => [d.key, d.id])).toEqual([["A", a], ["B", b]]);
    expect(c.result.differences[0].values[1]).toMatchObject({ doc: "B", text: "25 days" });
    const prompt = String(llm.calls[0].contents);
    expect(prompt).toContain('<document key="A" name="policy-2025.txt">');
    expect(llm.calls[0].systemInstruction).toContain("Focus the comparison on: leave");

    const list = (await api().get("/api/comparisons").set("Cookie", cookie)).body;
    expect(list.items[0]).toMatchObject({ id: c.id, title: "2025 vs 2026" });
    const md = await api().get(`/api/comparisons/${c.id}/export?format=md`).set("Cookie", cookie);
    expect(md.text).toContain("| Annual leave | 20 days (p. 1) | 25 days (p. 1) |");
  });

  it("does not save anything when the AI fails", async () => {
    const before = await prisma.comparison.count();
    llm.error = new Error("The AI service didn't respond. Please try again.");
    const res = await api().post("/api/comparisons").set("Cookie", cookie).send({ documentIds: [a, b] });
    expect(res.status).toBe(502);
    expect(await prisma.comparison.count()).toBe(before);
  });

  it("validates the selection and ownership", async () => {
    expect((await api().post("/api/comparisons").set("Cookie", cookie).send({ documentIds: [a] })).status).toBe(400);
    const stranger = await createUser();
    expect((await api().post("/api/comparisons").set("Cookie", stranger.cookie).send({ documentIds: [a, b] })).status).toBe(404);
    llm.json = result;
    const id = (await api().post("/api/comparisons").set("Cookie", cookie).send({ documentIds: [a, b] })).body.comparison.id;
    expect((await api().get(`/api/comparisons/${id}`).set("Cookie", stranger.cookie)).status).toBe(404);
    expect((await api().delete(`/api/comparisons/${id}`).set("Cookie", stranger.cookie)).status).toBe(404);
    expect((await api().delete(`/api/comparisons/${id}`).set("Cookie", cookie)).status).toBe(204);
  });
});
