# BibMedEd

**Bibliometric Analysis Platform for Medical Education**

BibMedEd helps health professions education researchers track how they searched, screened, and analyzed the literature. Export a methods log, a PRISMA flow diagram, and reporting files you can use to prepare your manuscript.

[Analyze your files](https://ata381.github.io/BibMedEd/demo/import/){ .md-button .md-button--primary }
[Try a sample review](https://ata381.github.io/BibMedEd/demo/projects/1/results/){ .md-button }
[Install BibMedEd](deploy.md#quick-start){ .md-button }

## Import references

Already have a collection in a reference manager? Export it as UTF-8 RIS or BibTeX. You can [analyze your files](https://ata381.github.io/BibMedEd/demo/import/) without an account or installation. To explore BibMedEd without your own data, follow the [sample walkthrough](sample-review.md).

1. Choose or drop up to 50 files (`.ris`, `.bib` or `.bibtex`). The combined limits are 10 MiB and 10,000 entries before deduplication.
2. Check the preview and warnings for skipped entries. Choose **Review matches** to compare copies matched by DOI or PMID. By default BibMedEd keeps the first copy and fills missing identifiers. **Use this copy** changes the preferred metadata and keeps the screening decision. **Keep separate** creates another paper with the same initial screening decision. You can undo either action. Papers without shared identifiers may appear twice.
3. Search the list and use **Exclude** or **Restore** to adjust the collection. Choose **Analyze in browser** to see publication years, author names, journals, keywords and available citation counts. Check how many records lack each field. Two authors can share a name.
4. Choose **Download project** before leaving or refreshing. The editable `.bibmeded` file includes the parsed copies, exclusions, warnings and source filenames. You can also download the CSV of analyzed records or the standalone HTML report. The HTML report includes source filenames.

**Conflicting matches.** If the identifiers disagree, choose the matching paper or keep the copy separate. Resolve conflicts before analyzing or exporting. You can still download a project while decisions are pending. Optional exclusion reasons and your match choices stay in the project file. Undo later dependent matches first when reversing a separation.

**Resume a review.** On any device, load the [import page](https://ata381.github.io/BibMedEd/demo/import/) and choose **Open project**. Select one `.bibmeded` file. Choose **Add files** to append an updated search, then filter by **New papers** to see papers added in the latest batch. Previous decisions stay with their papers. The original import limits apply across batches. Download a new copy after editing.

**Take your references back to a reference manager.** Choose **Export references** on the review or analysis screen, check the included count and download RIS or BibTeX. List filters leave that count unchanged. Both files include the chosen copies of included papers, with normalized fields only. Keep the original exports for page ranges, volume, issue, custom fields and original citation keys. BibTeX keys are regenerated, and commas in keywords can be interpreted as separators. Reimporting files can combine papers with shared identifiers again. Reopen the project file to preserve your decisions.

**Privacy.** Browser analysis runs in memory. There is no automatic save or upload. Project files are unencrypted and can contain abstracts and excluded records. Check what you share. Keep your original exports and the database names, search dates and queries separately.

**Server projects.** On a [writable self-hosted instance](deploy.md#quick-start), **Create server project** is available for a fresh import before screening. Confirming sends all valid parsed records to your configured API for deduplication and storage. Original files, filenames and local projects stay on your device.

## Features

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

The screens below show the main steps of the workflow, from search to analysis.

### Dashboard analysis and search pipeline

The search page builds and previews the query, the results page shows PRISMA flow counts and screening, and the dashboard visualizes bibliometric indicators. Every screenshot and the README walkthrough come from the bundled synthetic sample project (13 records, 1 duplicate removed, 1 excluded, 11 analysed), captured from the [local read-only demo](deploy.md#run-the-demo-locally) (`docker compose -f docker-compose.demo.yml up`), so you can reproduce them exactly.
<p align="center">
  <img src="assets/dashboard.png" alt="BibMedEd analysis overview with publication trends, top authors, network preview and most cited publications" width="48%" loading="lazy" decoding="async">
  <img src="assets/results.png" alt="BibMedEd results review with PRISMA flow counts and a publication list" width="48%" loading="lazy" decoding="async">
</p>
<p align="center">
  <img src="assets/search.png" alt="BibMedEd search strategy page with query builder, publication years, data source and query preview" width="100%" loading="lazy" decoding="async">
</p>

## Quick Start

```bash
git clone https://github.com/ata381/BibMedEd
cd BibMedEd/bibmeded
docker compose up
```

Open [http://localhost:3000](http://localhost:3000) and start analyzing.

For first-run exploration, use **Explore sample project** on the empty workspace to populate a clearly labeled synthetic corpus and test the analysis workflow end-to-end right away. The sample remains editable like any other project; delete it and load it again whenever you want to restore the bundled dataset.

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
