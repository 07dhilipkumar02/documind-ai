import type { Response } from "express";

/** Server-Sent Events: `event: <type>\ndata: <json>\n\n`, with a heartbeat so proxies keep the connection open. */
export function openEventStream(res: Response) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // disable proxy buffering (nginx)
  });
  res.flushHeaders();
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);
  return {
    send(event: string, data: unknown) {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      clearInterval(heartbeat);
      if (!res.writableEnded) res.end();
    },
  };
}

/** AbortSignal that fires when the client disconnects before we finish responding. */
export function clientAbortSignal(res: Response) {
  const ctrl = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) ctrl.abort();
  });
  return ctrl.signal;
}
