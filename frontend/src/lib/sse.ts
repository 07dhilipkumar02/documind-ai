import { API_URL, ApiError, toApiError } from "./api";

/**
 * POSTs JSON and reads a Server-Sent Events response, calling onEvent for each event.
 * (EventSource only supports GET.) An `error` event from the server is thrown as ApiError.
 */
export async function postEventStream(
  path: string,
  body: unknown,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal
) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, "Cannot reach the server. Is the backend running?");
  }

  // Validation / auth / not-found / rate-limit errors arrive as JSON before streaming starts
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw toApiError(path, res.status, data);
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let event = "message";
      let data = "";
      for (const line of raw.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (!data) continue; // heartbeat comment
      const payload = JSON.parse(data);
      if (event === "error") throw new ApiError(500, payload.message ?? "Something went wrong");
      onEvent(event, payload);
    }
  }
}
