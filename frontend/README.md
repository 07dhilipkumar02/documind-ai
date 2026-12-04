# DocuMind AI — web app

Next.js 15 (App Router) frontend. See the [main README](../README.md) for setup and architecture.

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:4000/api
npm install
npm run dev                  # http://localhost:3000
npm test                     # Vitest + Testing Library
npm run lint && npm run typecheck
```

- `src/app/` routes: `(auth)` login/register, `(dashboard)` dashboard, documents, chat, compare, search, history, settings
- `src/components/` UI by feature (chat, answer, viewer, documents, compare, layout, ui)
- `src/lib/` API client, SSE streaming, citation linking, passage location for highlights
- Production build: `Dockerfile` (standalone output), served behind Caddy with the API at `/api`
