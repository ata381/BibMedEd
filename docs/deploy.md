# Self-Hosting Guide

Use the [browser workspace](https://ata381.github.io/BibMedEd/demo/import/) to review exported references without installing anything. For a live search across databases or a server project for one trusted team, install the full application with Git and Docker Compose.

!!! warning "Before starting the full stack"
    The writable API has no built-in sign-in or project permissions. The Compose files publish ports without specifying a host address. [Docker normally binds these ports to all host interfaces](https://docs.docker.com/engine/network/port-publishing/). Opening a localhost URL in your browser does not restrict who else can connect. Use a private development machine and check the [security model](#security-model) first.

## Quick Start

Install [Git](https://git-scm.com/downloads) and [Docker with Compose](https://docs.docker.com/compose/install/). Start Docker, then run the following commands in a terminal.

```bash
git clone https://github.com/ata381/BibMedEd
cd BibMedEd/bibmeded
docker compose up
```

Open [localhost:3000](http://localhost:3000) when the services are ready. The interactive API reference is at [localhost:8000/docs](http://localhost:8000/docs). The default command loads the development override. For an editable example, choose **Explore sample project**.

| Service | Port | Description |
|---------|------|-------------|
| Frontend | `localhost:3000` | Next.js web interface |
| API | `localhost:8000` | FastAPI backend |
| Worker | — | Celery task processor |
| PostgreSQL | `localhost:5432` | Database |
| Redis | `localhost:6379` | Message broker + cache |

The database schema is created automatically on first startup.

## Security model

Anyone who can reach the writable API can read, alter, export or delete every project on that instance. Reviewer labels record decisions but do not authenticate a person. Keep unrelated teams on separate installations.

For local use, check the host's network exposure before importing real material. To restrict published ports to the host, replace each port mapping in your local Compose configuration with a loopback binding, for example `127.0.0.1:8000:8000`. Apply this to all four published ports. Use `docker compose config` to check the effective configuration locally and avoid sharing its output because it can contain credentials.

## Private team hosting

The operator is responsible for access, updates, backups and recovery. For help running a private instance, see [managed hosting and urgent deployment enquiries](hosting.md). Joining the waitlist does not provision a server.

- Use a separate deployment, database, broker, secrets and backups for each trusted team. Replace the development credentials. Keep PostgreSQL, Redis and the worker private.
- Put the application behind an authenticated HTTPS gateway or a controlled private network. Protect the frontend **and** every API route, including downloads, API documentation and WebSockets. Prevent direct access that could bypass the gateway. Everyone admitted to one writable installation can access all its projects.
- Build the frontend with a browser-reachable `NEXT_PUBLIC_API_URL`. The default `http://localhost:8000` refers to each visitor's computer. For a single public origin, set this build argument to the origin and route `/api/` to FastAPI behind the same access checks. Verify the browser calls the intended API. Runtime variables alone cannot change a compiled bundle.
- Use the compiled frontend, apply database migrations, monitor the worker and test a database restore before relying on the installation. Verify signed-out users cannot open a project or download a report.
- Explain backup coverage. Browser review notes live in the user's downloaded `.bibmeded` file. Backing up the server database does not preserve those files.

## Render Blueprints

The two configurations serve different purposes.

| File | Intended use | Limits |
| --- | --- | --- |
| [`render.yaml`](https://github.com/ata381/BibMedEd/blob/master/render.yaml) | Historical full-stack example | Unverified. The requested free worker is unavailable. Free PostgreSQL expires after 30 days. The browser API address still needs verification. |
| [`deploy/render-demo.yaml`](https://github.com/ata381/BibMedEd/blob/master/deploy/render-demo.yaml) | Disposable read-only example | Two web services with synthetic data. Never connect this demo to a research database. |

See [Render's free instance limits](https://render.com/docs/free). Its [Blueprint specification](https://render.com/docs/blueprint-spec) defines the referenced service host as a private network name. Follow [issue #93](https://github.com/ata381/BibMedEd/issues/93) for browser connectivity. Review [queue persistence and eviction](https://render.com/docs/key-value) before running Celery on a managed Redis-compatible service.

## Optional abstract extraction on a private host

The API can ask a local model for study status, methods, participants,
outcomes, findings and the authors’ conclusion. A reviewer decides what to accept. This route never
writes to a project, runs a search or queues a job. **Disabled by default.**
Public demos, GitHub Pages and ordinary analysis need no model or token.

### Before enabling the service

- Run the API and the model on the same host, or in the same network namespace.
  The model must provide a local Chat Completions endpoint with strict JSON
  schema output. Use a text-only model with tools, retrieval, remote forwarding,
  request logging and history disabled. Configure it to reject overlong inputs
  instead of truncating them. Test with synthetic abstracts first.
- Keep the API private. An authenticated, same-origin reverse proxy decides
  which reviewers have permission to request extraction. Only the proxy and
  API hold the extraction credential. This does not add project logins or
  change the access model of other routes.
- Confirm processing location, retention, cost and permitted data with the
  operator. Tell reviewers how abstracts are handled and get consent for
  their selection. Verify imported notes stay out of public fields. A private
  note already mislabeled as an abstract cannot be detected by the API.

### Settings

Supply secrets to the API process at runtime. Keep tokens out of image
builds and public frontend variables. The default Compose stack leaves
extraction off. A model in another container is outside the API container's
loopback interface unless the two share a network namespace.

| API setting | Meaning |
| --- | --- |
| `BIBMEDED_EXTRACTION_ENABLED` | Set to `true` only for an authorized installation. Read-only mode takes precedence. |
| `BIBMEDED_EXTRACTION_ORIGIN` | Exact browser origin, e.g. `https://review.example.org`. No path, trailing slash or wildcard. HTTP is accepted only for local development. |
| `BIBMEDED_EXTRACTION_TOKEN` | Dedicated random bearer secret shared with the proxy. Use at least 32 random bytes encoded as hex or URL-safe base64. Keep it out of the frontend, version control and logs. |
| `BIBMEDED_EXTRACTION_MODEL_URL` | Full loopback URL, e.g. `http://127.0.0.1:8080/v1/chat/completions`. Only literal `127.0.0.1` and `[::1]` are allowed. |
| `BIBMEDED_EXTRACTION_MODEL` | Model name served by the local endpoint. |
| `BIBMEDED_EXTRACTION_MAX_UNITS` | Maximum UTF-16 code units per abstract, default 100,000. Lower this to a tested limit for your model. |
| `BIBMEDED_EXTRACTION_PER_MINUTE` | Default 30 calls in a rolling minute per API worker. One active inference per worker. Restarting clears the counter. Apply a shared quota at the proxy for multiple workers. |

Use the compatible review workspace with `NEXT_PUBLIC_AI_EXTRACTION=true` at
frontend build time only after the backend is ready. This public flag only
controls visibility. The browser sends the request to its own origin even
when the main API uses a different base URL. Keep the Pages build flag unset.

The supplied frontend Dockerfile exposes only `NEXT_PUBLIC_API_URL` as a
public API build argument. The default Compose configuration does not pass
the extraction settings to the API. Editing `.env` alone cannot enable both
parts of this feature. Keep the bearer credential out of all frontend builds.

### Same-origin proxy example

For an existing private HTTPS site, add a dedicated location to the nginx
server that serves the workspace. The password file contains only permitted
reviewers. Keep the rest of the site behind its existing access controls.
The included secret file is managed separately and contains one directive
of the form `proxy_set_header Authorization "Bearer REPLACE_WITH_YOUR_SECRET";`.
Restrict its permissions. Avoid logging request data, credentials, query
strings or model responses in the proxy, application server or monitoring.

```nginx
# In the http context
limit_req_zone $binary_remote_addr zone=abstracts:10m rate=30r/m;

# Inside the existing HTTPS server
location = /api/extractions {
    auth_basic "Evidence review";
    auth_basic_user_file /etc/nginx/extraction-reviewers;
    limit_req zone=abstracts burst=5 nodelay;
    limit_req_status 429;
    client_max_body_size 640k;
    client_body_buffer_size 640k;
    access_log off;
    proxy_cache off;
    proxy_buffering off;
    proxy_next_upstream off;
    proxy_read_timeout 85s;
    proxy_set_header Cookie "";
    proxy_set_header Referer "";
    include /etc/nginx/private/extraction-token.conf;
    proxy_pass http://127.0.0.1:8000;
}
```

Preserve the browser's actual Origin header. Check the [nginx authentication](https://nginx.org/en/docs/http/ngx_http_auth_basic_module.html),
[proxy](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) and
[request limit](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html)
directives against your configuration. Keep access logs disabled or scrubbed
on the upstream server too.

### Wire format and checks

`POST /api/extractions` accepts UTF-8 `application/json` with exactly two
fields. For example, submit one synthetic source copy.

```json
{"recordId":"1.1","abstract":"Forty residents completed a survey."}
```

The response echoes the caller's source copy ID. Only the abstract goes
into the model prompt. An example response follows.

```json
{"recordId":"1.1","suggestions":[{"field":"methods","value":"survey","passage":"Forty residents completed a survey."}]}
```

The ID uses a source number from 1 to 50 and an entry number from 1 to
10,000. It has no authorization role. The API accepts at most ten suggestions per paper.
These include one each for `methods`, `population` and `conclusion`, up to three
`outcome` entries with timing, up to three `finding` entries and one study status
(`planned` or `reported`). The status field identifies the classification and
its value contains the source sentence. Conflicting status labels are dropped.
A valid `planned` marker suppresses findings and conclusions even if it arrives last.
Each passage must match the abstract exactly within 1,000 UTF-16 units.
Values must occur verbatim inside their supporting passages. Findings, status
and conclusions retain the complete selected passage to preserve context. A matching
excerpt can still omit context or be classified incorrectly. Check every
suggestion against the paper. An empty list is a valid result.

Expect 404 when disabled, 401 for missing credentials, 403 for read-only
or origin restrictions, 400 or 422 for invalid input, 429 for worker limits,
and 502 or 504 on provider failure or timeout. Model replies over 128 KiB
are rejected. There are no automatic retries. Disable the API flag and
restart the API to withdraw access.

## Public read-only demo

[Open the interactive sample on GitHub Pages](https://ata381.github.io/BibMedEd/demo/projects/1/results/). GitHub Actions builds the sample from BibMedEd's synthetic data and publishes the screens, analysis results, and exports alongside these docs.

To run a copy with the read-only backend, use the instructions below.

Set `BIBMEDED_READ_ONLY=true` on a separate demo instance containing only synthetic data. Visitors can read every project in that database. They can still edit a browser review locally.

When the flag is on:

- **Every non-`GET`/`HEAD`/`OPTIONS` request is rejected with `403`** and `{"detail": "...read-only public demo...", "read_only": true}`. This is enforced by a middleware that runs before routing, so it also covers endpoints added in future releases and paths that don't exist. WebSocket connections are closed with code `1008`. Blocked today: creating, renaming, or deleting projects; creating the sample project; triggering searches; bulk or single exclusion; and running analyses.
- **No outbound API calls can be triggered.** Searches (PubMed, OpenAlex, CrossRef, Semantic Scholar, Lens.org, Europe PMC) and iCite enrichment only ever run inside a Celery task dispatched by `POST /search`, which is blocked. A read-only deploy therefore needs **no Redis and no worker**, and `/api/ready` reports `"redis": "skipped"`.
- **The database refuses writes from requests, as a second line of defence.** Request sessions use a separate engine whose connections the database itself holds read-only: Postgres connections start with `default_transaction_read_only=on` (merged with any `?options=` already in `BIBMEDED_DATABASE_URL`), and SQLite connections run `PRAGMA query_only = ON`. The setting is re-applied every time a connection is taken from the pool, and startup fails unless a probe (`SHOW transaction_read_only` = `on`, or `PRAGMA query_only` = `1`) confirms the guard is active. Any write path (ORM flush, Core `insert`/`update`/`delete`, `Query.update`, raw SQL, bulk helpers) fails; ORM flushes are reported as `403`, other paths as a logged `500`. Other database backends are refused outright. The startup seeder uses the normal, writable engine. `GET /search/{query_id}` still reports a stale running search as `failed`, but no longer persists that change.
- **The bundled sample project is seeded on startup** (if missing), and all six analyses are precomputed so the dashboard has data even though `POST /analysis/{type}` is blocked. Seeding is idempotent and fails the startup loudly if the database is unreachable.
- **All exports keep working** (CSV, RIS, Web of Science plain text, JSON, PRISMA SVG, methodology log, bundle zip) because they are `GET` downloads.
- `GET /api/config` returns `{"read_only": true}`; the web UI uses it to show a "Read-only demo" banner and hide or disable create, delete, search, exclusion and analysis-run controls. If the endpoint can't be reached, the UI assumes read-only.
- Startup logs `BibMedEd mode: read_only=<true|false>` and warns about any `BIBMEDED_*` environment variable that matches no setting (for example `BIBMEDED_READONLY`).

### Run the demo locally

One command, no Postgres, Redis or worker:

```bash
cd bibmeded
docker compose -f docker-compose.demo.yml up --build
```

Open <http://localhost:3100> (API docs at <http://localhost:8100/docs>). The API seeds the bundled synthetic sample into a disposable SQLite file inside the container on every start. The ports differ from the main `docker-compose.yml`, so both stacks can run side by side. Stop and discard everything with `docker compose -f docker-compose.demo.yml down -v`.

### Host a read-only demo on Render

`deploy/render-demo.yaml` is a separate Blueprint (the root `render.yaml` is for self-hosting and does not create demo services). It defines two free web services and no database, Redis or worker.

1. In the Render dashboard choose **New → Blueprint**, select your fork of the repository, and set **Blueprint Path** to `deploy/render-demo.yaml`.
2. Apply it. If Render gives the services URLs other than `https://bibmeded-demo-api.onrender.com` and `https://bibmeded-demo-frontend.onrender.com` (a taken name gets a suffix), edit the two literal URLs in the file (`BIBMEDED_CORS_ORIGINS` and `NEXT_PUBLIC_API_URL`) and redeploy. The API URL is baked into the frontend at build time, so changing it needs a rebuild.
3. Run the smoke check from the deploy checklist below.

Free web services sleep when idle, so the first visit after a quiet period waits roughly a minute for a cold start, and the demo data is rebuilt each time. The data is the bundled synthetic sample, not real research data. SQLite needs no `SELECT`-only role because the file is disposable and rebuilt on boot.

**Deploy checklist**

1. Smoke-check every deploy: `curl -fsS https://<demo-api>/api/config` must print `{"read_only":true}`, and `curl -s -o /dev/null -w '%{http_code}' -X POST https://<demo-api>/api/projects` must print `403`. Fail the deploy otherwise.
2. Optionally deny non-`GET`/`HEAD`/`OPTIONS` methods at the proxy too, so a misconfigured app is still protected. For example, in nginx: `limit_except GET HEAD OPTIONS { deny all; }`; in Caddy: `@write not method GET HEAD OPTIONS` followed by `respond @write 403`.
3. Add a per-IP rate limit at the proxy (see below).

Run the demo against its **own database** — never point a read-only instance at a database that holds real projects, since every project in it becomes publicly readable.

!!! warning "Residual risks"
    Read-only mode stops mutation and outbound calls; it does not make a public instance hardened.

    - **Denial of service.** Every read still hits the database, and `/export/bundle` builds a zip in memory. Put a reverse proxy or CDN in front with a per-IP rate limit (for example nginx `limit_req zone=bibmeded burst=20` at around 5 requests/second, or Caddy's `rate_limit`, or Cloudflare rate-limiting rules), plus request-size and timeout limits.
    - **Public demo limits.** Apply rate limits to public routes at the proxy. The optional private extraction endpoint has its own per-worker quota, which does not protect public routes.
    - **Everything in the database is public.** Only seed demo data.
    - **Interactive API docs remain available** at `/docs`. "Try it out" on a write endpoint just returns `403`, but you can hide the docs at the proxy if you prefer.
    - **Configuration mistakes.** The flag defaults to `false`; if the environment variable is missing the instance is fully writable. A misspelled `BIBMEDED_*` name is logged as a warning at startup, but the deploy smoke check above is the real safeguard.
    - **The database guard can be lifted by SQL that asks for it.** A statement such as `SET TRANSACTION READ WRITE` or `PRAGMA query_only = OFF` would undo the guard for its connection until that connection goes back to the pool, when it is re-applied. BibMedEd never issues one, and no endpoint accepts SQL, but for a stronger boundary give the demo API a database role with only `SELECT` privileges (seed with a separate writable role first).

## Configuration

Copy `.env.example` to `.env` to customize:

```bash
cp .env.example .env
```

| Variable | Default | Description |
|----------|---------|-------------|
| `BIBMEDED_PUBMED_API_KEY` | *(empty)* | Optional. Register free at [NCBI](https://www.ncbi.nlm.nih.gov/account/). With a key, PubMed requests run at 10 req/s; without one, at 3 req/s |
| `BIBMEDED_NCBI_EMAIL` | *(empty)* | Optional contact email sent to NCBI on every PubMed search/fetch request. Requests identify the tool as `bibmeded`; blank email and API-key values are omitted. |
| `BIBMEDED_PUBMED_RATE_LIMIT` | *(empty)* | Optional. PubMed requests per second. Empty means 10 with a key and 3 without. A value here must be a positive finite number, always wins and is not capped, so stay within NCBI's limits |
| `BIBMEDED_OPENALEX_EMAIL` | *(empty)* | Optional. Sent to OpenAlex as `mailto=` |
| `BIBMEDED_CROSSREF_EMAIL` | *(empty)* | Optional. Sent to CrossRef as `mailto=` |
| `BIBMEDED_SEMANTIC_SCHOLAR_API_KEY` | *(empty)* | Optional. Semantic Scholar keyed tier (1 req/s sustained) |
| `BIBMEDED_LENS_API_KEY` | *(empty)* | Required only for Lens.org searches. Scholarly API bearer token |
| `BIBMEDED_READ_ONLY` | `false` | Public demo mode — see [Public read-only demo](#public-read-only-demo) |
| `POSTGRES_USER` | `bibmeded` | Database username |
| `POSTGRES_PASSWORD` | `bibmeded` | Database password |
| `POSTGRES_DB` | `bibmeded` | Database name |

Local development can start without an `.env` file. Replace the default credentials before a team deployment. `docker-compose.yml` passes the `BIBMEDED_*` source settings above into both the `api` and `worker` containers; `BIBMEDED_READ_ONLY` goes to the `api` only. PubMed workers use a shared Redis budget per NCBI API key, with one shared bucket for searches without a key. Search and fetch requests both draw from that budget, regardless of worker concurrency. Configure all workers sharing a key to use the same Redis and rate. Redis failure stops outbound PubMed requests rather than reverting to independent limits. The methodology step and export record the rate and shared scope. Standalone CLI searches keep local pacing and must be coordinated separately with other tools using the same key or network.

## Stopping

```bash
docker compose down
```

## Resetting the Database

**This permanently deletes the PostgreSQL data volume.** Back up the database first. For a disposable development instance, run the following commands.

```bash
docker compose down -v
docker compose up
```

## Development Setup

For contributors, the `docker-compose.override.yml` file automatically enables:

- Hot-reload on Python file changes
- Source code volume mounts

To test the compiled app locally without loading the development override, specify the base file explicitly. The published ports and development credentials still need attention before any network deployment.

```bash
docker compose -f docker-compose.yml up --build
```

## Health Check

Verify the API is running:

```bash
curl http://localhost:8000/api/health
# {"status": "ok"}
```

## Liveness and readiness probes

For Docker / Kubernetes / Render and any orchestrator that needs a deep healthcheck, BibMedEd exposes two split probes:

- **`GET /api/live`** — liveness. Returns `{"status": "alive"}` with no I/O. Suitable for the docker-compose `healthcheck.test` on the `api` service and the Kubernetes `livenessProbe`. Never fails as long as the process is up.
- **`GET /api/ready`** — readiness. Pings Postgres (`SELECT 1`) and Redis (`PING`). Returns `200 {"status":"ready","checks":{"db":"ok","redis":"ok"}}` when both are reachable, `503 {"status":"not_ready","checks":{...}}` otherwise. Use as the Kubernetes `readinessProbe` or the load balancer healthcheck.

Example docker-compose snippet:

```yaml
services:
  api:
    healthcheck:
      test: ["CMD", "curl", "-fsS", "http://localhost:8000/api/live"]
      interval: 30s
      timeout: 5s
      retries: 3
```

Use the `X-Request-ID` response header when reporting an API problem. Extraction requests always receive a new identifier. Other routes may reuse a valid client-supplied identifier.
