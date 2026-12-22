# Changelog

All notable changes to BibMedEd are recorded here. This project follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The [research workspace](docs/index.md#compare-evidence) keeps imported notes with each source copy. Compare study status, methods, participants, up to three timed outcomes, findings and the authors’ conclusion by paper. The evidence CSV follows the active filters. Download a private, unencrypted version 5 project to resume later. Versions 1 to 4 still open with their saved evidence.
- Optional AI extraction proposes entries from selected abstracts. Researchers check the highlighted passage, edit or reject suggestions, then explicitly save approved entries. Supported browsers can process English abstracts on device. The [private server option](docs/deploy.md#optional-abstract-extraction-on-a-private-host) uses a model on the API host and stays off by default. No database migration is required.

- A [Troubleshooting & FAQ](https://ata381.github.io/BibMedEd/troubleshooting/) docs page for researchers ([#67](https://github.com/ata381/BibMedEd/issues/67)). It covers install and start-up problems (Docker not running, port clashes, Windows line endings, Apple Silicon, the demo on port 3100), PubMed 429 rate limits, the Lens.org key, empty and capped searches, searches stuck because the worker is down, how deduplication decides, screening stages, growth summary and field-maturity gaps, empty networks, which program opens each export, read-only 403s, upgrades, and where to report a bug. Linked from the docs home page, the README and the site navigation.
- Web of Science plain-text export for VOSviewer and Bibliometrix ([#68](https://github.com/ata381/BibMedEd/issues/68)). `GET /api/projects/{id}/export/wos` returns the included records as a UTF-8 `.txt` in the Clarivate tagged format (`FN`/`VR 1.0` header, `PT J` records ending in `ER`, `EF` at the end). It writes `AU` and `AF` one author per line, `TI`, `SO`, `DT`, author keywords in `DE`, MeSH terms in `ID`, `AB`, `C1` addresses grouped by affiliation (each ending in the stored country and a period), `CR`, `NR`, `TC` from the citation count, `SN`, `EI`, `PY`, `DI`, a `UT` of the form `PUBMED:<id>`, and `PM` for PubMed records. Fields with no value are left out. A reference to a record in the same export is written in WoS cited-reference form (`SURNAME I, YEAR, SOURCE, DOI x`) so Bibliometrix's local-citation analysis can match it; other DOI references are written as `DOI x`, and references that are neither are left out of `CR` while `NR` keeps the full count. Line breaks in values, including Unicode line and paragraph separators, are replaced by spaces in both the WoS and RIS exports. The export page offers the format, and the bundle zip includes the file, with a `MANIFEST.txt` line saying how many references reached `CR`. See [Web of Science plain text](https://ata381.github.io/BibMedEd/scripting/#web-of-science-plain-text-for-vosviewer-and-bibliometrix) for the field mapping and known gaps.
- Exclusions now record the PRISMA 2020 screening stage, `title_abstract` or `full_text` ([#91](https://github.com/ata381/BibMedEd/issues/91)). The PRISMA SVG shows records screened, reports sought for retrieval, reports not retrieved, reports assessed for eligibility and reports excluded, each with per-reason counts. The methodology log has a "Screening decisions by stage" section. On the results page, the exclusion menu has a keyboard and screen-reader accessible stage choice that carries over between records. The exclude and bulk-exclude endpoints take an optional `screening_stage`. When it is omitted or null, it defaults to `full_text` for reason `fulltext_unavailable` and to `title_abstract` otherwise. `fulltext_unavailable` with an explicit `title_abstract` is rejected with 422. In the UI, "Full-text not retrievable" is always recorded at the full-text stage, and the menu item says so. The publication list and the exclude responses return the stage. These fields are additive, so `schema_version` stays `"1.0"`. Alembic revision `0004_screening_stage` adds the column with a CHECK constraint. It backfills existing `fulltext_unavailable` exclusions as `full_text` ("Reports not retrieved") and all other exclusions as `title_abstract`. Its downgrade refuses to erase full-text stages unless `BIBMEDED_ALLOW_LOSSY_DOWNGRADE=1` is set. See [Screening stages](https://ata381.github.io/BibMedEd/scripting/#screening-stages).
- The publication-trends analysis now returns a `growth_summary` with the compound annual growth rate and doubling time ([#111](https://github.com/ata381/BibMedEd/pull/111), closes [#62](https://github.com/ata381/BibMedEd/issues/62), thanks @Sandro850). Its fields are `cagr` (a percentage), `doubling_time_years`, `start_year`, `end_year`, `excluded_current_year` and `reason`. Growth is measured from the first to the last full calendar year, so the incomplete current year is left out of the calculation but stays in the yearly series. When a value cannot be computed (fewer than two full years, a first year with zero publications, or growth of zero or less for the doubling time), it is `null` and `reason` says why. `yearly_counts`, `growth_rates`, `cumulative` and `field_maturity` are unchanged. The field is additive, so `schema_version` stays `"1.0"`.
- The bundled sample project now stores a real PubMed-style search strategy instead of placeholder text, and the Search page loads it into the raw query editor, labelled as synthetic sample data ([#125](https://github.com/ata381/BibMedEd/pull/125), closes [#94](https://github.com/ata381/BibMedEd/issues/94), thanks @Sandro850). `GET /api/projects/{id}/search/latest` now also returns `query_string` and `database`. Only a stored search whose database is `sample` is loaded this way; other projects keep the existing Search page defaults.

- The dashboard shows the growth summary next to the publication-trends chart: compound annual growth rate and doubling time, with the window of full years used and the backend's reason when a value is not available ([#139](https://github.com/ata381/BibMedEd/pull/139), closes [#113](https://github.com/ata381/BibMedEd/issues/113), thanks @Sandro850).
- Screening decisions now have an audit trail ([#120](https://github.com/ata381/BibMedEd/issues/120)). Every exclude, re-include and bulk-exclude appends one row per changed record to a new append-only `screening_decisions` table. Each row records the UTC time, the endpoint (with the threshold for bulk exclusions), the state, reason and stage before and after, and an optional reviewer label taken from the new `X-Reviewer` request header. An invalid label is rejected with 422, and no label is recorded when the header is absent. The methodology log has a new "Screening decision history" section with decision counts, reversals, first and last decision times, exclusion decisions by stage and reason, every bulk-exclude request and the reviewer labels seen. Each bulk-exclude request gets a `run_id`, stored on all of its decision rows. It also gets a `bulk_exclude` methodology step with the threshold and the matched, excluded and skipped counts, so a request that excludes nothing is still recorded. These project-wide steps are kept out of the pipeline totals and the PRISMA diagram. The export bundle adds a per-decision CSV with the run id. A newly created bundled sample project logs its seeded exclusion with source `sample_seed` and no reviewer. Request and response bodies are unchanged. Alembic revision `0006_screening_decisions` creates the table. There is no backfill, and the export counts excluded records that have no logged decision. The downgrade refuses to drop logged decisions unless `BIBMEDED_ALLOW_LOSSY_DOWNGRADE=1` is set. The case study now describes what bulk-exclude actually records. See [Screening decision log](https://ata381.github.io/BibMedEd/scripting/#screening-decision-log).
- The authors analysis fits Lotka's law of author productivity (Lotka 1926) ([#61](https://github.com/ata381/BibMedEd/issues/61)). A new `lotka` block lists how many authors wrote 1, 2, 3, ... papers and reports the exponent `alpha`, the constant `C` and R² of a least-squares fit on log-log axes. It also reports a Kolmogorov-Smirnov test against the fitted distribution at the 0.01 level (Pao 1985). With fewer than 3 distinct productivity levels, `fit` is `null` with a `reason` instead of an exponent. The test gives no verdict when alpha is 1 or less, or when there are 35 authors or fewer. The methodology export and the bundle log the method, its parameters and the result under "AUTHOR PRODUCTIVITY (Lotka's law)". The block is additive, so `schema_version` stays `"1.0"`. The dashboard does not show it yet. See [Author productivity](https://ata381.github.io/BibMedEd/scripting/#author-productivity-lotkas-law).
- The publication-trends `growth_summary` has a new `excluded_future_years` flag, true when any record is dated after the current year ([#174](https://github.com/ata381/BibMedEd/pull/174), closes [#142](https://github.com/ata381/BibMedEd/issues/142), thanks @Sandro850). Such records, typically in-press items carrying next year's date, were already left out of the CAGR window. They stay in `yearly_counts`, and the flag lets the methodology export say so. `excluded_current_year` keeps its meaning, and the two flags are independent. The field is additive, so `schema_version` stays `"1.0"`.

### Changed

- In the text methodology export, the section "MANUAL EXCLUSIONS BY REASON (PRISMA 2020 item 17)" is replaced by "SCREENING DECISIONS BY STAGE (PRISMA 2020 item 16a)" ([#122](https://github.com/ata381/BibMedEd/pull/122)). The old section appeared only when the project had manual exclusions. The new one is printed for every project that has methodology steps, with zero counts when nothing is excluded. Scripts that find a section of the export by its heading need updating.
- Keyed adapters now declare their required setting in one table, `REQUIRED_SETTINGS` in `bibmeded/adapters/settings.py`, instead of a per-source branch ([#115](https://github.com/ata381/BibMedEd/pull/115), closes [#88](https://github.com/ata381/BibMedEd/issues/88)). A new keyed source needs one row. The Lens message, `Lens searches require BIBMEDED_LENS_API_KEY`, is unchanged. The [adapter guide](https://ata381.github.io/BibMedEd/adapters/) has the new step.
- `request_id_ctx` moved from `bibmeded/main.py` to the new leaf module `bibmeded/request_context.py`, which removes the import cycle between `main` and `routers.search` ([#112](https://github.com/ata381/BibMedEd/pull/112), closes [#98](https://github.com/ata381/BibMedEd/issues/98), thanks @Sandro850). Code that imported it from `bibmeded.main` must import it from `bibmeded.request_context`.
- The frontend e2e mocks for the analysis endpoints are now checked against the real API ([#117](https://github.com/ata381/BibMedEd/pull/117), closes [#78](https://github.com/ata381/BibMedEd/issues/78)). A backend test records the shape of each analysis response in `bibmeded/frontend/e2e/fixtures/api-shapes.json` and fails when the file is stale; a Playwright spec fails when a mock is missing a field or has the wrong type. `CONTRIBUTING.md` explains how to refresh the fixture.
- Deleting a project, bulk-excluding 0-citation publications and discarding raw query edits now ask for confirmation in a styled, accessible dialog instead of the browser's `confirm()`. The new `ConfirmDialog` primitive is built on the native `<dialog>` element: it traps focus, cancels on Escape and returns focus to the button that opened it. The bulk-exclude dialog states how many publications will be excluded ([#90](https://github.com/ata381/BibMedEd/issues/90)).

### Fixed

- Indented RIS note lines that look like tags stay out of public reference fields. Check older imports against the original RIS before sharing. Previous exports and saved projects cannot be repaired automatically.
- Saved findings and study details survive Back and Forward within a tab. Editors ask before discarding drafts. The reader rejects invalid linked quotes and malformed identifiers before replacing a review.

- Authors of a publication are now returned in their source order (`author_position`) everywhere, instead of in database row order. This fixes the first author in the CSV, RIS, JSON and Web of Science exports, which Bibliometrix uses for its record key and first-author statistics ([#159](https://github.com/ata381/BibMedEd/issues/159)).

- The PRISMA SVG's side boxes (records excluded) extended past the right edge of the image and were cut off. The main column now sits left of centre so every box fits ([#91](https://github.com/ata381/BibMedEd/issues/91)).

- Per-record savepoints in the search worker's persist loop are now always closed exactly once, and the test database fixture no longer stacks stray savepoints. This removes the `nested transaction already deassociated from connection` SAWarning ([#87](https://github.com/ata381/BibMedEd/issues/87)).
- Records that fail to persist are no longer only written to the worker log. The fetch methodology step records them as `persist_failed` (true total) and `persist_failures` (first 100, with source id, source database and a truncated error). The text methodology export lists them under "Failed to persist: N record(s)" ([#87](https://github.com/ata381/BibMedEd/issues/87)).
- A record skipped as already in the project could leave a rolled-back Journal in the batch cache. A later record in the same batch naming that journal then pointed at a journal row that did not exist, which is a foreign-key failure on Postgres and lost the record ([#87](https://github.com/ata381/BibMedEd/issues/87)).
- Paging through a project's publication list could skip or repeat records when several shared the same value in the sort column. The list is now also ordered by publication id, so the order is the same on every page ([#123](https://github.com/ata381/BibMedEd/pull/123), closes [#118](https://github.com/ata381/BibMedEd/issues/118), thanks @HeaTTap).
- Sample projects created before the bundled search strategy existed now receive it on upgrade, through Alembic revision `0005_sample_query_string` or the next time **Explore sample project** is chosen, so the Search page no longer loads the old "Bundled synthetic demonstration corpus" placeholder. Searches run by hand inside the sample project are untouched ([#131](https://github.com/ata381/BibMedEd/pull/131), follow-up to [#125](https://github.com/ata381/BibMedEd/pull/125) by @Sandro850).
- The PRISMA diagram and the methodology log now count an exclusion with reason `fulltext_unavailable` and no recorded screening stage under "Reports not retrieved" instead of "Records excluded", the same rule the `0004_screening_stage` migration applies, and the "without a recorded stage" disclosure names the box each such record is counted in ([#132](https://github.com/ata381/BibMedEd/pull/132)).
- `PATCH /api/projects/{id}/publications/{pub_id}/exclude` on an already excluded record now re-includes it even when the body is `{"reason": "fulltext_unavailable", "screening_stage": "title_abstract"}`, as documented; it previously returned 422. The 422 for that contradiction still applies when the request excludes ([#132](https://github.com/ata381/BibMedEd/pull/132)).
- Setting `BIBMEDED_PUBMED_API_KEY` now raises BibMedEd's PubMed request rate from 3 to 10 per second, as the docs already said; before, the key was sent to NCBI but BibMedEd kept pacing itself at 3 per second ([#148](https://github.com/ata381/BibMedEd/issues/148)). `BIBMEDED_PUBMED_RATE_LIMIT` still overrides the rate when set, with or without a key, and is not capped; an empty value counts as unset, and zero, a negative number, `nan` or `inf` stops startup with a validation error. The PubMed search step in the methodology log records the rate used as `rate_limit_per_second`, and the text methodology export prints it as "Request rate limit".
- `docker-compose.yml` now passes `BIBMEDED_PUBMED_RATE_LIMIT`, `BIBMEDED_NCBI_EMAIL`, `BIBMEDED_OPENALEX_EMAIL`, `BIBMEDED_CROSSREF_EMAIL` and `BIBMEDED_SEMANTIC_SCHOLAR_API_KEY` from `.env` into the `api` and `worker` containers. Before, only the PubMed and Lens keys reached both containers (and `BIBMEDED_READ_ONLY` reached the `api` only), so these documented settings had no effect under Docker ([#148](https://github.com/ata381/BibMedEd/issues/148)).
- Setting `BIBMEDED_ALLOW_LOSSY_DOWNGRADE` no longer logs the "ignoring unrecognised environment variable" warning at API startup ([#148](https://github.com/ata381/BibMedEd/issues/148)).

### Security

- `X-Request-ID` headers sent by clients are now echoed back and attached to logs only when they match `[A-Za-z0-9._-]{1,64}`; any other value is replaced by a server-generated id ([#130](https://github.com/ata381/BibMedEd/pull/130)). API clients that relied on an arbitrary request id round-tripping unchanged should switch to that character set.

### Community

- Thank you to [@HeaTTap](https://github.com/HeaTTap) for the pagination tie-breaker fix ([#123](https://github.com/ata381/BibMedEd/pull/123)), a first contribution.
- Thank you to [@Sandro850](https://github.com/Sandro850) for the publication growth summary ([#111](https://github.com/ata381/BibMedEd/pull/111)), the request-context refactor ([#112](https://github.com/ata381/BibMedEd/pull/112)), the stored sample search strategy ([#125](https://github.com/ata381/BibMedEd/pull/125)) and the dashboard growth summary ([#139](https://github.com/ata381/BibMedEd/pull/139)).

## [0.4.0] - 2026-09-30

BibMedEd 0.4.0 is the first release published to PyPI: `pip install bibmeded` installs a lightweight CLI ([#84](https://github.com/ata381/BibMedEd/pull/84)), and the Python import package was renamed `app` -> `bibmeded` ([#97](https://github.com/ata381/BibMedEd/pull/97), breaking). The frontend has a new journal-editorial redesign ([#75](https://github.com/ata381/BibMedEd/pull/75)), and a `BIBMEDED_READ_ONLY` mode ([#81](https://github.com/ata381/BibMedEd/pull/81)) plus a one-command local demo ([#86](https://github.com/ata381/BibMedEd/pull/86)) make it safe to explore a seeded sample without changing it. New CLI commands `--version` and `sources` come from first-time contributors @Sandro850 and @DYNOSuprovo. Also included are a fix for fresh installs on SQLAlchemy 2.1 ([#76](https://github.com/ata381/BibMedEd/pull/76)), a real-data README walkthrough GIF ([#96](https://github.com/ata381/BibMedEd/pull/96)), and the LICENSE holder correction ([#77](https://github.com/ata381/BibMedEd/pull/77)). A hosted public demo is deliberately deferred.

### Added

- Added a `BIBMEDED_READ_ONLY` mode that rejects every mutating request with `403` and shows a read-only banner in the UI, for safely exposing a demo ([#81](https://github.com/ata381/BibMedEd/pull/81)).
- PyPI packaging metadata, a `server` optional-dependency extra (FastAPI, Celery, Redis, Postgres driver, Alembic), and a Trusted Publishing release workflow. `pip install bibmeded` now installs a lightweight CLI; `bibmeded search --dry-run`, `sources` and `--version` work without server dependencies.
- Added `bibmeded --version` ([#72](https://github.com/ata381/BibMedEd/pull/72), thanks @Sandro850).
- Added the `bibmeded sources` command to list adapters and their configuration status ([#71](https://github.com/ata381/BibMedEd/pull/71), thanks @DYNOSuprovo).
- Added a one-command local read-only demo (`bibmeded/docker-compose.demo.yml`, SQLite, no Postgres/Redis/worker) and a free-plan Render Blueprint for a public demo (`deploy/render-demo.yaml`), see [#86](https://github.com/ata381/BibMedEd/pull/86). The hosted public demo itself is not yet deployed.

### Changed

- Redesigned the frontend with a journal-editorial look and WCAG 2.2 fixes ([#75](https://github.com/ata381/BibMedEd/pull/75)).
- Aligned public documentation with the shipped feature set before launch ([#73](https://github.com/ata381/BibMedEd/pull/73)), refreshed the UI screenshots ([#80](https://github.com/ata381/BibMedEd/pull/80)), and added real-data tour screenshots and a README walkthrough GIF ([#96](https://github.com/ata381/BibMedEd/pull/96)).
- Linked the Hacktoberfest 2026 issues from the good-first-issues guide ([#70](https://github.com/ata381/BibMedEd/pull/70)) and documented the agent merge policy in `CLAUDE.md` ([#83](https://github.com/ata381/BibMedEd/pull/83)).
- Corrected the copyright holder name in `LICENSE` ([#77](https://github.com/ata381/BibMedEd/pull/77)).
- Dependency updates: frontend minor and patch bumps ([#59](https://github.com/ata381/BibMedEd/pull/59), [#79](https://github.com/ata381/BibMedEd/pull/79)); Dependabot now ignores TypeScript and `@types/node` major versions ([#74](https://github.com/ata381/BibMedEd/pull/74)).
- **Breaking:** Python import package renamed `app` -> `bibmeded` (`bibmeded/app/` is now `bibmeded/bibmeded/`) so the wheel no longer installs a generic top-level `app` package. Run the server with `uvicorn bibmeded.main:app` and the worker with `celery -A bibmeded.workers.celery_app`; Celery task names are now `bibmeded.workers.tasks.*`, so drain queued tasks before upgrading.
- `bibmeded --version` reports `unknown` instead of failing when the package is not installed. The `bibmeded sources --json` field `api_key` is renamed `api_key_requirement` (it holds `required`/`optional`/`no`, never a key), and the missing-setting status now comes from a shared `required_setting_env_var` helper instead of parsing the error message.

### Fixed

- Fixed the frontend Docker image ignoring `NEXT_PUBLIC_API_URL`: Next.js inlines it at build time, but the Dockerfile never declared it, so deployed frontends called `http://localhost:8000` from the browser. The Dockerfile now takes it as a build argument (default `http://localhost:8000`).
- Added `.gitattributes` forcing LF for `*.sh`, so `scripts/entrypoint.sh` no longer fails with "no such file or directory" in containers built from a Windows checkout with CRLF conversion.
- Fixed fresh installs failing with `ModuleNotFoundError: No module named 'psycopg'` on SQLAlchemy 2.1, which changed the bare `postgresql://` default driver to psycopg v3. `BIBMEDED_DATABASE_URL` values of `postgres://` or `postgresql://` are now normalised to `postgresql+psycopg2://`; explicit drivers and non-Postgres URLs are left untouched. The Docker Compose and CI URLs now name the driver explicitly.

### Community

- Thank you to [@Sandro850](https://github.com/Sandro850) for `bibmeded --version` ([#72](https://github.com/ata381/BibMedEd/pull/72)) and [@DYNOSuprovo](https://github.com/DYNOSuprovo) for `bibmeded sources` ([#71](https://github.com/ata381/BibMedEd/pull/71)), both first contributions.

## [0.3.0] — 2026-08-23

### Added

- Added a deterministic, network-free synthetic sample workflow (`POST /api/projects/sample`) with 12 records, meaningful author/country/keyword/citation networks, screening state, and a reproducible methodology trace. Repeated requests reopen the same sample instead of creating unbounded copies.
- Added the `bibmeded search --dry-run` CLI for estimating an upstream result count without fetching or persisting records ([#17](https://github.com/ata381/BibMedEd/issues/17)).
- Added full `bibmeded search` execution through the existing database and Celery pipeline, including year and result-limit options ([#52](https://github.com/ata381/BibMedEd/pull/52)).
- Added Lens.org Scholarly as the fifth built-in source, with token-based configuration, pagination, record mapping, fixture-based tests, and empty-result handling ([#14](https://github.com/ata381/BibMedEd/issues/14)).

### Changed

- Improved first-run usability with a homepage shortcut that creates the sample project and opens its analysis dashboard immediately.
- Updated the homepage, documentation, and adapter registry to reflect all five built-in sources.
- Clarified how newcomers claim work, how adapter auto-discovery works, and what a complete adapter contribution includes.

### Fixed

- Replaced CLI tracebacks for unknown sources and network failures with actionable stderr messages and non-zero exit codes ([#50](https://github.com/ata381/BibMedEd/pull/50)).
- Prevented full CLI searches from polling forever when adapter construction fails.
- Handled empty Lens.org result pages without raising an indexing error.

### Security

- Updated Next.js and its matching lint configuration from 16.2.9 to 16.3.1, then refreshed transitive dependencies so `npm audit` reports zero known vulnerabilities.

### Community

- Thank you to [@BaygeldiAza](https://github.com/BaygeldiAza) for the dry-run and full CLI search contributions ([#46](https://github.com/ata381/BibMedEd/pull/46), [#52](https://github.com/ata381/BibMedEd/pull/52)).
- Thank you to [@landon-personal](https://github.com/landon-personal) for improving CLI source and network error handling ([#50](https://github.com/ata381/BibMedEd/pull/50)).

## [0.2.0] — 2026-05-28

Note: 0.2.0 was never tagged or published. Its changes shipped as part of v0.3.0.

A research-grade hardening release. Ten thorough multi-agent review rounds (3-7
parallel agents each, plus persona-based outside-in audits and inter-round drift
checks) drove 200+ commits worth of findings into ~10 focused commits across the
following themes.

### Added

- **Fourth bibliographic adapter — Semantic Scholar.** `app/adapters/semantic_scholar.py`. Free-tier Graph API v1 access (~100 req/5min); pass an API key for the keyed tier. Auto-discovered by the registry alongside PubMed / OpenAlex / CrossRef — no `__init__.py` registration step. `/paper/batch` requests chunked at 500 IDs upstream cap; offset pagination terminates at the inclusive `9999` upstream limit.
- **Per-author bibliometric indices.** `h-index` (Hirsch 2005), `g-index` (Egghe 2006), and `e-index` (Zhang 2009) computed alongside `pub_count` and `citation_sum` for every author in `analyze_authors`. `top_authors` sorted by h-index with citation_sum and pub_count as tie-breakers. Indices are corpus-scoped (within the project's deduplicated record set), documented on the function and in `paper.md`.
- **Bibliographic coupling and co-citation networks** (`analyze_citations`). Kessler (1963) coupling — pairs of papers weighted by shared references; Small (1973) co-citation — pairs of papers weighted by shared citing papers. Computed against in-corpus references stored in the new `Publication.external_references` JSON column. Final networks capped at the top 100 strongest pairs; hub-degree cap at 75 prevents O(N²) explosion on highly-cited seminal papers.
- **Keyword burst detection.** Share-ratio heuristic in the spirit of Kleinberg (2003) — surfaces statistically sudden surges in keyword frequency for the "research frontiers" reporting common to bibliometric papers. Documented with explicit `intensity` and `baseline_share` units in the API and `paper.md`.
- **Logistic-growth field-maturity classification** (`analyze_publication_trends`). Fits a logistic curve via SciPy Levenberg-Marquardt to the cumulative-yearly-publications series and classifies the field as emerging / growing / mature / saturating. Forces `phase="undetermined"` when R² < 0.85 so a poorly-fit corpus doesn't get confidently mislabeled. Cites Bettencourt & Kaur 2011.
- **PRISMA 2020 exclusion reasons.** New `Publication.exclusion_reason` column with a nine-category Literal (`wrong_study_design`, `wrong_population`, `wrong_intervention`, `wrong_outcome`, `not_peer_reviewed`, `non_english`, `duplicate`, `fulltext_unavailable`, `other`). Toggle-exclude UI opens a 9-option PRISMA reason menu; bulk-exclude stamps every row with a configurable reason. Methodology log surfaces the per-reason breakdown ("MANUAL EXCLUSIONS BY REASON" section), and the PRISMA SVG side-box renders the reason breakdown — addressing PRISMA 2020 item 17.
- **JSON export endpoint** (`GET /api/projects/{id}/export/json`). Versioned single-object payload with explicit per-publication schema (`pmid`, `doi`, `title`, `abstract`, `year`, `authors`, `keywords`, `excluded`, `exclusion_reason`, etc.). Stable `schema_version` field for downstream pinning. Same shape is included in the export bundle .zip.
- **Single-click submission bundle** (`GET /api/projects/{id}/export/bundle`). Returns a `.zip` containing the CSV, RIS, JSON, methodology .txt, PRISMA .svg, and a `MANIFEST.txt`. Documented as "what a JOSS / systematic review reviewer needs to reproduce the methodology in one download."
- **Versioned analysis responses.** Every `analyze_*` response is stamped with `ANALYSIS_SCHEMA_VERSION = "1.0"` so programmatic users can pin against a known dict shape. Additive changes (new optional keys) don't bump the version; breaking changes do.
- **Liveness + readiness probes.** `GET /api/live` (no I/O, always 200) and `GET /api/ready` (deep DB+Redis ping, 503 on failure). Documented in `docs/deploy.md` with a docker-compose `healthcheck.test` snippet.
- **Request correlation.** Every API request carries an `X-Request-ID` (generated unless the client supplies one) propagated through a `ContextVar` and stamped on every log line. 500 responses include the id in the body so users can quote it without log access.
- **Scripting docs page** (`docs/scripting.md`). End-to-end Jupyter example for driving BibMedEd from a notebook — project creation, search dispatch, status polling, analysis, JSON export, bulk batching via asyncio, pandas/polars integration, courtesy-tier env vars.
- **PRISMA cap-notice banner.** Results page warns when the upstream record count exceeds what BibMedEd actually fetched, with an explicit "silently truncating a systematic review's record set is not journal-acceptable" note so the cap is never invisible.
- **Mobile responsive layout.** Sidebar collapses to an off-canvas drawer with a hamburger toggle below `md`; main content reclaims the full viewport; PRISMA flow row scrolls horizontally instead of clipping.
- **Alembic baseline migration** (`alembic/versions/0001_baseline.py`). Captures the v0.2.0 schema state so production deploys have a migration path beyond `create_all`. Existing dev databases use `alembic stamp 0001_baseline`.

### Fixed

- **Cross-source deduplication was dead code.** `deduplicate_cross_source` existed in `app/services/cleaning.py` but was never called from the worker; the only existence check was a per-source `pmid` lookup that misses DOI duplicates across sources. The worker now invokes `deduplicate_cross_source` before persisting, logs the per-field breakdown as a `dedup` methodology step, and checks both `pmid` AND `doi` when looking up existing rows.
- **IDOR on `toggle-exclude`.** The endpoint fetched a `Publication` by id without verifying it belonged to the URL's `project_id`. Now scoped via `pub.query_id in project.queries`.
- **Per-record SAVEPOINT cache poisoning.** When a record's SAVEPOINT rolled back, the in-memory `authors_by_norm` / `affils_by_norm` / `keywords_by_key` / journal identity-map entries retained ORM objects whose underlying rows had been undone. Subsequent records in the same batch hit phantom FK targets. The worker now tracks every cache key added during a record and evicts them on rollback.
- **`OperationalError` / `DisconnectionError` were silently swallowed** by the per-record `except Exception` in `_persist_records`, so a dropped DB connection mid-batch silently undercounted the methodology log. These fatal exceptions now propagate immediately.
- **PRISMA SVG `included` count was stale.** The diagram used the last methodology step's `records_out`, which is the pre-manual-exclusion count. The PRISMA endpoint now passes the live `excluded == False` row count as `included_override` so manual exclusions flow through the diagram.
- **Burst-detection denominator double-counted.** `total_per_year` incremented per-keyword-occurrence (a publication with 8 keywords contributed 8) instead of per-unique-keyword (should contribute 1 per pub). Burst intensity scores were systematically depressed in high-keyword years.
- **Case-sensitive `Journal.name` lookup** would create separate `"JAMA"` and `"Jama"` rows. Lookup now uses `Journal.name_normalized`.
- **`duplicate_count` semantics**: the field conflated cross-source dedup, DB-existing skips, and per-record exceptions. Now reflects only cross-source dedup; other causes are visible in the methodology log's `records_in - records_out` deltas.
- **g-index off-by-one regression-guarded** with the canonical Egghe-borrowing test case (`[10, 4, 4, 4, 4, 0] → g=5`) confirming the loop's `break` is provably safe for sorted-descending citation lists.
- **Search-router `httpx.AsyncClient` leak.** `trigger_search` was instantiating an adapter just to validate the `source` name, leaking one connection pool per request for non-PubMed sources. Pydantic's `Literal["pubmed","openalex","crossref","semanticscholar"]` already validates upstream; the redundant probe was removed.
- **Two HIGH bugs caught by reviewer audit between rounds**: cap-notice banner used the wrong arithmetic (`total` vs `result_count + duplicate_count`), and the search-step `searched_at` timestamp used `.replace(tzinfo=utc)` instead of `.astimezone(utc)` which would corrupt Postgres timezone-aware datetimes.
- **`PublicationResponse.exclusion_reason` strict Literal crashed serialization** for any legacy DB row with an unrecognized reason string, and the list endpoint's bare `except Exception: continue` silently dropped the publication. Now coerces unknown values to `"other"` via a `field_validator(mode="before")`.
- **`external_references` non-list values** (legacy JSON column with a scalar) crashed the bibliographic-coupling analysis. Now guarded with `isinstance(... , list)`.
- **JOSS authorship inconsistency.** `docs/index.md` bibtex example had the wrong author name (`Ata, Aakil` instead of `Akillioglu, Ata`). Anyone citing the project from the docs homepage would have credited the wrong person.
- **AdapterSource Literal didn't include the new Semantic Scholar adapter** — the adapter was registered but rejected by Pydantic at the search endpoint until R9. Now reachable end-to-end.

### Performance

- **N+1 elimination in the ingestion path.** `_persist_records` now bulk-prefetches Authors, Affiliations, and Keywords per batch via `WHERE name_normalized IN (...)` queries. For a 200-record batch averaging 5 authors each, this collapses ~2000 per-record SELECTs into 4 batch queries.
- **`normalize_name` memoized within a batch** so each unique string is normalized once instead of 2-3x per author per record.
- **iCite enrichment bulk-update.** Was issuing one SELECT per PMID in a loop; now a single `Publication.pmid.in_(citation_counts)` lookup updates all matching rows.
- **DB indexes for hot filters.** `Publication.query_id` (every list/analysis filter), `Publication.doi` (dedup + coupling join), `Publication.excluded` (bulk-exclude predicate), `Author.name_normalized`, `Keyword.term_normalized`, `Affiliation.country`. Critical: previously every `list_publications` call was a full table scan.
- **`joinedload(Publication.authors)`** in `analyze_authors` — was firing one SELECT per publication when iterating authors.
- **D3 cooccurrence / coauthor pairs built directly into `Counter`** instead of accumulating a list and re-counting.
- **`Math.max(...arr)` → `arr.reduce(...)`** in force-graph to avoid V8's argument limit on large co-authorship networks.

### Security

- **Pydantic `Literal` validation everywhere.** `SearchRequest.source`, `ExclusionReason`, etc. rather than free-form strings.
- **Bounded `max_results`** on `SearchRequest` (1-10000) — prevented an unbounded-memory worker DoS via a single API call.
- **PubMed XML parser hardened** with `resolve_entities=False`, `no_network=True`, `load_dtd=False`, `huge_tree=False`. Closes a latent XXE vector if a future NCBI response or compromised proxy ever returns a DOCTYPE.
- **HTTP 400 response no longer echoes user input.** `routers/analysis.py` previously reflected the raw `analysis_type` segment into the response body and any log aggregator's response-body index. Now uses a fixed string + a `%r`-repr log line that prevents CRLF expansion.
- **Frontend `window.open` everywhere uses `noopener,noreferrer`** — the export page had 6 buttons skipping these flags, which is a tabnapping vector.

### Accessibility

- Heading hierarchy fixed (`h1` on every page top), every PRISMA / sidebar / dashboard icon marked `aria-hidden` so screen readers no longer announce raw ligature names ("arrow_forward arrow_forward arrow_forward"), Material icons in action buttons all hidden, exclude-reason dropdown menu has full ARIA-menu pattern + Escape-to-close + first-item focus on open + click-outside via `click` (not `mousedown`) to avoid a known close-then-reopen race.
- **`react-hot-toast` toasts now reach assistive tech.** Default `aria-live="off"` was silencing every "Publication excluded" / "Bulk exclude failed" — success/info toasts are now `polite`, errors `assertive`.
- **Per-publication `aria-label` on exclude/include button** so 20 identical "Included" buttons on a result page can be disambiguated by screen reader.
- **Force-graph SVG** gains `role="img"` + a descriptive `aria-label` plus a visually-hidden top-10-nodes summary table — accessible alternative to the interactive D3 layout.
- **Search-progress region** is now `role="status" aria-live="polite"` — "Fetched X of Y records" announcements reach NVDA users without sighted help.
- **Pagination prev/next** carry `aria-label`s and `aria-current="page"` on the active number.
- **Cap-notice banner** uses `role="status"` and hides the warning icon from screen readers (it duplicates the visible text).

### Observability

- Module-level loggers added to every router (`projects`, `search`, `publications`, `analysis`, `export`, `adapters`) — 5 of 6 previously had none.
- Phase-transition INFO logs in `app/workers/tasks.py` — search-complete, run-complete include the record counts so an SRE can see where a stuck task is in the pipeline.
- `logger.exception` in the outer Celery exception handler attributes the traceback to the failing `query_id` for Sentry / structured aggregators.
- `bare raise` (not `raise e`) so production tracebacks point at the original failure site, not the re-raise line.

### Documentation

- `paper.md`: dedup algorithm fully described, operational 2,000-record ceiling rationalized, programmatic-access surface documented, h/g/e and field-maturity citations added (Hirsch 2005, Egghe 2006, Zhang 2009, Bettencourt & Kaur 2011, Kinney et al. 2023).
- `paper.bib`: 4 new citations.
- `CONTRIBUTING.md`: dropped the false `app/adapters/__init__.py` registration step (the registry auto-discovers; nothing to register), added an explicit "load-bearing invariants" callout for the two undocumented contracts (lowercase DOIs, explicit empty `mesh_terms` for non-PubMed adapters).
- `app/adapters/base.py`: `RawRecord` docstring rewritten with all four load-bearing invariants in one place.
- `app/adapters/registry.py`: module docstring explains the "drop a file, no registration needed" contributor workflow.
- `docs/scripting.md` (new), `docs/deploy.md` (Docker-Desktop onboarding + liveness/readiness probes), `docs/index.md` (BibTeX author name corrected).

### Removed

- **`ProjectListResponse` schema** — defined but never used, never imported. Pure dead code.
- **`SearchRequest.database` field** — duplicated `source` and was silently ignored.
- **hI-norm placeholder docstring** in `_compute_indices` — the function never returned `hI_norm`; the docstring promised a metric the code didn't compute.

### Test coverage

`pytest` is now 143 tests, up from 104 (round-0 baseline). New coverage:

- `test_health.py`: 6 tests (liveness, readiness with mocked Redis up/down, request-id round-trip, request-id generation).
- `test_adapters_semantic_scholar.py`: 15 tests covering DOI lowercase invariant, PMID propagation, ORCID URL stripping, reference lowercasing, offset-cap inclusive boundary, paginated year filter, `/paper/batch` 500-id chunking, non-list error responses.
- `test_adapters_registry.py`: regression guard for the four shipped adapters.
- `test_analysis_authors.py`: h/g/e indices, including the canonical Egghe-borrowing case `[10,4,4,4,4,0] → g=5`.
- `test_analysis_publications.py`: field_maturity logistic fit + abstain path.
- `test_analysis_citations.py`: bibliographic coupling + co-citation pair semantics.
- `test_prisma.py`: per-reason exclusion breakdown, `included_override` precedence.
- `test_routers_publications.py`: PRISMA exclusion-reason workflow.

### Planned
- Adapters: Europe PMC, arXiv, DOAJ, OpenCitations, CORE, BASE, Lens.org — see [`GOOD_FIRST_ISSUES.md`](GOOD_FIRST_ISSUES.md).
- i18n scaffold + Turkish locale ([#16](https://github.com/ata381/BibMedEd/issues/16)).
- Search CLI `--dry-run` for cost estimation ([#17](https://github.com/ata381/BibMedEd/issues/17)).
- Two-reviewer screening workflow (currently single-reviewer toggle exclusion).
- Title/abstract vs full-text screening-stage distinction (PRISMA 2020 splits these; currently one binary `excluded` flag).
- Prometheus metrics endpoint (defer until a Grafana consumer exists).
- `/api/health/detail` debug surface with row counts + Celery worker count.
- Dashboard tab a11y: switch from inline `<button>` group to the existing `Tabs` primitive.

---

## [0.1.2] — 2026-05-27

**Zenodo DOI:** [10.5281/zenodo.20404322](https://doi.org/10.5281/zenodo.20404322) · [Release](https://github.com/ata381/BibMedEd/releases/tag/v0.1.2)

Operational release that triggered the first Zenodo archive once the repo's Zenodo↔GitHub integration was enabled.

### Added
- Zenodo concept DOI ([10.5281/zenodo.20404321](https://doi.org/10.5281/zenodo.20404321)) and version DOI for v0.1.2.
- Zenodo badge in README; `doi:` field in `CITATION.cff`; DOI in the README BibTeX example.
- `docs/why-bibmeded.md` — capability comparison vs Covidence, VOSviewer, CiteSpace, Bibliometrix, pyBibX.
- `docs/case-study.md` — end-to-end worked example covering query → analyses → methodology log.

## [0.1.1] — 2026-05-27

**Zenodo DOI:** [10.5281/zenodo.20404321](https://doi.org/10.5281/zenodo.20404321) (concept) · [Release](https://github.com/ata381/BibMedEd/releases/tag/v0.1.1)

### Fixed
- Wired the maintainer's real ORCID (`0009-0005-4533-4594`) into `CITATION.cff`, `paper.md`, and `.zenodo.json`. Unblocks JOSS submission.

## [0.1.0] — 2026-05-27

**Release:** https://github.com/ata381/BibMedEd/releases/tag/v0.1.0

First tagged public release.

### Added
- **Multi-database search.** PubMed (NCBI E-utilities) and OpenAlex adapters with auto-discovery via the adapter registry.
- **Cross-source deduplication** by DOI and PMID, with normalised identifier matching (case-insensitive DOI, prefix-stripped, whitespace-trimmed PMID).
- **Six bibliometric analysis modules**: publications-over-time, author productivity, country distribution, keyword co-occurrence (case-normalised), citation impact, journal ranking.
- **Interactive D3.js networks** for co-authorship and keyword co-occurrence.
- **Reproducible methodology log** — every pipeline step recorded and exportable as a plain-text file for PRISMA Methods sections.
- **Standard exports**: `.RIS`, `.CSV`, methodology log.
- **One-command self-host**: `docker compose up` for FastAPI + Celery + Postgres + Redis + Next.js frontend.
- **One-click cloud deploy**: Render.com Blueprint.
- **Adapter SDK**: ~50-line Python contract to add any bibliographic source.
- **Project infrastructure**: CI on Python 3.12/3.13 backend, Next.js frontend build, Docker smoke, MkDocs `--strict`; Code of Conduct, security policy, contribution guide, public roadmap; issue and PR templates; JOSS paper draft.
- **Twelve `good first issue` tickets** opened to seed the contributor pipeline.

### Changed
- Dropped pandas from the analysis path; replaced with `collections.Counter` for a smaller install footprint.
- Cleanup: removed PDFs, docx, and internal dev plans from the repo tree.

### Security
- Hardened the global error handler so exception types no longer leak in API responses.
- Added `rel="noopener noreferrer"` to `window.open` in the export page (tabnabbing defence).

[Unreleased]: https://github.com/ata381/BibMedEd/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/ata381/BibMedEd/releases/tag/v0.4.0
[0.3.0]: https://github.com/ata381/BibMedEd/releases/tag/v0.3.0
[0.2.0]: https://github.com/ata381/BibMedEd/releases/tag/v0.2.0
[0.1.2]: https://github.com/ata381/BibMedEd/releases/tag/v0.1.2
[0.1.1]: https://github.com/ata381/BibMedEd/releases/tag/v0.1.1
[0.1.0]: https://github.com/ata381/BibMedEd/releases/tag/v0.1.0
