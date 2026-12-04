import { describe, expect, it } from "vitest";
import { api, createUser, ingest, upload } from "../helpers";
import { prisma } from "../../src/lib/prisma.js";
import { processor } from "../mock-state";
import { markFailed, processDocument } from "../../src/services/ingest.service.js";
import { UnprocessableFileError } from "../../src/services/processor.client.js";

const POLICY = [
  "Annual Leave\n\nEmployees are entitled to 20 days of annual leave per year, accruing monthly.",
  "Sick Leave\n\nStaff receive 10 paid sick days annually. A medical certificate is required after 3 days.",
  "Remote Work\n\nEmployees may work remotely two days per week with manager approval.",
];

describe("ingestion pipeline", () => {
  it("extracts pages, chunks and embeds them, and marks the document ready", async () => {
    const { cookie } = await createUser();
    const id = await ingest(cookie, "policy.txt", POLICY);

    const doc = await prisma.document.findUniqueOrThrow({ where: { id } });
    expect(doc).toMatchObject({ status: "READY", pageCount: 3, error: null });
    expect(await prisma.documentPage.count({ where: { documentId: id } })).toBe(3);

    const [{ chunks, embedded }] = await prisma.$queryRaw<{ chunks: bigint; embedded: bigint }[]>`
      SELECT count(*) AS chunks, count(embedding) AS embedded FROM "DocumentChunk" WHERE "documentId" = ${id}`;
    expect(Number(chunks)).toBeGreaterThanOrEqual(3);
    expect(Number(embedded)).toBe(Number(chunks));

    const pages = await api().get(`/api/documents/${id}/pages?from=2&limit=1`).set("Cookie", cookie);
    expect(pages.body.items).toEqual([expect.objectContaining({ pageNumber: 2, text: expect.stringContaining("10 paid sick days") })]);
  });

  it("is idempotent: processing again replaces pages and chunks instead of duplicating", async () => {
    const { cookie } = await createUser();
    const id = await ingest(cookie, "twice.txt", POLICY);
    const before = await prisma.documentChunk.count({ where: { documentId: id } });
    await processDocument(id);
    expect(await prisma.documentChunk.count({ where: { documentId: id } })).toBe(before);
    expect(await prisma.documentPage.count({ where: { documentId: id } })).toBe(3);
  });

  it("surfaces extraction failures as a failed document", async () => {
    const { cookie } = await createUser();
    const id = (await upload(cookie, "locked.txt", "x")).body.document.id;
    processor.error = new UnprocessableFileError("This PDF is password-protected.");
    await expect(processDocument(id)).rejects.toThrow(/password/);
    await markFailed(id, "This PDF is password-protected.");
    const res = await api().get(`/api/documents/${id}`).set("Cookie", cookie);
    expect(res.body.document).toMatchObject({ status: "FAILED", error: "This PDF is password-protected." });
  });

  it("skips documents deleted before processing", async () => {
    expect(await processDocument("does-not-exist")).toBe("skipped");
  });
});

describe("search", () => {
  it("finds passages with their page numbers and only in the user's documents", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const id = await ingest(alice.cookie, "policy.txt", POLICY);
    await ingest(bob.cookie, "bob.txt", ["Bob's private note about medical certificate rules"]);

    const res = await api().get("/api/search?q=medical%20certificate").set("Cookie", alice.cookie);
    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
    expect(res.body.results[0]).toMatchObject({ documentId: id, pageNumber: 2 });
    expect(res.body.results.every((r: { documentId: string }) => r.documentId === id)).toBe(true);
  });

  it("can be limited to selected documents", async () => {
    const { cookie } = await createUser();
    const a = await ingest(cookie, "a.txt", ["Quarterly revenue grew 12 percent"]);
    await ingest(cookie, "b.txt", ["Revenue targets for next year"]);
    const res = await api().get(`/api/search?q=revenue&documentIds=${a}`).set("Cookie", cookie);
    expect(res.body.results.map((r: { documentId: string }) => r.documentId)).toEqual([a]);
  });

  it("validates the query", async () => {
    const { cookie } = await createUser();
    expect((await api().get("/api/search").set("Cookie", cookie)).status).toBe(400);
  });
});
