# DocuMind API reference

Base URL: `/api` (`http://localhost:4000/api` in development; same origin as the app in production).

- **Auth:** a JWT in the `httpOnly` cookie `documind_token` (7 days), set by register/login. API clients may send
  `Authorization: Bearer <token>` instead.
- **Errors:** JSON `{ error, fieldErrors?, requestId? }`. Validation → `400` with `fieldErrors: { field: message }`;
  not signed in → `401`; other users' resources → `404`; conflicts → `409`; too large → `413`; wrong file type → `415`;
  rate limited → `429`; AI unavailable → `503`. Every response carries `X-Request-Id`.
- **Isolation:** every route below except auth and health requires a session, and only ever sees the caller's own data.

## Health

| Method | Route | Notes |
|---|---|---|
| GET | `/api/health` | `{ status, database, processor, ai }`; `503` if the database is down |

## Auth

| Method | Route | Body |
|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` |
| POST | `/api/auth/login` | `{ email, password }` |
| POST | `/api/auth/logout` | – |
| GET | `/api/auth/me` | – |
| PATCH | `/api/auth/me` | `{ name }` |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }` |

Passwords: bcrypt (12 rounds), at least 8 characters with a letter and a number. Register/login: 20 per 15 min.

## Documents

| Method | Route | Notes |
|---|---|---|
| POST | `/api/documents` | `multipart/form-data`, field `file`. PDF/DOCX/PPTX/TXT up to `MAX_UPLOAD_MB`. 100 uploads/hour. Returns `201` with status `UPLOADED` |
| GET | `/api/documents` | `?q=&type=&status=&page=&pageSize=`: name search, filters, pagination |
| GET | `/api/documents/stats` | Counts, storage, 7-day activity, answer accuracy and average response time |
| GET | `/api/documents/:id` | Metadata + summary |
| GET | `/api/documents/:id/file` | The original file (`?download=1` forces download) |
| GET | `/api/documents/:id/pages` | Extracted text per page/slide/section, `?from=1&limit=20` |
| POST | `/api/documents/:id/reprocess` | Retry a `FAILED` document (`202`; `409` if processing or done) |
| DELETE | `/api/documents/:id` | Deletes the document, its chunks and the file |

Status flow: `UPLOADED → PROCESSING → READY | FAILED` (with a readable `error`). Uploads are checked by extension
**and** signature (`%PDF-`, ZIP for DOCX/PPTX, no NUL bytes for TXT), so a renamed file gets `415`.

## Search

`GET /api/search?q=...&documentIds=a,b&limit=10` (max 30, 60 per minute): hybrid semantic + keyword retrieval.
Returns passages with document, page, score and `matchedBy`; `mode` is `hybrid`, or `keyword` (with a `notice`)
when embeddings are unavailable.

## Ask (one-off question)

`POST /api/ask` `{ question, documentIds?, history? }` → **Server-Sent Events** (20 per minute):

| Event | Payload |
|---|---|
| `status` | `rewriting` → `retrieving` → `generating` |
| `sources` | the numbered passages given to the model (`[1]`…`[n]`): document, page, snippet |
| `model` | the Gemini model answering |
| `delta` | answer text as it streams |
| `done` | full answer, `citations` (only sources actually cited), `grounded`, latency, token usage |
| `error` | readable message (overload, quota, ...) |

## Chats

| Method | Route | Notes |
|---|---|---|
| GET | `/api/chats?q=&page=&pageSize=` | Newest activity first; `q` searches titles and message text |
| POST | `/api/chats` | `{ title?, documentIds? }`. `documentIds` limits the documents the chat searches (empty = all) |
| GET | `/api/chats/:id` | Chat + messages; answers carry `sources` and `citations` |
| PATCH | `/api/chats/:id` | `{ title?, documentIds? }` |
| DELETE | `/api/chats/:id` | |
| POST | `/api/chats/:id/messages` | `{ content }` → SSE: the Ask events plus `user_message`, `saved`, `title` (20 per minute) |
| POST | `/api/chats/:id/regenerate` | SSE: replaces the last answer |
| PATCH | `/api/chats/:id/messages/:messageId/feedback` | `{ feedback: "UP" \| "DOWN" \| null }` |
| GET | `/api/chats/:id/export?format=md\|docx` | Transcript with sources |

The last 10 messages are sent as history. Closing the connection stops generation; the partial answer is saved
with `stopped: true`.

## Summaries

| Method | Route | Notes |
|---|---|---|
| POST | `/api/documents/:id/summary` | `{ length: "brief" \| "standard" \| "detailed" }`, regenerate (20 per 10 min) |
| GET | `/api/documents/:id/summary/export?format=md\|docx` | |

The summary is part of `GET /api/documents/:id`: `summaryStatus` (`NONE → PENDING → READY | FAILED`), `summaryError`
and `summary`, which has `title`, `documentType`, `overview`, `keyPoints[]`, `keyFacts[]`, `actionItems[]`, `topics[]`.
Every item has the page numbers it comes from.

## Comparisons

| Method | Route | Notes |
|---|---|---|
| POST | `/api/comparisons` | `{ documentIds: [2–4 READY ids], focus? }` (10 per 10 min) |
| GET | `/api/comparisons?page=&pageSize=` | |
| GET | `/api/comparisons/:id` | `result`: `overview`, `differences[]`, `similarities[]`, `conflicts[]`, `unique[]`, `conclusion`, `documents[]` (A–D) |
| DELETE | `/api/comparisons/:id` | |
| GET | `/api/comparisons/:id/export?format=md\|docx` | |
