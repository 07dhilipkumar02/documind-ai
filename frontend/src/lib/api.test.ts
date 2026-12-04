import { afterEach, describe, expect, it, vi } from "vitest";
import { api, UNAUTHORIZED_EVENT } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("api()", () => {
  it("includes the server's reference id in unexpected errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ error: "Something went wrong on our side. Please try again.", requestId: "abcdef12-3456" }, { status: 500 })
    ));
    await expect(api("/documents")).rejects.toThrow("Something went wrong on our side. Please try again. (reference abcdef12)");
  });

  it("handles non-JSON error pages (e.g. a proxy's 502)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Bad gateway</html>", { status: 502 })));
    await expect(api("/documents")).rejects.toThrow("The server had a problem. Please try again.");
  });

  it("does not treat a failed login as an expired session", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Invalid email or password" }, { status: 401 })));
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await api("/auth/login", { method: "POST", body: "{}" }).catch(() => {});
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
    expect(listener).not.toHaveBeenCalled();
  });

  it("returns undefined for 204 responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
    await expect(api("/documents/x", { method: "DELETE" })).resolves.toBeUndefined();
  });
});
