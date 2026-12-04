# Deploying DocuMind

The production stack (`docker-compose.prod.yml`) runs everything on one machine: Caddy (HTTPS), the Next.js app,
the API, a background worker, the document processor, PostgreSQL with pgvector and Redis. Only Caddy is exposed.

```
Internet ──443──▶ caddy ──/api/*──▶ api ──▶ postgres, redis, processor, Gemini
                        └──/*─────▶ web           worker ──▶ (same)
```

## Fastest path: Oracle Cloud free tier + one script

Oracle's *Always Free* tier includes an ARM server (up to 4 CPUs / 24 GB RAM) at no cost. With a free
`<your-ip>.sslip.io` address you get HTTPS without buying a domain.

1. **Sign up** at <https://www.oracle.com/cloud/free/>. A card is needed for identity verification only. Your *home
   region* can't be changed later, so pick one close to you.
2. **Create the server:** ☰ → Compute → Instances → **Create instance**.
   - Image: **Canonical Ubuntu 24.04**. Shape: *Change shape* → **Ampere** → `VM.Standard.A1.Flex`,
     **2 OCPU / 12 GB** (anything up to 4 / 24 stays free).
   - Networking: keep "Create new virtual cloud network" with a **public subnet** and **Assign a public IPv4 address**.
   - SSH keys: **Generate a key pair** and **Save private key** (e.g. to `Downloads\ssh-key.key`).
   - Create. If you get "Out of capacity", try another *availability domain* or try again later.
3. **Open ports 80 and 443 in Oracle's cloud firewall:** on the instance page click the **subnet** → **Security** (or
   *Security Lists*) → **Default Security List** → **Add Ingress Rules**: Source CIDR `0.0.0.0/0`, IP protocol TCP,
   destination port range `80,443` → Add.
4. **Connect** from your PC (Windows PowerShell; replace the path and the IP shown on the instance page):
   ```powershell
   icacls "$HOME\Downloads\ssh-key.key" /inheritance:r /grant:r "$($env:USERNAME):(R)"   # ssh refuses keys others can read
   ssh -i "$HOME\Downloads\ssh-key.key" ubuntu@<public-ip>
   ```
5. **Install and start DocuMind** (on the server):
   ```bash
   curl -fsSL https://raw.githubusercontent.com/07dhilipkumar02/documind-ai/main/deploy/setup-server.sh -o setup.sh
   bash setup.sh
   ```
   It installs Docker, opens the server's own firewall, creates `.env` with random secrets (it asks for your Gemini
   key, input hidden), builds and starts everything, and prints your address, e.g. `https://203-0-113-5.sslip.io`.
   The first build takes about 10 minutes. To update later, just run `bash setup.sh` again.

The manual steps below do the same on any server.

## 1. Server

Any Linux VM with Docker works (Hetzner, DigitalOcean, AWS Lightsail/EC2, Azure, GCP...).

- **Size:** 2 vCPU / 4 GB RAM is comfortable; OCR of large scanned PDFs is the heaviest task. Add disk for uploads.
- **Firewall:** open ports **80** and **443** (TCP, plus UDP 443 for HTTP/3). Keep SSH restricted.
- Install Docker Engine with the Compose plugin: <https://docs.docker.com/engine/install/>.

## 2. Domain

Create a DNS **A record** (and AAAA for IPv6) for your domain, e.g. `documind.example.com`, pointing at the server.

## 3. Configure

```bash
git clone <your-repo-url> documind && cd documind
cp .env.production.example .env
```

Edit `.env`:

```ini
SITE_ADDRESS=documind.example.com
PUBLIC_URL=https://documind.example.com
POSTGRES_PASSWORD=<openssl rand -hex 32>
JWT_SECRET=<openssl rand -hex 32>
GEMINI_API_KEY=<your key>
```

`.env` is git-ignored. Never commit it.

## 4. Start

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps        # all services should be healthy
curl https://documind.example.com/api/health
```

On first start, Caddy obtains a Let's Encrypt certificate (DNS must already point at the server) and the API applies
the database migrations. Open the site and create the first account.

> **Trying it locally:** set `SITE_ADDRESS=:80` and `PUBLIC_URL=http://localhost`, then open <http://localhost>.
> The session cookie is `Secure`, which browsers accept on `localhost` but not on plain HTTP elsewhere. For a
> plain-HTTP private network, set `COOKIE_SECURE=false`.

## Operations

| Task | Command (prefix: `docker compose -f docker-compose.prod.yml`) |
|---|---|
| Logs | `logs -f api worker` |
| Update to the latest code | `git pull && ... up -d --build` (migrations run automatically) |
| More processing throughput | `up -d --scale worker=3` and/or raise `WORKER_CONCURRENCY` |
| Rebuild all search indexes | `exec api node dist/scripts/reindex.js --all` |
| Database shell | `exec postgres psql -U documind` |
| Stop | `down` (data is kept in volumes) |

### Backups

Data lives in Docker volumes: `pgdata` (database) and `uploads` (original files). Back up both:

```bash
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U documind -Fc documind > documind-$(date +%F).dump
docker run --rm -v documind_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tgz -C /data .
```

Restore with `pg_restore -U documind -d documind --clean` (inside the postgres container) and by extracting the
archive back into the `documind_uploads` volume.

## Notes

- **Gemini quotas:** free-tier keys have low per-minute and per-day limits. When the first model in
  `GEMINI_CHAT_MODELS` hits its quota (HTTP 429), answers fail over to the next model automatically; summaries retry
  later. Use a paid key for real workloads.
- **Secrets:** rotate `JWT_SECRET` to sign everyone out. `POSTGRES_PASSWORD` only takes effect when the database
  volume is first created.
- **Scaling further:** the API and worker are stateless apart from the `uploads` volume. To run on several hosts,
  move uploads to shared storage (e.g. S3-compatible, see `backend/src/lib/storage.ts`) and use managed
  Postgres (with pgvector) and Redis.
- **Images:** all app containers run as non-root users; the API image contains only production dependencies.
