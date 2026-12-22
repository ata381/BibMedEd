# Case Study: AI in Undergraduate Medical Education (2014–2024)

!!! note "Illustrative walkthrough, not a real study"
    Every figure on this page (hit counts, dedup counts, timestamps, growth rates) is hypothetical and chosen to show what each step looks like. None of it comes from an actual BibMedEd run or a published study. Your own numbers will differ.

> A worked example showing how a medical-education researcher could use BibMedEd to go from a research question to a deduplicated dataset, six analyses, two network visualisations, and a PRISMA-ready methodology log.

This case study uses a plausible research question — *"How has AI been integrated into undergraduate medical-education curricula over the last decade?"* — and walks through every step you would actually run. Screenshots correspond to the UI shown on the [review guide tour](guide.md#user-interface-tour).

## 1. Frame the research question

Reviews live or die on the question's PICO-style structure. For a bibliometric scope (rather than effectiveness synthesis), we relax PICO into a search-friendly form:

| Element | Value |
|---|---|
| Population | Undergraduate medical students / curricula |
| Concept | Artificial intelligence, machine learning, large language models |
| Context | Education, curriculum, training |
| Timeframe | 2014–2024 (last decade) |
| Languages | English (recall pre-filter) |

This becomes our query string:

```
("artificial intelligence" OR "machine learning" OR "large language models")
AND ("medical education" OR "medical curriculum" OR "medical students")
AND education[Filter]
```

## 2. Create the project

In BibMedEd's UI, **New project → name it "AI in UME 2014-2024"**. Choose one source for the first run — here we start with **PubMed**. PubMed, OpenAlex, CrossRef, Semantic Scholar, Lens.org, and Europe PMC all ship by default; Lens searches require an API token. Other sources are [open contribution issues](https://github.com/ata381/BibMedEd/issues?q=is%3Aissue+is%3Aopen+label%3Aadapter) if you want broader coverage.

Paste the query into the search box and run it once per source you want to include. Each run is dispatched to a Celery worker, and records from later runs are deduplicated against the project's existing corpus. For scripted multi-source runs, see the [programmatic-access guide](scripting.md).

What's happening under the hood:
- Each adapter's `search()` returns total counts and IDs.
- Each adapter's `fetch()` pages the records and maps them to a unified `RawRecord` dataclass.
- Every step is recorded into the methodology log with a timestamp.

For this hypothetical example, assume PubMed returns ~3,200 hits and a subsequent OpenAlex run returns ~5,800. Cross-source dedup runs automatically as the records enter the same project.

## 3. Dedup and inspect

Cross-source dedup keys on `external_ids.doi` and `external_ids.pmid` — both normalised (lower-case DOI with `https://doi.org/` prefix stripped, whitespace-trimmed PMID). In this hypothetical scenario the dedup pass removes ~2,400 records (mostly OpenAlex records that already have a PMID and matched a PubMed hit).

Hypothetical final dataset: ~6,600 unique publications. The results table is sortable by year, citation count, journal, and source. Click any row for the full abstract and identifiers.

> **Tip:** the default result cap is 2,000. API and CLI users can pass `max_results` up to 10,000; the UI currently uses the default. For PubMed searches with a cap below 10,000, the results page tells you when the upstream count exceeded what was fetched. For the other sources, and for PubMed at 10,000, a truncated search currently shows no warning ([#151](https://github.com/ata381/BibMedEd/issues/151)): if "Records identified" equals the cap exactly, treat the set as truncated and check the full count with `bibmeded search --dry-run`. See [Troubleshooting](troubleshooting.md#did-my-search-hit-the-2000-record-cap).

## 4. Screen by citation threshold (optional)

For a scoping-style bibliometric review where citation impact matters, you can bulk-exclude papers below a citation threshold from the results page. Every exclusion goes into the screening decision log, and the methodology log's "Screening decision history" section lists each bulk exclusion with its threshold, the number of records it removed and when it ran, so you don't have to remember the magic number when writing Methods. The per-decision log is a CSV in the export bundle.

For this case study we leave everything in.

## 5. Run the six analyses

From the project dashboard, click **Run all analyses**. BibMedEd executes:

1. **Publications over time** — yearly counts, growth rates, cumulative curve. Expectation for this query: explosive growth post-2022 (ChatGPT release).
2. **Author productivity** — top authors by publication count and h-index proxy (citation-weighted ranking on this subset).
3. **Country distribution** — affiliations parsed with case-insensitive country extraction (the [analysis cleaning service](https://github.com/ata381/BibMedEd/blob/master/bibmeded/bibmeded/services/cleaning.py) handles variants like "USA" vs "United States" vs "U.S.").
4. **Keyword co-occurrence** — MeSH terms and author keywords, case-normalised so "AI" and "ai" don't double-count. D3 network of the top-30.
5. **Citation impact** — distribution of citation counts, highly-cited papers list, journal-weighted impact.
6. **Journal ranking** — publication counts, normalised by quartile if available.

Each analysis is rendered as a chart + table on the dashboard. Click into any node on the D3 networks to filter the underlying table.

## 6. Export

From the **Export** page:

- **.RIS** — feeds straight into Zotero, EndNote, or Mendeley.
- **.CSV** — for ad-hoc analysis in pandas, R, or Excel.
- **Methodology log** — a plain-text file like the sample below (all values illustrative). Cite it as supplementary material in your PRISMA Methods section.
- **PRISMA 2020 flow diagram** — `GET /api/projects/{id}/export/prisma` returns an SVG of the identified → screened → included pipeline with per-source breakdown, derived directly from the methodology log. Drop it into your Supplementary Figure section without re-typing the counts.

```
# Illustrative sample: hypothetical values, not output from a real run
BibMedEd methodology log — Project: AI in UME 2014-2024
Generated: 2026-05-27T14:22:11Z
DOI of software: 10.5281/zenodo.20404321

Step  Time            Action                          Details
1     2026-05-27 14:05  search.start                  query="(artificial intelligence...) AND (medical education...)", source=pubmed, date_from=2014-01-01, date_to=2024-12-31
2     2026-05-27 14:05  adapter.pubmed.search         total=3204, batch_size=200
3     2026-05-27 14:07  adapter.pubmed.fetch.complete records=3204, errors=0
4     2026-05-27 14:08  search.start                  query="(artificial intelligence...) AND (medical education...)", source=openalex, date_from=2014-01-01, date_to=2024-12-31
5     2026-05-27 14:08  adapter.openalex.search       total=5821, batch_size=200
6     2026-05-27 14:11  adapter.openalex.fetch.complete records=5821, errors=0
7     2026-05-27 14:12  dedup.cross_source            input=9025, output=6612, removed_by_doi=1980, removed_by_pmid=433
8     2026-05-27 14:12  analysis.publications.run     yearly_counts=[...], total=6612, growth_rate_2022_2023=187.4
9     2026-05-27 14:13  analysis.authors.run          unique=18421, top_5=[...]
... (one line per step, no manual transcription required)
```

This file is the part most researchers find surprisingly useful. [PRISMA 2020](https://doi.org/10.1136/bmj.n71) items 7 (search strategy) and 9 (deduplication process) are answered by lines you don't have to write yourself.

The [reporting exports](scripting.md#biblio-worksheet-and-prisma-s-search-appendix)
give you a starting point for the methods supplement. For example, the bundled
synthetic sample fills BIBLIO item 6 with its recorded source, `BibMedEd sample dataset`.
Item 10 reports one synthetic duplicate removed and a title-and-abstract
exclusion for the wrong population. Item 13 shows 11 included records.
The PRISMA-S appendix labels the sample as synthetic and gives its 13 input
records separately from upstream matches, which were never recorded.

## 7. Write up

Cite BibMedEd in your paper's Methods section:

> Bibliometric data were retrieved via BibMedEd (v0.2.0; Akillioglu, 2026; doi:10.5281/zenodo.20404321), an open-source platform that performs multi-source bibliographic search, automated cross-source deduplication via DOI and PMID, and bibliometric analysis. The full pipeline — search query, source order, retrieval timestamps, deduplication counts, and exclusion filters — is recorded in the BibMedEd methodology log supplied as Supplementary File S1.

That's the workflow: every step is reproducible because every step is logged.

## Reproducing this case study

Once you have the stack running ([deploy guide](deploy.md)):

1. New project: *AI in UME 2014-2024*.
2. Source: PubMed; repeat the run with OpenAlex if you want the cross-source corpus described above.
3. Query (paste in full):
   ```
   ("artificial intelligence" OR "machine learning" OR "large language models")
   AND ("medical education" OR "medical curriculum" OR "medical students")
   AND education[Filter]
   ```
4. Date range: 2014-01-01 to 2024-12-31.
5. Run all analyses; export methodology log.

Your numbers will differ from the hypothetical figures above (PubMed and OpenAlex are live and growing) — that's the point. The query and the methodology log are what you cite, not the snapshot.

## Want a different worked example?

If you've run a bibliometric study with BibMedEd, a one-page case-study contribution is one of the highest-leverage PRs you can send. See [CONTRIBUTING.md](https://github.com/ata381/BibMedEd/blob/master/CONTRIBUTING.md) — "Improve docs and examples". Real-world studies (with real numbers) double as marketing and as tutorial material; they will be linked from this page.

Citation-threshold screening excludes only records with a recorded count at or below the threshold. Missing citation counts are kept. The confirmation dialog reports both counts across the whole project, and the methodology log records the threshold and how many records were kept for missing counts. Citation enrichment currently comes from NIH iCite for PubMed records. Older screening audit entries retain their original missing-count policy.
