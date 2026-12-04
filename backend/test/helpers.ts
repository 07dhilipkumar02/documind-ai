import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";
import { AUTH_COOKIE, signToken } from "../src/lib/jwt.js";
import { processDocument } from "../src/services/ingest.service.js";

export const app = createApp();
export const api = () => request(app);

let seq = 0;
const unique = () => `${Date.now().toString(36)}${(seq++).toString(36)}`;

/** A user created directly in the DB (fast; avoids the login rate limiter) plus their auth cookie. */
export async function createUser(name = "Test User") {
  const email = `u${unique()}@test.dev`;
  const user = await prisma.user.create({
    data: { name, email, passwordHash: await bcrypt.hash("secret123", 4) },
  });
  const cookie = `${AUTH_COOKIE}=${signToken({ sub: user.id, email })}`;
  return { user, email, cookie };
}

/** Uploads a text "document" (pages separated by \f) through the API. */
export async function upload(cookie: string, name: string, content: string | Buffer) {
  return api()
    .post("/api/documents")
    .set("Cookie", cookie)
    .attach("file", Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8"), name);
}

/** Upload + run the ingestion job synchronously (as the worker would). Returns the READY document id. */
export async function ingest(cookie: string, name: string, pages: string[]) {
  const res = await upload(cookie, name, pages.join("\f"));
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  const id = res.body.document.id as string;
  const outcome = await processDocument(id);
  if (outcome !== "done") throw new Error(`ingest ${outcome}`);
  return id;
}

/** Parses an SSE response body into events. */
export function parseSse(body: string) {
  return body
    .split("\n\n")
    .map((block) => {
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      return data ? { event, data: JSON.parse(data) } : null;
    })
    .filter((e): e is { event: string; data: any } => e !== null);
}

/** Collects a streamed (SSE) response body as text. */
export const sseText = (res: import("node:http").IncomingMessage, cb: (err: Error | null, body: string) => void) => {
  let body = "";
  res.setEncoding("utf8");
  res.on("data", (c: string) => (body += c));
  res.on("end", () => cb(null, body));
};

/** Collects a binary response body (e.g. .docx downloads) as a Buffer. */
export const binary = (res: import("node:http").IncomingMessage, cb: (err: Error | null, body: Buffer) => void) => {
  const parts: Buffer[] = [];
  res.on("data", (c: Buffer) => parts.push(c));
  res.on("end", () => cb(null, Buffer.concat(parts)));
};
