import fs from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { api, createUser, upload } from "../helpers";
import { prisma } from "../../src/lib/prisma.js";
import { resolveStoragePath } from "../../src/lib/storage.js";
import { enqueueDocument } from "../../src/lib/queue.js";

describe("documents", () => {
  it("uploads a text file and queues it for processing", async () => {
    const { cookie } = await createUser();
    const res = await upload(cookie, "notes.txt", "Hello documents");
    expect(res.status).toBe(201);
    expect(res.body.document).toMatchObject({ originalName: "notes.txt", type: "TXT", status: "UPLOADED", sizeBytes: 15 });
    expect(res.body.document.storagePath).toBeUndefined(); // never exposed
    expect(enqueueDocument).toHaveBeenCalledWith(res.body.document.id);
  });

  it("keeps non-ASCII file names intact", async () => {
    const { cookie } = await createUser();
    const res = await upload(cookie, "Résumé ünïcode.txt", "text");
    expect(res.body.document.originalName).toBe("Résumé ünïcode.txt");
  });

  it.each([
    ["an unsupported extension", "virus.exe", "MZ binary", 415, /Unsupported file type/],
    ["a file whose content doesn't match its extension", "fake.pdf", "not really a pdf", 415, /doesn't match a valid PDF/],
    ["a binary file renamed to .txt", "bin.txt", Buffer.from([0x00, 0x01, 0x02, 0x03]), 415, /TXT/],
    ["an empty file", "empty.txt", Buffer.alloc(0), 415, /TXT/],
  ])("rejects %s", async (_label, name, content, status, message) => {
    const { cookie } = await createUser();
    const res = await upload(cookie, name, content);
    expect(res.status).toBe(status);
    expect(res.body.error).toMatch(message);
  });

  it("rejects files over the size limit with 413", async () => {
    const { cookie } = await createUser();
    const res = await upload(cookie, "big.txt", "a".repeat(1024 * 1024 + 10)); // MAX_UPLOAD_MB=1 in tests
    expect(res.status).toBe(413);
  });

  it("requires a file and authentication", async () => {
    const { cookie } = await createUser();
    expect((await api().post("/api/documents").set("Cookie", cookie)).status).toBe(400);
    expect((await api().post("/api/documents").attach("file", Buffer.from("x"), "a.txt")).status).toBe(401);
  });

  it("isolates documents between users", async () => {
    const owner = await createUser();
    const other = await createUser();
    const id = (await upload(owner.cookie, "private.txt", "secret plans")).body.document.id;

    for (const path of [`/api/documents/${id}`, `/api/documents/${id}/file`, `/api/documents/${id}/pages`]) {
      expect((await api().get(path).set("Cookie", other.cookie)).status).toBe(404);
    }
    expect((await api().delete(`/api/documents/${id}`).set("Cookie", other.cookie)).status).toBe(404);
    const list = await api().get("/api/documents").set("Cookie", other.cookie);
    expect(list.body.items).toEqual([]);
  });

  it("serves the original file inline or as a download", async () => {
    const { cookie } = await createUser();
    const id = (await upload(cookie, "My notes.txt", "file body")).body.document.id;
    const inline = await api().get(`/api/documents/${id}/file`).set("Cookie", cookie);
    expect(inline.text).toBe("file body");
    expect(inline.headers["content-disposition"]).toMatch(/^inline/);
    const dl = await api().get(`/api/documents/${id}/file?download=1`).set("Cookie", cookie);
    expect(dl.headers["content-disposition"]).toMatch(/^attachment; filename="My notes.txt"/);
  });

  it("deletes the database row and the stored file", async () => {
    const { cookie } = await createUser();
    const id = (await upload(cookie, "gone.txt", "bye")).body.document.id;
    const { storagePath } = await prisma.document.findUniqueOrThrow({ where: { id } });
    const abs = resolveStoragePath(storagePath);
    await expect(fs.access(abs)).resolves.toBeUndefined();

    expect((await api().delete(`/api/documents/${id}`).set("Cookie", cookie)).status).toBe(204);
    expect(await prisma.document.findUnique({ where: { id } })).toBeNull();
    await expect(fs.access(abs)).rejects.toThrow();
  });

  it("marks the upload as failed (and retryable) when the queue is down", async () => {
    const { cookie } = await createUser();
    vi.mocked(enqueueDocument).mockRejectedValueOnce(new Error("Redis connection refused"));
    const res = await upload(cookie, "q.txt", "queued?");
    expect(res.status).toBe(201);
    expect(res.body.document.status).toBe("FAILED");
    expect(res.body.document.error).toBeTruthy();

    const retry = await api().post(`/api/documents/${res.body.document.id}/reprocess`).set("Cookie", cookie);
    expect(retry.status).toBe(202);
    expect(retry.body.document.status).toBe("UPLOADED");
    // A second retry while it's queued is refused
    expect((await api().post(`/api/documents/${res.body.document.id}/reprocess`).set("Cookie", cookie)).status).toBe(409);
  });

  it("filters and paginates the list", async () => {
    const { cookie } = await createUser();
    for (const n of ["alpha.txt", "beta.txt", "gamma.txt"]) await upload(cookie, n, n);
    const page = await api().get("/api/documents?pageSize=2&page=2").set("Cookie", cookie);
    expect(page.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(page.body.items).toHaveLength(1);
    const q = await api().get("/api/documents?q=bet").set("Cookie", cookie);
    expect(q.body.items.map((d: { originalName: string }) => d.originalName)).toEqual(["beta.txt"]);
    expect((await api().get("/api/documents?pageSize=1000").set("Cookie", cookie)).status).toBe(400);
  });
});
