import { describe, expect, it } from "vitest";
import { api } from "../helpers";

const email = `auth${Date.now()}@test.dev`;
const cookieOf = (res: { headers: Record<string, unknown> }) =>
  ((res.headers["set-cookie"] as string[] | undefined) ?? []).find((c) => c.startsWith("documind_token="));

describe("auth", () => {
  let cookie = "";

  it("registers and signs in with a secure httpOnly cookie", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Ada", email, password: "secret123" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: "Ada", email });
    expect(res.body.user.passwordHash).toBeUndefined();
    const c = cookieOf(res)!;
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    cookie = c.split(";")[0];
  });

  it("returns field errors for invalid input", async () => {
    const res = await api().post("/api/auth/register").send({ name: "", email: "nope", password: "1" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fieldErrors)).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("rejects a duplicate email", async () => {
    const res = await api().post("/api/auth/register").send({ name: "Ada", email: email.toUpperCase(), password: "secret123" });
    expect(res.status).toBe(409);
  });

  it("does not reveal whether the email or the password was wrong", async () => {
    const wrongPass = await api().post("/api/auth/login").send({ email, password: "wrong-password" });
    const noUser = await api().post("/api/auth/login").send({ email: "ghost@test.dev", password: "wrong-password" });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body.error).toBe(noUser.body.error);
  });

  it("logs in and reads the session", async () => {
    const res = await api().post("/api/auth/login").send({ email, password: "secret123" });
    expect(res.status).toBe(200);
    const me = await api().get("/api/auth/me").set("Cookie", cookieOf(res)!.split(";")[0]);
    expect(me.body.user.email).toBe(email);
  });

  it("accepts a Bearer token for API clients", async () => {
    const token = cookie.split("=")[1];
    const me = await api().get("/api/auth/me").set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
  });

  it("rejects missing and tampered tokens", async () => {
    expect((await api().get("/api/auth/me")).status).toBe(401);
    const tampered = cookie.slice(0, -3) + "abc";
    const res = await api().get("/api/auth/me").set("Cookie", tampered);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/sign in again/);
  });

  it("logout clears the cookie", async () => {
    const res = await api().post("/api/auth/logout").set("Cookie", cookie);
    expect(res.status).toBeLessThan(300);
    expect(cookieOf(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  // Last: this exhausts the per-IP credential limiter for this file
  it("rate-limits repeated login attempts", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 22; i++) {
      statuses.push((await api().post("/api/auth/login").send({ email, password: "wrong-password" })).status);
    }
    expect(statuses).toContain(429);
  });
});
