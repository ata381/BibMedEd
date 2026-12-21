<p align="center">
  <h1 align="center">BibMedEd</h1>
  <p align="center"><strong>Open-Source Bibliometric Analysis Platform for Medical Education</strong></p>
</p>

<p align="center">
  <a href="https://github.com/ata381/BibMedEd/actions/workflows/ci.yml"><img src="https://github.com/ata381/BibMedEd/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://pypi.org/project/bibmeded/"><img src="https://img.shields.io/pypi/v/bibmeded.svg" alt="PyPI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://python.org"><img src="https://img.shields.io/badge/Python-3.12+-green.svg" alt="Python 3.12+"></a>
  <a href="https://docs.docker.com/compose/"><img src="https://img.shields.io/badge/Docker-Compose-2496ED.svg" alt="Docker"></a>
  <a href="https://ata381.github.io/BibMedEd/"><img src="https://img.shields.io/badge/Docs-MkDocs-526CFE.svg" alt="Documentation"></a>
  <a href="https://doi.org/10.5281/zenodo.20404321"><img src="https://zenodo.org/badge/DOI/10.5281/zenodo.20404321.svg" alt="DOI"></a>
  <a href="CITATION.cff"><img src="https://img.shields.io/badge/cite-CITATION.cff-yellow.svg" alt="Cite this software"></a>
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome"></a>
  <a href="https://github.com/ata381/BibMedEd/issues"><img src="https://img.shields.io/github/issues/ata381/BibMedEd" alt="GitHub issues"></a>
  <a href="https://github.com/ata381/BibMedEd/graphs/contributors"><img src="https://img.shields.io/github/contributors/ata381/BibMedEd" alt="Contributors"></a>
</p>

<p align="center">
  <a href="https://ata381.github.io/BibMedEd/why-bibmeded/">Why BibMedEd?</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/whats-new/">What's New</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/case-study/">Case Study</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/">Documentation</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/deploy/">Self-Hosting</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/troubleshooting/">Troubleshooting</a> &bull;
  <a href="https://ata381.github.io/BibMedEd/adapters/">Write an Adapter</a> &bull;
  <a href="https://render.com/deploy?repo=https://github.com/ata381/BibMedEd">Deploy to Cloud</a> &bull;
  <a href="ROADMAP.md">Roadmap</a> &bull;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

---

> **BibMedEd helps health professions education researchers document how they searched, screened, and analyzed the literature.** It keeps a methods log and exports a PRISMA flow diagram, a BIBLIO checklist, and a PRISMA-S search appendix for manuscript preparation.
>
> **[Explore medical education papers](https://ata381.github.io/BibMedEd/demo/import/)** in your browser. Combine PubMed, Scopus, Web of Science, RIS and BibTeX exports. Review duplicates and compare studies that share keywords or MeSH terms. Save a `.bibmeded` project or export cleaned RIS or BibTeX. No account, installation or upload required. [See the import guide](https://ata381.github.io/BibMedEd/#import-references).
>
> **[Try a sample review](https://ata381.github.io/BibMedEd/demo/projects/1/results/)** to explore a complete example and download its reporting files. [Follow the walkthrough](https://ata381.github.io/BibMedEd/sample-review/).

<p align="center">
  <a href="https://ata381.github.io/BibMedEd/#user-interface-tour">
    <img src="docs/assets/dashboard-hero.png" alt="BibMedEd analysis overview showing publication trends, top authors and bibliometric summaries (sample data)" width="900">
  </a>
  <br>
  <em><a href="https://ata381.github.io/BibMedEd/#user-interface-tour">Explore the full UI tour</a></em>
</p>

<p align="center">
  <img src="docs/assets/tour.gif" alt="Animated walkthrough of BibMedEd: projects, PRISMA flow results, analysis dashboard with figures and a co-authorship network, and the export page" width="800">
  <br>
  <em>Synthetic sample data, running locally with <code>docker compose -f docker-compose.demo.yml up</code></em>
</p>

## Features

- **Multi-database search** — PubMed, OpenAlex, CrossRef, Semantic Scholar, Lens.org, and Europe PMC built-in, extensible to any source via plug-and-play adapters
- **Automated deduplication** — Cross-database dedup by DOI and PMID
- **Six analysis modules** — Publications, authors, countries, keywords, citations, journals
- **Interactive visualizations** — D3.js co-authorship and keyword co-occurrence network graphs
- **Reproducible methodology** — Every pipeline step logged, exportable as a citable `.txt` for your Methods section
- **First-run onboarding** — One-click synthetic sample project for instant, network-free access to analyses and visualizations
- **Standard exports** — .RIS (Zotero/EndNote), .CSV (Excel/Sheets), Web of Science plain text (VOSviewer/Bibliometrix), versioned .JSON, methodology log, PRISMA 2020 flow diagram (.svg), and a single-click `.zip` bundle of all six
- **Programmatic access** — Auto-generated OpenAPI spec at `/openapi.json`, interactive Swagger UI at `/docs`, ReDoc at `/redoc`. Analysis responses carry a `schema_version` field for downstream pinning.
- **Self-hostable** — Single `docker compose up` on any lab server, no cloud account needed
- **Result cap** — Default 2,000 records (configurable up to 10,000). For PubMed below 10,000 the results page warns when upstream returned more than was fetched; for other sources and for PubMed at 10,000 truncation is not yet flagged ([#151](https://github.com/ata381/BibMedEd/issues/151)), so treat a count equal to the cap as truncated and check it with `bibmeded search --dry-run`

## Architecture

```
┌─────────────────────┐     ┌─────────────────────┐     ┌──────────────┐
│  Frontend (Next.js)  │◄───►│  Backend (FastAPI)   │◄───►│  PostgreSQL  │
│                     │     │                     │     └──────────────┘
│  - Search UI        │     │  - REST API         │
│  - Dashboard        │     │  - Adapter Registry  │     ┌──────────────┐
│  - D3.js Networks   │     │  - Analysis Engine  │◄───►│    Redis     │
│  - Export Manager   │     │  - Export Service   │     └──────────────┘
└─────────────────────┘     └─────────────────────┘           │
                                                      ┌──────────────┐
                                                      │Celery Workers│
                                                      │- Search      │
                                                      │- Analysis    │
                                                      └──────────────┘
```

## Quick Start

For live database searches, saved projects and team screening, run BibMedEd locally.

```bash
git clone https://github.com/ata381/BibMedEd
cd BibMedEd/bibmeded
docker compose up
```

Open [http://localhost:3000](http://localhost:3000). That's it.

**Just want to look around?** Run the disposable, read-only local demo (SQLite, no Postgres or Redis) from `bibmeded/`: `docker compose -f docker-compose.demo.yml up --build`, then open [http://localhost:3100](http://localhost:3100).

Choose **Explore sample project** on the empty workspace to open a fully populated,
clearly labeled synthetic corpus without making any external API calls.
The sample behaves like a normal editable project: your changes persist, and deleting
it before choosing **Explore sample project** again restores the bundled dataset.
A sample project created by an earlier version receives the bundled search strategy
when the database is migrated (`alembic upgrade head`, which the Docker entrypoint runs)
or the next time you choose **Explore sample project**; searches you ran yourself are untouched.

> **Optional:** Create a free [NCBI API key](https://www.ncbi.nlm.nih.gov/account/) and add it to `.env` as `BIBMEDED_PUBMED_API_KEY=your_key`. BibMedEd then queries PubMed at 10 req/s instead of 3 req/s; `BIBMEDED_PUBMED_RATE_LIMIT` overrides the rate. Lens.org searches require a Lens Scholarly API token in `BIBMEDED_LENS_API_KEY`.

**CLI only, no Docker:** `pip install bibmeded` (Python 3.12+, [PyPI](https://pypi.org/project/bibmeded/)), then `bibmeded search "medical education" --dry-run` to estimate result counts from a terminal or notebook. See [Scripting](https://ata381.github.io/BibMedEd/scripting/#install-from-pypi-cli-only).

See the full [Self-Hosting Guide](https://ata381.github.io/BibMedEd/deploy/) for configuration, reset, and dev setup. Stuck on a port clash, a PubMed rate limit, a missing Lens key or a search that never starts? See [Troubleshooting & FAQ](https://ata381.github.io/BibMedEd/troubleshooting/).

## Deploy to Cloud

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ata381/BibMedEd)

The Blueprint provisions PostgreSQL, Redis, FastAPI, Celery, and the Next.js frontend on Render.com's free tier. The frontend-to-API wiring of this one-click path has not yet been verified end to end; see [#93](https://github.com/ata381/BibMedEd/issues/93) before relying on it.

> **Security model:** BibMedEd has **no built-in authentication**. It is a single-tenant tool meant for one research team, and every API endpoint trusts the numeric ID in the URL with no notion of an "owner" — there is no login, no per-project access control, nothing. The one-click deploy above provisions a **publicly reachable** `*.onrender.com` URL with zero credentials required, so anyone who has (or guesses) that link can list every project, export or bulk-edit their data, or delete them. Read the [Security model](https://ata381.github.io/BibMedEd/deploy/#security-model) section of the Self-Hosting Guide before deploying publicly, and put an IP allowlist or auth proxy in front — or just keep it on `localhost` / a private network, which is how BibMedEd is designed to be run.

## Write Your Own Adapter

Adding a bibliographic database starts with one focused Python module; richer APIs need more mapping and pagination code:

```python
from bibmeded.adapters.base import BaseSourceAdapter, RawRecord, SearchResponse

class ScopusAdapter(BaseSourceAdapter):
    name = "scopus"
    display_name = "Scopus"
    requires_api_key = True

    async def search(self, query, **kwargs) -> SearchResponse:
        # Hit Scopus API, return IDs + count
        ...

    async def fetch(self, ids) -> list[RawRecord]:
        # Map Scopus JSON to RawRecord
        ...
```

Drop it in `bibmeded/adapters/`, restart the worker, and it appears in the search UI automatically. The adapter registry handles discovery, and cross-database deduplication works via the `external_ids` field.

See the full [Writing Adapters](https://ata381.github.io/BibMedEd/adapters/) guide with `RawRecord` field reference and an annotated OpenAlex walkthrough.


## Community & Roadmap

Want to help shape BibMedEd?

- **Start contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md)
- **Request or claim work:** [GitHub Issues](https://github.com/ata381/BibMedEd/issues)
- **Ask questions or discuss major ideas:** [GitHub Discussions](https://github.com/ata381/BibMedEd/discussions)
- **Use in research and cite the project:** See [Citation](#citation)

Looking for a first task? Pick an open item from [`GOOD_FIRST_ISSUES.md`](GOOD_FIRST_ISSUES.md), comment on its issue, and ask to be assigned.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16, React 19, D3.js, Tailwind CSS |
| Backend | FastAPI, SQLAlchemy 2.0, Pydantic |
| Workers | Celery with Redis broker |
| Database | PostgreSQL 16 |
| Analysis | NetworkX, scikit-learn, scipy |
| Deployment | Docker Compose, Render.com Blueprint |

## Citation

If you use BibMedEd in your research, please cite:

```bibtex
@software{bibmeded,
  title   = {BibMedEd: Bibliometric Analysis Platform for Medical Education},
  author  = {Akillioglu, Ata},
  year    = {2026},
  doi     = {10.5281/zenodo.20404321},
  url     = {https://doi.org/10.5281/zenodo.20404321},
  note    = {Concept DOI — resolves to latest version. For a specific release, see Zenodo.}
}
```

## Contributing

Contributions are warmly welcome. A focused adapter is often the fastest path to a high-impact first PR; complete submissions include fixture-based tests and source-specific documentation.

- **Read** the [Contributing Guide](CONTRIBUTING.md) for setup, code style, and PR flow.
- **Pick and claim a starter task** from [`GOOD_FIRST_ISSUES.md`](GOOD_FIRST_ISSUES.md).
- **Report bugs or request features** with the [issue templates](.github/ISSUE_TEMPLATE/).
- **Improve docs** — PRs to `docs/` auto-deploy to GitHub Pages on merge.

By contributing you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). Security issues should be reported via the process in [SECURITY.md](SECURITY.md).

### Contributors

Thank you to everyone who has shipped code to BibMedEd:

| Contributor | Contribution |
|---|---|
| [@BaygeldiAza](https://github.com/BaygeldiAza) | Dry-run and full CLI search pipeline ([#46](https://github.com/ata381/BibMedEd/pull/46), [#52](https://github.com/ata381/BibMedEd/pull/52)) |
| [@landon-personal](https://github.com/landon-personal) | CLI source and network error handling ([#50](https://github.com/ata381/BibMedEd/pull/50)) |
| [@DYNOSuprovo](https://github.com/DYNOSuprovo) | `bibmeded sources` command ([#71](https://github.com/ata381/BibMedEd/pull/71)) |
| [@Sandro850](https://github.com/Sandro850) | `bibmeded --version` ([#72](https://github.com/ata381/BibMedEd/pull/72)) |

<a href="https://github.com/ata381/BibMedEd/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=ata381/BibMedEd" alt="Avatars of BibMedEd contributors" />
</a>

## License

[MIT](LICENSE) — use it freely in academic and commercial projects.

## Star history

<a href="https://star-history.com/#ata381/BibMedEd&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=ata381/BibMedEd&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=ata381/BibMedEd&type=Date" />
    <img alt="Star history of ata381/BibMedEd" src="https://api.star-history.com/svg?repos=ata381/BibMedEd&type=Date" />
  </picture>
</a>
