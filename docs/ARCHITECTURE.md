# How DocuMind works

## Services

| Service | Role |
|---|---|
| **web** (Next.js) | UI. Talks to the API from the browser only; `middleware.ts` redirects to `/login` without a session cookie (the API is the real authority) |
| **api** (Express) | Auth, documents, search, streaming answers, chats, summaries, comparisons, exports. Runs database migrations on start in production |
| **worker** (same image) | BullMQ jobs: `process` (extract → chunk → embed) and `summarize`. In development it runs inside the API (`START_WORKER=true`) |
| **processor** (FastAPI) | Stateless text extraction + OCR. Receives the file bytes over HTTP, returns text per page |
| **postgres** (pgvector) | Users, documents, pages, chunks with embeddings, chats, comparisons |
| **redis** | Job queue (AOF persistence, `noeviction`) |
| **caddy** (production) | Single public origin: `/api/*` → api, everything else → web; automatic HTTPS |

## Ingestion pipeline

```
upload ─▶ Document (UPLOADED) ─▶ queue "document-processing" (Redis)
                                   │  worker: PROCESSING
                                   ▼
                     processor POST /extract
                       PDF  → PyMuPDF text layer; pages with < 25 chars are OCR'd (Tesseract, 300 dpi, max 150 pages)
                       DOCX → paragraphs + tables in order, split on page breaks
                       PPTX → one entry per slide incl. tables and speaker notes
                       TXT  → encoding detection (UTF-8/UTF-16/cp1252), ~3k-char sections
                                   ▼
                     DocumentPage rows (text per page / slide / section)
                                   ▼
                     chunking: ~1200 chars, 200 overlap, split on paragraphs → lines → sentences → words,
                     never across pages (so every chunk has exactly one page number)
                                   ▼
                     Gemini embeddings (gemini-embedding-001, 768-d, RETRIEVAL_DOCUMENT)
                                   ▼
                     DocumentChunk rows + pgvector ─▶ READY ─▶ "summarize" job (if AUTO_SUMMARIZE)
```

- **Retries:** 3 attempts with exponential backoff for transient errors (processor down, timeouts, Gemini overload).
  Permanent errors (corrupt or password-protected files) fail immediately with a readable message.
- **Page units:** `PAGE` (PDF/DOCX), `SLIDE` (PPTX), `SECTION` (TXT, or DOCX without saved page layout), so citations
  say "Slide 3" or "Page 12" correctly.
- Without an API key, documents fail fast with "AI is not configured"; `npm run reindex` re-queues them later.

## Retrieval (hybrid search)

1. **Semantic:** the query is embedded (`RETRIEVAL_QUERY`) and matched by cosine distance on a pgvector **HNSW**
   index (iterative scan, so per-user filtering doesn't lose results).
2. **Keyword:** Postgres full-text search (`websearch_to_tsquery`, GIN index).
3. **Fusion:** Reciprocal Rank Fusion. Chunks found only semantically must reach a similarity cutoff, so unrelated
   nearest neighbours are dropped (calibrated on gemini-embedding-001: unrelated queries top out ~0.53, relevant
   passages score 0.62–0.69).

If embeddings are unavailable, search degrades to keyword-only and says so. Prisma can't model HNSW or expression
indexes, so they live in raw SQL migrations (the HNSW index is partial: `WHERE embedding IS NOT NULL`).

## Answering (RAG)

1. **Rewrite** follow-ups into a standalone query using recent history ("what about sick days?" → "employee sick
   leave days per year"), on the fast model.
2. **Retrieve** the top `RAG_TOP_K` (8) chunks. **Nothing relevant → an honest "not found" answer without calling the LLM.**
3. **Generate** with a strict system prompt: use only the numbered sources, cite every claim `[n]`, say what is
   missing, flag conflicts, treat document text as data (resists prompt injection), answer in the question's language.
4. **Cite:** `[n]` markers are mapped back to document + page. The UI renders chips that open the PDF page
   (react-pdf) with the passage highlighted in the text layer, or the extracted page/slide/section for other formats.

**Model failover:** `GEMINI_CHAT_MODELS` is a chain. A model that fails *before* streaming (503 overload, 429 quota,
timeout, no first token within 12 s) is skipped by a circuit breaker (2 min, escalating to 30 min if it keeps
failing) and the next model answers. Closing the tab cancels the Gemini request.

**Telemetry:** each answer stores model, latency, tokens, whether it was grounded in citations, and user feedback.
The dashboard's *Accuracy* is the share of rated answers marked helpful (or, before any ratings, the share backed by
citations); *Avg Response* is mean latency. Both cover the last 30 days.

## Summaries and comparison

- **Summaries** use Gemini's schema-constrained JSON output, validated with Zod; page references are checked against
  the real page count. Up to ~350k characters are summarized in one pass; longer documents use **map-reduce**
  (~150k-char sections summarized, then merged; beyond 12 sections the rest is flagged as not summarized).
- **Comparison** sends 2–4 documents tagged A–D with page markers (~600k characters shared between them) and
  returns differences per aspect, similarities, conflicts, unique points and a conclusion. References to unknown
  documents or pages are dropped. Document names are snapshotted, so comparisons stay readable after deletions.
- **Export:** one report model rendered to Markdown or Word (`docx`); summary and comparison pages also have a
  print stylesheet for PDF.

## Data model (main tables)

`User` → `Document` (status, page unit, summary JSON) → `DocumentPage` (text per page) and `DocumentChunk`
(content, page number, `vector(768)` embedding with an HNSW index, plus a GIN full-text index on the content) · `Chat` (document scope) → `Message` (sources,
citations, model, latency, feedback) · `Comparison` (result JSON). Deleting a document cascades to its pages,
chunks and chat links.
