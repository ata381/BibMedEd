# BibMedEd

**Compare medical education studies without losing track of the evidence.** Import your references, keep notes with each paper and compare methods, populations, outcomes and findings in one table.

[**Open the free workspace**](https://ata381.github.io/BibMedEd/demo/import/) · [Self-host with Docker](#quick-start) · [Managed hosting waitlist](#hosting) · [Review guide](https://ata381.github.io/BibMedEd/guide/) · [Cite BibMedEd](#citation)

**Try it without files.** Choose **Try an example → Start with paper 01**. In the fictional study below, 32 of 40 students felt more confident. Did their clinical skills improve? **View passage** shows that the study never measured performance.

For your own papers, start with **Choose files**. Before closing the tab, use **Download project** to keep an editable `.bibmeded` file.

<a href="https://ata381.github.io/BibMedEd/demo/import/">
  <picture>
    <source media="(max-width: 560px)" srcset="docs/assets/sample-evidence-mobile.png">
    <img src="docs/assets/sample-evidence-matrix.png" alt="Open the sample matrix. The highlighted sentence reports increased confidence in 32 of 40 students in a fictional study.">
  </picture>
</a>

## Hosting

| Choose | What you can do | Cost |
| --- | --- | --- |
| [Use the browser workspace](https://ata381.github.io/BibMedEd/demo/import/) | Import references, compare findings and download an editable review. No installation or account required. | Free |
| [Host it yourself](#quick-start) | Run the full application for a trusted team. Search six databases, screen records and generate reports. You manage access, backups and updates. | Free software under MIT. You cover infrastructure. |
| [Let us host it](https://ata381.github.io/BibMedEd/hosting/) | Join the waitlist for a private installation that we set up and run for your team. | Paid service in planning |

**Join the waitlist** via LinkedIn or Generative Studio on [Ata’s GitHub profile](https://github.com/ata381). Send a private message with “BibMedEd hosting waitlist” and a reply address. Joining is free and creates no account or subscription.

**Need a deployment sooner?** Use the same contact links to ask about availability and pricing. Include your team size and target date. Keep research files, patient information and credentials out of your message.

## Try a review

1. **Bring your papers.** Select **Choose files** for PubMed, Scopus, Web of Science, RIS or BibTeX exports. Include abstracts when available. Keep PDFs in your reference manager.
2. **Record one result.** Choose **Start with paper 01** or **Add finding** under any paper. Enter the finding and its page or section, then choose **Save finding**. Manual notes stay attached to the paper. They do not automatically highlight a sentence.
3. **Compare studies.** Select **See in matrix** or **Evidence matrix**. Use **Edit study** under the paper title for methods, population and outcomes. A dash means you have yet to record that field.
4. **Resume later.** Choose **Download project**. Verify that the file arrived, then use **Open project** with the latest `.bibmeded` file on any device. **Export evidence CSV** gives you a spreadsheet. Only the project file restores the editable review.

**Working in the example?** Check the prepared draft against its highlighted sentence, edit it and choose **Save finding → See in matrix**. Use **Leave example** and, if prompted, **Discard example** to switch to your papers.

### Check suggested findings

In the fictional project, **Evidence matrix → AI extraction → Review example** uses prewritten suggestions. For real English abstracts, supported browsers can run a model on the device. A [private installation](docs/deploy.md#optional-abstract-extraction-on-a-private-host) can also offer server extraction, which is off by default. With consent, the server receives each selected abstract and source ID. Only the abstract goes to the model.

Check the highlighted text, edit or reject suggestions, then choose **Save approved**. **View passage** reopens the supporting text for linked entries. [Learn how to review evidence](https://ata381.github.io/BibMedEd/guide/#compare-evidence) before relying on it.

## Quick Start

To self-host the full application, install [Git](https://git-scm.com/downloads) and [Docker with Compose](https://docs.docker.com/compose/install/). Start Docker on a private development machine.

> [!WARNING]
> The writable API has no built-in login or per-project permissions. Anyone who can reach it can change every project. The default configuration publishes ports on all host interfaces unless Docker is configured otherwise. Check the [security model](docs/deploy.md#security-model) before starting.

```bash
git clone https://github.com/ata381/BibMedEd
cd BibMedEd/bibmeded
docker compose up
```

1. Wait for the services to start. Open [localhost:3000](http://localhost:3000) and choose **Explore sample project** to check that the application works. The [API reference](http://localhost:8000/docs) should also open.
2. Review [source settings and API keys](docs/deploy.md#configuration) before running a search. If startup fails, check `docker compose ps` in a second terminal in the same directory and see [troubleshooting](docs/troubleshooting.md).
3. Stop the development stack with **Ctrl+C** in the terminal running Compose. Before sharing an installation, follow the [private team deployment guide](docs/deploy.md#private-team-hosting).

The command above loads development overrides. The root Render Blueprint requests a free worker that Render no longer offers. It needs changes before use. See [deployment limitations](docs/deploy.md#render-blueprints) and [issue #93](https://github.com/ata381/BibMedEd/issues/93).

<details>
<summary>Other ways to explore BibMedEd</summary>

- [Open a read-only PRISMA report](https://ata381.github.io/BibMedEd/sample-review/) with fictional screening decisions and downloadable files.
- For a disposable demo, run `docker compose -f docker-compose.demo.yml up --build` from `bibmeded/` on a private machine and open [localhost:3100](http://localhost:3100).
- For the [CLI](https://ata381.github.io/BibMedEd/scripting/#install-from-pypi-cli-only), use Python 3.12 or newer. Run `pip install bibmeded`, then `bibmeded search "medical education" --source openalex --dry-run`.

</details>

[![CI](https://github.com/ata381/BibMedEd/actions/workflows/ci.yml/badge.svg)](https://github.com/ata381/BibMedEd/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/bibmeded.svg)](https://pypi.org/project/bibmeded/)
[![MIT license](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.20404321.svg)](https://doi.org/10.5281/zenodo.20404321)

## Features

The full self-hosted application supports the following workflows.

- **Search** PubMed, OpenAlex, Crossref, Semantic Scholar, Lens.org and Europe PMC. Match records by DOI and PMID, review exclusions and keep a methods log.
- **Analyze** publications, authors, countries, keywords, citations and journals. Explore co-authorship and keyword networks.
- **Report** the search and screening process with a PRISMA flow diagram, BIBLIO worksheet, PRISMA-S appendix and screening log. Review the generated files before submission.
- **Export** records in RIS, CSV, Web of Science plain text and versioned JSON, or download a ZIP bundle.
- **Automate** via the OpenAPI specification at `/openapi.json`, Swagger UI at `/docs` or ReDoc at `/redoc`.

**Search limits.** The default cap is 2,000 records and can be raised to 10,000. For PubMed below 10,000, the results page warns when more records matched than were fetched. For other sources and for PubMed at 10,000, [the warning may be missing](https://github.com/ata381/BibMedEd/issues/151). Check counts at the cap with `bibmeded search --dry-run` before reporting them.

<details>
<summary>Explore the full dashboard and architecture</summary>

[![Bibliometric analysis dashboard with synthetic data](docs/assets/dashboard-hero.png)](https://ata381.github.io/BibMedEd/guide/#user-interface-tour)

![Sample project, screening flow, dashboard and export walkthrough](docs/assets/tour.gif)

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

</details>

## Write Your Own Adapter

Start with a focused Python module. Plan for pagination, field mapping and fixture-based tests.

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

From the repository root, place it in `bibmeded/bibmeded/adapters/`, restart the worker, and it appears in the search UI automatically. The adapter registry handles discovery, and cross-database deduplication works via the `external_ids` field.

See the full [Writing Adapters](https://ata381.github.io/BibMedEd/adapters/) guide with `RawRecord` field reference and an annotated OpenAlex walkthrough.


## Community & Roadmap

[Browse the roadmap](ROADMAP.md) · [Discuss a workflow](https://github.com/ata381/BibMedEd/discussions) · [Find a first contribution](GOOD_FIRST_ISSUES.md)

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16, React 19, D3.js, Tailwind CSS |
| Backend | FastAPI, SQLAlchemy 2.0, Pydantic |
| Workers | Celery with Redis broker |
| Database | PostgreSQL 16 |
| Analysis | NetworkX, scikit-learn, scipy |
| Deployment | Docker Compose for the full app, GitHub Pages for the docs and demo |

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
- **Report bugs or request features** with the [issue templates](https://github.com/ata381/BibMedEd/issues/new/choose).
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
