# Compare findings across papers { .review-title }

Build a medical education evidence matrix from your references. Compare methods, populations and outcomes while keeping each finding with its paper.

[Start or resume a review](https://ata381.github.io/BibMedEd/demo/import/){ .md-button .md-button--primary .review-start }

Free in your browser. No sign-up or installation. [Download your project](#save-and-share-a-review) before closing the tab.

<a href="https://ata381.github.io/BibMedEd/demo/import/">
  <picture>
    <source media="(max-width: 560px)" srcset="assets/sample-evidence-mobile.png">
    <img src="assets/sample-evidence-matrix.png" alt="Open the sample matrix. The highlighted sentence reports increased confidence in 32 of 40 students in a fictional study.">
  </picture>
</a>

No reference files yet? [Practice with fictional papers](#practice-without-importing-files).

## Import references

1. Select **Choose files** and open a reference file from PubMed, Scopus, Web of Science or your reference manager. [Include abstracts](#prepare-your-files) when available. Keep PDFs in your reference manager.
2. **Start with paper 01** opens the first paper. Write one finding and its page or section, then choose **Save finding**. To work on another paper, use **Add finding** under its title.
3. **See in matrix** takes you to the result. Choose **Edit study** under the paper title to fill in methods, population and outcomes. A dash means you have yet to enter a value.

### Practice without importing files

In the [browser workspace](https://ata381.github.io/BibMedEd/demo/import/), choose **View passage** under the confidence finding. The fictional study reports how students felt. The next sentence tells you the authors never assessed clinical performance.

Choose **Try an example** to practice with the two preview papers and a third fictional study. Select **Start with paper 01**, check the prepared draft against the abstract, then choose **Save finding → See in matrix**. Only the finding is filled in. Use **Edit study** to add the other fields.

To switch to your papers, choose **Leave example** at the top. **Discard example** clears practice edits if prompted. You can also download the practice project first. The [PRISMA demo](sample-review.md) is a separate, read-only example of screening and reports.

### Prepare your files

| Source | Export | Fields to include |
|---|---|---|
| [PubMed](https://pubmed.ncbi.nlm.nih.gov/help/#citation-manager) | **Send to → Citation Manager → Create file** (`.nbib`) | The reader uses the PMID, article title, authors, journal, dates, DOI, abstract, other terms and MeSH headings when available. |
| Scopus | **CSV** (`.csv`), comma-delimited with English headings | Select the title and source title. Include authors, DOI, PubMed ID, year, document type, citation count, abstract and keywords when available. |
| [Web of Science](https://webofscience.zendesk.com/hc/en-us/articles/20135124532113-Search-Results) | **Plain Text File** (`.txt`) with **Full Record** | Tagged records start with `PT` and end with `ER`. Include full names, abstracts, identifiers and keywords. |
| Reference manager | **RIS** (`.ris`) or **BibTeX** (`.bib` or `.bibtex`) | Select the papers or collection and include abstracts and keywords in the export. |

Use the database's original UTF-8 export. Use the supported export formats instead of generic spreadsheets, standalone notes or PDFs. Ordinary RIS `N1` and BibTeX `note` fields stay attached to their source copies. Check import warnings and keep the original exports. For Scopus, keep the Title column and at least one of Source title, Cited by, Author full names, Author(s) ID or EID. Renaming a file does not convert it.

### Review the collection

1. Choose or drop up to 50 files in any combination of the formats above. The combined limits are 10 MiB and 10,000 entries before deduplication.
2. Check the preview and warnings for skipped entries. Choose **Review matches** to compare copies matched by DOI or PMID. By default BibMedEd keeps the first copy and fills missing identifiers. **Use this copy** changes the preferred metadata and keeps the screening decision. **Keep separate** creates another paper with the same initial screening decision. You can undo either action. Papers without shared identifiers may appear twice.
3. Search the list and use **Exclude** or **Restore** to adjust the collection. Choose **Analyze in browser** to see publication years, author names, journals, keywords and available citation counts. Check how many records lack each field. Two authors can share a name.
4. Choose **Download project** before leaving or refreshing. The editable `.bibmeded` file includes the parsed copies, exclusions, warnings and source filenames. You can also download the CSV of analyzed records or the standalone HTML report. The HTML report includes source filenames and file formats.

**Explore shared topics.** A topic appears when at least two included papers have the same term after normalizing case and spacing. BibMedEd uses the preferred copy of each paper. The labels show whether a term comes from PubMed MeSH descriptors (without subheadings), other PubMed terms, Scopus author or index keywords, Web of Science author keywords or Keywords Plus. Related terms with different wording stay separate. The importer skips cited reference lists. A shared term tells you nothing about whether one paper cited another. Check the original papers to judge whether their findings are comparable. The topic selection only changes what you see.

**Citation coverage.** Scopus uses Cited by and Web of Science uses `TC` (Core Collection). PubMed files lack citation counts. Missing counts remain unknown. Counts can vary by database and export date. Selecting a different preferred copy can change the total.

**Conflicting matches.** If the identifiers disagree, choose the matching paper or keep the copy separate. Resolve conflicts before analyzing or exporting. You can still download a project while decisions are pending. Optional exclusion reasons and your match choices stay in the project file. Undo later dependent matches first when reversing a separation.

**Update a review.** Choose **Add files** to append an updated search, then filter by **New papers** to see papers added in the latest batch. Previous decisions stay with their papers. The original import limits apply across batches. Download a new copy after editing.

**Take your references back to a reference manager.** Choose **Export references** on the review or analysis screen, check the included count and download RIS or BibTeX. List filters leave that count unchanged. Both files include the chosen copies of included papers, with normalized fields only. Keep the original exports for page ranges, volume, issue, custom fields and original citation keys. BibTeX keys are regenerated. BibMedEd groups keywords containing commas in braces for BibTeX. RIS and BibTeX combine author and index terms. Reimporting files can combine papers with shared identifiers again. Reopen the project file to preserve your decisions and term origins.

### Compare evidence

In **Papers**, choose **Add finding** for each result you want to keep. Record a page or section, add a theme and mark exact quotations. Search for words from your own notes, the abstract or imported annotations. Notes stay with the source copy when you review duplicates. A manual finding retains the location you enter. Selecting words in an abstract or checking **Direct quote** does not create a **View passage** link.

Open **Evidence matrix → Edit study** to record the design, participants and study status. Choose **Planned study** for a protocol without results, **Results reported** for a paper with observed results, or **Unknown** if the abstract leaves this unclear.

- **Outcomes** describe what was measured and when. Select **Add outcome** to record up to three distinct measures, such as confidence immediately after training and clinical skills four weeks later.
- **Findings** describe what happened. Record the authors’ conclusion separately so it stays visible alongside the numbers. Use **Add finding** for additional results beyond the three an extraction can suggest. For a protocol, keep questions in the notes.
- **View passage** shows the supporting sentence for a linked entry from the practice draft or an approved extraction. When changing a value, unlink a passage if it no longer supports your edit.

Empty cells mean that the researcher has not recorded a value. Excluding a paper hides it from the matrix and evidence CSV. Restoring it brings back its entries.

#### Check a proposed extraction

1. Choose **Try an example → Evidence matrix → AI extraction → Review example**. This exercise uses prewritten suggestions and fictional studies.
2. Check the highlighted words against the suggested value. The example reports that 32 of 40 students felt more confident. It says nothing about whether their performance improved.
3. **Approve**, **Reject** or edit the wording and choose **Approve edit**. Changing an approved value during review makes it pending again. Approve or reject a proposed status, then use **Edit study** for any correction. Check the full abstract for missing measures, dates and comparisons. A matching passage can still omit important details.
4. Choose **Save approved**. If suggestions remain pending, confirm that you want to discard them. **View passage** reopens the excerpt from the original abstract. The matrix preserves existing entries.
5. Choose **Download project**, check that the file arrived, then choose **I saved the file** if prompted. Further edits turn the unsaved work warning back on.

![Comparing an example finding with its original abstract](assets/evidence-review.png)

For real imports, the optional on-device path needs a [compatible browser model](https://developer.chrome.com/docs/ai/prompt-api) and an English abstract. The app asks before a model download. Manual entry remains available for missing abstracts, unsupported browsers and full-text findings. The **Analyze in browser** charts use bibliographic counts and keyword matches independently of AI.

On a [configured private installation](deploy.md#optional-abstract-extraction-on-a-private-host), authorized reviewers can choose **Process abstracts → With the server**. Check the selected papers and the operator's data policy before consenting and choosing **Send and extract**. The server receives one abstract and source ID per request. Its local model receives the abstract alone. The server checks that each suggestion uses words from the cited passage. Review the context and save the entries you approve. This action does not create or update a server project. Server extraction is disabled by default and unavailable in the public demo.

### Save and share a review

**Save finding** and **Save approved** change the open review. There is no automatic cloud save.

1. Choose **Download project** or **Download to keep changes**. Check your downloads for `review.bibmeded` (`example.bibmeded` in practice). If prompted, **I saved the file** acknowledges the download and clears the warning until the next edit.
2. Keep the original tab open. In a fresh tab, go to the [workspace](https://ata381.github.io/BibMedEd/demo/import/) and choose **Open project**. Select the latest `.bibmeded` file. To switch devices, transfer it privately first.
3. The review reopens in **Papers**. Check your saved notes or choose **Evidence matrix**. After further edits, download a new copy.

| Download | What it contains |
| --- | --- |
| **Download project** | Editable, unencrypted `.bibmeded` file with all source copies, filenames, notes, exclusions and saved evidence. Keep it private. |
| **Export evidence CSV** | A spreadsheet for analysis. It cannot reopen the review. Includes matching papers across all pages, recorded values and any linked passages. Raw imported notes stay in the project. |
| **Export references** | Cleaned RIS or BibTeX for all included references. The export omits the private research notes. |

Saved entries and filters remain in memory during Back and Forward navigation within the app. Download before reloading or closing the tab. Server backups do not cover the open tab or your local downloads. Keep original exports and record the database names, dates and search terms separately.

**Older RIS imports.** If a private note contained indented lines resembling RIS tags, an older importer could have mistaken them for public metadata. Check the abstract, authors and keywords before sharing or processing the paper. Keep a backup and reimport affected records from the original RIS in a separate review. Reopening an existing project cannot recover the original field boundaries.

**Project compatibility.** The workspace opens versions 1 through 5 and saves version 5. Earlier notes and linked passages stay attached to their original copies. Version 5 adds study status, multiple outcomes and a separate conclusion. An earlier app may reject a newer file. Keep your original project. Notes omitted by an older importer require the original reference export.

**Self-hosted updates.** Update the web app, API and workers together before importing database files. Scopus and Web of Science index terms use the new `index_keyword` type, which older workers cannot read. Existing database tables need no changes.

**Server projects.** On a [writable self-hosted instance](deploy.md#quick-start), **Create server project** is available for a fresh import before screening, duplicate decisions or research entries. Confirming sends the parsed bibliographic records, including abstracts, to your configured API for deduplication and storage. The server keeps first-copy metadata and per-format counts. The source labels describe imported files. Keep the original search details separately. Original files, filenames, imported annotations and research notes stay on your device.

## Features

The following tools require a [self-hosted installation](deploy.md#quick-start). To see the screening process and reports without installing anything, use the [read-only PRISMA demo](sample-review.md).

- **Multi-database search** — Query PubMed, OpenAlex, CrossRef, Semantic Scholar, Lens.org, and Europe PMC
- **Automated deduplication** — Cross-database dedup by DOI and PMID
- **Six analysis modules** — Publications, authors, countries, keywords, citations, journals
- **Interactive visualizations** — D3.js co-authorship and keyword co-occurrence networks
- **Reproducible methodology** — Every pipeline step logged and exportable as a citable `.txt` file
- **Standard exports** — .RIS (Zotero/EndNote), .CSV (Excel/Sheets), Web of Science plain text (VOSviewer/Bibliometrix), methodology log

## Search and screen your own papers

Start a project and enter your publication dates, or leave either boundary blank. In the query builder, enter one or two topics and check the preview. PubMed uses the exact project dates for unchanged years. Other sources use whole calendar years. A raw query applies only the dates you write into it.

In **Results**, expand an abstract or open the original paper using its DOI or PMID. Search across the entire project by title, abstract, author or identifier. Choose **Include** to confirm a record or **Exclude** to record a reason. **Resume screening** shows only undecided papers. Keyboard users can press Enter on Exclude, use the arrow keys to select a reason and press Enter to save.

**Undecided records remain in analysis and exports until excluded.** Review progress belongs to the project and is shared by the team. Check the project-wide PRISMA counts and any retrieval warnings before reporting. A missing citation count appears as **Unknown** and is left alone by bulk exclusion.

## User Interface Tour

The screens below show the self-hosted workflow, from search to analysis.

### Dashboard analysis and search pipeline

The search page builds and previews the query, the results page shows PRISMA flow counts and screening, and the dashboard visualizes bibliometric indicators. The dashboard images and animated walkthrough come from the bundled synthetic sample project (13 records, 1 duplicate removed, 1 excluded, 11 analysed), captured from the [local read-only demo](deploy.md#run-the-demo-locally) (`docker compose -f docker-compose.demo.yml up`), so you can reproduce them exactly.
<p align="center">
  <img src="assets/dashboard.png" alt="BibMedEd analysis overview with publication trends, top authors, network preview and most cited publications" width="48%" loading="lazy" decoding="async">
  <img src="assets/results.png" alt="BibMedEd results review with PRISMA flow counts and a publication list" width="48%" loading="lazy" decoding="async">
</p>
<p align="center">
  <img src="assets/search.png" alt="BibMedEd search strategy page with query builder, publication years, data source and query preview" width="100%" loading="lazy" decoding="async">
</p>

## Quick Start

Read the [security model](deploy.md#security-model) and follow the [Docker installation steps](deploy.md#quick-start) to run your own searches. The writable application is for a trusted team on a private installation.

On a new private installation, choose **Explore sample project** to try the workflow with synthetic records. You can edit that project or delete it and load a fresh copy.

See the [Self-Hosting Guide](deploy.md) for configuration options. If something does not work, see [Troubleshooting & FAQ](troubleshooting.md).

## Extend It

BibMedEd uses a plug-and-play adapter pattern. A new data source starts with one focused Python module plus fixture-based tests and any source-specific setup notes. See the [Writing Adapters](adapters.md) guide.

## Join the community

Researchers can share workflow feedback, and developers can claim a focused adapter or starter issue. See the [community page](community.md) for the shortest path.

## Cite

If you use BibMedEd in your research, please cite:

```bibtex
@software{bibmeded,
  title={BibMedEd: Bibliometric Analysis Platform for Medical Education},
  author={Akillioglu, Ata},
  year={2026},
  url={https://github.com/ata381/BibMedEd},
  doi={10.5281/zenodo.20404321}
}
```

The canonical machine-readable citation is [`CITATION.cff`](https://github.com/ata381/BibMedEd/blob/master/CITATION.cff) — GitHub's "Cite this repository" button generates BibTeX from it automatically.

## License

[MIT](https://github.com/ata381/BibMedEd/blob/master/LICENSE)
