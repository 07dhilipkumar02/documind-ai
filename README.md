# DocuMind AI — AI-Powered Document Intelligence Agent

**Upload • Analyze • Chat • Discover.** Upload PDFs, Word files, slide decks and text files, then ask questions in
plain language and get answers with **clickable citations to the exact page**, plus automatic summaries,
side-by-side document comparison and Word/Markdown/PDF export.

Built as a full RAG (Retrieval-Augmented Generation) system: OCR for scanned files, hybrid semantic + keyword search
on PostgreSQL/pgvector, streaming answers from Google Gemini with model failover, and a production Docker setup.

![Chat with citations and the source PDF highlighted](docs/screenshots/viewer.png)

| Dashboard | AI summary |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Summary](docs/screenshots/summary.png) |

## Features

- **Upload & extract**: PDF, DOCX, PPTX and TXT up to 25 MB. Scanned pages are OCR'd automatically (Tesseract).
  Files are checked by signature, not just extension.
- **Chat with your documents**: streaming answers grounded only in your files. Every claim is cited as `[n]`, and
  clicking a citation opens the **original PDF page with the passage highlighted**. Follow-up questions,
  per-chat document scope, stop/regenerate, 👍/👎 feedback, chat search and history.
- **Honest "not found"**: when nothing relevant is retrieved, it says so without calling the LLM.
- **Hybrid search**: pgvector HNSW semantic search fused with Postgres full-text search (Reciprocal Rank Fusion).
- **Summaries**: generated in the background for every document: overview, key points, key facts,
  action items and topics, each linked to its page. Brief, standard or detailed.
- **Compare 2–4 documents**: differences table per aspect, similarities, conflicts and points unique to each document.
- **Export**: summaries, comparisons and chat transcripts as Word (.docx) or Markdown, or print to PDF.
- **Dashboard**: documents, questions, answer accuracy, average response time and weekly activity.
- **Secure by default**: httpOnly session cookie, bcrypt, per-user data isolation, rate limits, prompt-injection-resistant
  prompts, security headers, non-root containers.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Recharts, react-pdf |
| Backend API | Node.js, Express 5, TypeScript, Zod, Prisma, JWT, Multer |
| Background jobs | BullMQ on Redis (extraction, embeddings, summaries) |
| Document processor | Python, FastAPI, PyMuPDF, python-docx, python-pptx, Tesseract OCR |
| Database | PostgreSQL 17 + pgvector (HNSW index) + full-text search |
| AI | Google Gemini (chat models with failover, `gemini-embedding-001` embeddings, structured JSON output) |
| Deployment | Docker Compose, Caddy (reverse proxy + automatic HTTPS), GitHub Actions CI |

## Architecture

```mermaid
flowchart LR
  U((Browser)) -->|HTTPS| C[Caddy]
  C -->|/*| W[Next.js web]
  C -->|/api/*| A[Express API]
  A --> P[(PostgreSQL + pgvector)]
  A -->|jobs| R[(Redis / BullMQ)]
  R --> K[Worker]
  K -->|file| X[Processor<br/>FastAPI + Tesseract]
  K --> P
  A -->|answers, embeddings| G[Google Gemini]
  K -->|embeddings, summaries| G
```

**Ingestion:** upload → queue → text extraction/OCR per page → ~1200-char chunks (overlapping, never crossing a page)
→ Gemini embeddings → pgvector. **Question:** rewrite follow-ups → hybrid retrieval → Gemini answers from numbered
sources only → citations mapped back to document + page. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start (Docker, full stack)

Requirements: Docker with Compose, and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
cp .env.production.example .env
# edit .env: SITE_ADDRESS=:80, PUBLIC_URL=http://localhost, and set POSTGRES_PASSWORD, JWT_SECRET, GEMINI_API_KEY
docker compose -f docker-compose.prod.yml up -d --build
```

Open **http://localhost** and create an account. The database is migrated automatically on start.
To put it on the internet with HTTPS, see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

## Local development

Requirements: Node.js 26 (the version the Docker images and CI use), Docker, a Gemini API key.

```bash
# 1. Postgres (:5435), Redis (:6379) and the document processor (:8000)
docker compose up -d --build

# 2. Backend API on :4000
cd backend
cp .env.example .env        # set JWT_SECRET (32+ chars) and GEMINI_API_KEY
npm install
npx prisma migrate dev      # creates the tables and the pgvector extension
npm run dev                 # also runs the background worker (START_WORKER=true)

# 3. Frontend on :3000
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. API health: http://localhost:4000/api/health.

<details>
<summary>Running the processor without Docker</summary>

Install [Tesseract](https://github.com/tesseract-ocr/tesseract), then:

```bash
cd processor
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
</details>

Useful scripts (in `backend/`): `npm run reindex` re-queues failed documents (`-- --all` rebuilds every index, e.g. after
changing `CHUNK_SIZE` or the embedding model); `npm run ai:models` lists the Gemini models your key can use.

## Configuration

Backend settings live in `backend/.env` (see [`backend/.env.example`](backend/.env.example)); production uses the root
`.env` (see [`.env.production.example`](.env.production.example)). The important ones:

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | – | Required for embeddings, answers and summaries |
| `JWT_SECRET` | – | Session signing key, 32+ characters |
| `GEMINI_CHAT_MODELS` | `gemini-3.8-flash,gemini-3.5-flash-lite` | Answer models, tried in order on overload/quota/timeouts |
| `GEMINI_FAST_MODEL` | `gemini-3.5-flash-lite` | Helper steps: follow-up rewriting, chat titles |
| `GEMINI_EMBED_MODEL` | `gemini-embedding-001` | Embedding model (768 dimensions) |
| `MAX_UPLOAD_MB` | `25` | Upload size limit |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `1200` / `200` | Chunking, in characters |
| `RAG_TOP_K` / `RAG_MIN_SIMILARITY` | `8` / `0.55` | Passages per answer, relevance cutoff |
| `AUTO_SUMMARIZE` | `true` | Summarize each document after processing |
| `START_WORKER` / `WORKER_CONCURRENCY` | `true` / `2` | Run the worker inside the API (dev) and its parallelism |
| `OCR_LANG` (processor) | `eng` | Tesseract languages, e.g. `eng+deu` |

## Testing

```bash
cd backend && npm test        # 82 unit + API integration tests (Vitest, Supertest, real Postgres)
cd frontend && npm test       # 21 tests (Vitest, Testing Library); also npm run lint / typecheck
cd processor && docker build --target test -t documind-processor-test . && docker run --rm documind-processor-test   # 21 pytest tests
```

Backend tests use a separate `documind_test` database (created and migrated automatically; override with
`TEST_DATABASE_URL`) and mock Gemini, Redis and the processor, so they need no API key. GitHub Actions runs all
three suites plus a production image build on every push and pull request ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

> Windows: if Smart App Control blocks Rollup's native binary, the `rollup` → `@rollup/wasm-node` override in
> `package.json` already handles it (delete `node_modules` and reinstall if it was installed before).

## API

REST + Server-Sent Events under `/api`, documented in **[docs/API.md](docs/API.md)**: auth, documents, search,
ask, chats, summaries, comparisons and exports.

## Project structure

```
├── frontend/            Next.js app: app/ (routes), components/, hooks/, lib/ (API client, SSE, citations)
├── backend/             Express API + worker
│   ├── prisma/          schema and migrations (incl. raw SQL for HNSW and full-text indexes)
│   ├── src/routes|controllers|services|middleware|lib|workers
│   └── test/            unit/ and integration/ tests
├── processor/           FastAPI text extraction + OCR service, with tests/
├── deploy/Caddyfile     reverse proxy config
├── docker-compose.yml       development infrastructure
├── docker-compose.prod.yml  full production stack
└── docs/                architecture, API, deployment, screenshots
```

## Error handling and security

- Consistent JSON errors (`400` validation with `fieldErrors`, `401`, `404`, `409`, `413`, `415`, `429`, `503`); unexpected
  errors return a generic message plus a `requestId` that matches the server log and the `X-Request-Id` header.
- Users can only reach their own documents, chats and comparisons (others' IDs return 404).
- Rate limits on auth, uploads, questions, summaries and comparisons.
- Document text is treated as data in every prompt, so instructions hidden in a document are ignored.
- Graceful shutdown: in-flight requests and jobs finish; failed jobs retry with backoff; Gemini overloads fail over to
  the next model.

## Development phases

| Phase | Work | Status |
|---|---|---|
| 1 | Project setup, folder structure and dashboard UI | ✅ |
| 2 | Authentication and PostgreSQL database | ✅ |
| 3 | Document upload and storage | ✅ |
| 4 | Python document extraction and OCR | ✅ |
| 5 | Chunking and embeddings | ✅ |
| 6 | RAG pipeline with Gemini | ✅ |
| 7 | Document chat with citations | ✅ |
| 8 | Summarization and document comparison | ✅ |
| 9 | Testing and error handling | ✅ |
| 10 | Docker, deployment and GitHub README | ✅ |
