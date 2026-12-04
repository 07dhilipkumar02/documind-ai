"use client";

/** Last-resort boundary for errors in the root layout itself (replaces the whole document). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#070b1f", color: "#eef2ff", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 24 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 600 }}>DocuMind AI couldn&apos;t load</h1>
            <p style={{ color: "#94a3c8", marginTop: 8 }}>Something went wrong. Please try again.</p>
            {error.digest && <p style={{ color: "#94a3c8", fontSize: 12, marginTop: 8 }}>Reference: {error.digest}</p>}
            <button
              onClick={reset}
              style={{ marginTop: 20, padding: "10px 18px", borderRadius: 12, background: "#2563eb", color: "#fff", border: 0, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
