# BibMedEd

**Turn medical education papers into a searchable evidence matrix, with each finding linked to its source.**

[Open the browser workspace](https://ata381.github.io/BibMedEd/demo/import/) · [View a sample PRISMA flow](https://ata381.github.io/BibMedEd/demo/projects/1/results/) · [Self-host with Docker](#quick-start) · [Documentation](https://ata381.github.io/BibMedEd/) · [Cite BibMedEd](#citation)

[![CI](https://github.com/ata381/BibMedEd/actions/workflows/ci.yml/badge.svg)](https://github.com/ata381/BibMedEd/actions/workflows/ci.yml)
[![PyPI](https://img.shields.io/pypi/v/bibmeded.svg)](https://pypi.org/project/bibmeded/)
[![MIT license](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.20404321.svg)](https://doi.org/10.5281/zenodo.20404321)

Two studies mention simulation. One measures confidence immediately after feedback. The other tests clinical skills four weeks later. BibMedEd helps you find both papers, check what each measured and keep the reporting trail for your review.

| Your goal | Start here | Where the work lives |
| --- | --- | --- |
| Review references you already have | [Import PubMed, Scopus, Web of Science, RIS or BibTeX files](https://ata381.github.io/BibMedEd/demo/import/) | In your tab. Download a `.bibmeded` file before closing it. |
| See a PRISMA flow diagram and example reports | [Walk through the synthetic review](https://ata381.github.io/BibMedEd/sample-review/) | A read-only sample on GitHub Pages. |
| Run database searches and track screening decisions for one team | [Run the full application](#quick-start) | On a machine your team controls. |
| Estimate search counts from a terminal | [Install the CLI](https://ata381.github.io/BibMedEd/scripting/#install-from-pypi-cli-only) | In your Python environment. |

## Try a review

**Use your papers.** Open the [browser workspace](https://ata381.github.io/BibMedEd/demo/import/) and select **Choose files** to [import references](https://ata381.github.io/BibMedEd/#import-references). To resume a saved `.bibmeded` review, use **Open project**.

**See a finished example.** The sample evidence matrix shows two fictional studies. Select **View passage** to check either finding against its abstract without starting a project.

**Practice with fictional papers.** Choose **Try an example → Start with paper 01**. Check or edit the draft, then choose **Save finding → See in matrix**. Use **Leave example** to return to the import screen. If prompted, **Discard example** clears unsaved practice edits.

### Build your evidence matrix

1. Choose **Papers → Add finding** to record a note or direct quote with a page, section or theme. Imported RIS and BibTeX notes stay attached to their source copies.
2. In **Evidence matrix → Edit study**, record the study design, participants and up to three outcomes with their timing. Mark a protocol as **Planned study**. For a paper with results, keep the authors’ conclusion alongside the individual findings.
3. In the example, choose **AI extraction → Review example** to practice with prewritten suggestions. Check each highlighted passage, edit or reject the suggestion, and choose **Save approved**. Filter by theme and choose **Export evidence CSV** for a spreadsheet with one row per paper.

Supported browsers can process imported English abstracts on device. A [private installation](docs/deploy.md#optional-abstract-extraction-on-a-private-host) can also use a model on the API host. Server extraction is off by default. With your consent, the server receives each selected abstract and source ID. Only the abstract goes to the model. Check the original source before approving any suggestion.

[![Checking an example finding against the highlighted sentence in its abstract](docs/assets/evidence-review.png)](docs/index.md#compare-evidence)

**Download project** saves the editable review, including notes, in an unencrypted file. **Save approved** updates the open matrix. Neither action syncs your research notes to a server. Keep an original copy when working across versions.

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

[![Bibliometric analysis dashboard with synthetic data](docs/assets/dashboard-hero.png)](https://ata381.github.io/BibMedEd/#user-interface-tour)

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

## Quick Start

Use a private development machine with Git and Docker Compose. **The API has no built-in login or per-project permissions.** Read the [security model](docs/deploy.md#security-model) first. The default Compose files publish ports on all host interfaces unless Docker is configured otherwise.

```bash
git clone https://github.com/ata381/BibMedEd
cd BibMedEd/bibmeded
docker compose up
```

Open [localhost:3000](http://localhost:3000). Choose **Explore sample project** to create an editable synthetic project on your machine, or start a search. The default Compose command loads development overrides.

- **Disposable demo** — From `bibmeded/`, run `docker compose -f docker-compose.demo.yml up --build` and open [localhost:3100](http://localhost:3100).
- **CLI only** — With Python 3.12 or newer, run `pip install bibmeded`, then `bibmeded search "medical education" --source openalex --dry-run`.
- **Configuration** — See [source settings and API keys](docs/deploy.md#configuration) and [troubleshooting](docs/troubleshooting.md).

## Hosting

The browser workspace and self-hosted software are free to use. There is currently no paid BibMedEd hosting service. To run a private team installation, start with the [self-hosting guide](docs/deploy.md#private-team-hosting).

The root Render Blueprint is an unverified example. Its worker requires paid compute, and the browser needs a reachable API address. See [deployment limitations](docs/deploy.md#render-blueprints) and [issue #93](https://github.com/ata381/BibMedEd/issues/93).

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

From the repository root, place it in `bibmeded/bibmeded/adapters/`, restart the worker, and it appears in the search UI automatically. The adapter registry handles discovery, and cross-database deduplication works via the `external_ids` field.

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
