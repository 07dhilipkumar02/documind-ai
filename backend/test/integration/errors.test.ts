import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { api } from "../helpers";
import { errorHandler } from "../../src/middleware/error-handler.js";

describe("error handling", () => {
  it("returns JSON 404s for unknown routes", async () => {
    const res = await api().get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/Route not found/);
  });

  it("explains malformed JSON instead of leaking parser details", async () => {
    const res = await api().post("/api/auth/login").set("Content-Type", "application/json").send('{"email": ');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The request body isn't valid JSON.");
  });

  it("rejects oversized JSON bodies", async () => {
    const res = await api().post("/api/auth/login").send({ email: "a@b.c", password: "x".repeat(1_100_000) });
    expect(res.status).toBe(413);
  });

  it("tags responses with a request id, reusing a well-formed incoming one", async () => {
    const generated = await api().get("/api/health");
    expect(generated.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    const reused = await api().get("/api/health").set("X-Request-Id", "trace-12345678");
    expect(reused.headers["x-request-id"]).toBe("trace-12345678");
    const unsafe = await api().get("/api/health").set("X-Request-Id", "<script>");
    expect(unsafe.headers["x-request-id"]).not.toBe("<script>");
  });

  it("hides internal error details from clients but logs them with the request id", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const json = vi.fn();
    const res = { headersSent: false, status: vi.fn(() => ({ json })) } as unknown as Response;
    const req = { id: "req-1", method: "GET", originalUrl: "/x" } as Request;
    errorHandler(new Error("password=hunter2 connection failed"), req, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ error: "Something went wrong on our side. Please try again.", requestId: "req-1" });
    expect(log.mock.calls[0][0]).toContain("req-1");
  });

  it("maps Prisma 'record not found' to 404", () => {
    const json = vi.fn();
    const res = { headersSent: false, status: vi.fn(() => ({ json })) } as unknown as Response;
    errorHandler(Object.assign(new Error("x"), { code: "P2025" }), { id: "r" } as Request, res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("does not try to send a second response after streaming started", () => {
    const next = vi.fn();
    const res = { headersSent: true, status: vi.fn() } as unknown as Response;
    const err = new Error("late");
    errorHandler(err, { id: "r" } as Request, res, next);
    expect(res.status).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(err);
  });
});
