# Why BibMedEd?

BibMedEd is an open-source tool for literature reviews and bibliometric analysis in health professions education. What you need to do next determines which part to use.

| If you need to… | Try this |
| --- | --- |
| Review an export from a database or reference manager | [Import files in the browser](index.md#import-references), check duplicate copies and compare abstracts that share subject terms. |
| Keep the evidence for a claim close to the paper | In the [research workspace](index.md#compare-evidence), add findings with page or section references. Compare participants, outcomes and timing before drawing conclusions. |
| Search across sources and document screening | [Run a private installation](deploy.md#quick-start). Search PubMed, OpenAlex, Crossref, Semantic Scholar, Lens.org and Europe PMC. Keep queries, screening decisions and counts together. |
| Prepare a manuscript | [Explore the sample review](sample-review.md). Download the methods log, PRISMA flow diagram, BIBLIO worksheet and PRISMA-S appendix. Verify every count and complete any missing reporting details. |

## A comparison worth making

Two medical education studies might both use simulation. A student who feels more confident today and a resident who passes a skills test four weeks later are different observations. A shared keyword helps find the papers. Checking the participants, measures and timing helps decide whether the results can be compared.

In the [browser workspace](https://ata381.github.io/BibMedEd/demo/import/), choose **View passage** on each sample row. Compare who took part, what was measured and how long after practice the measurement happened. To see the shared keyword, choose **Try an example → Analyze in browser** and select **Simulation** under **Shared topics**.

## Choosing tools for a review

- **Independent screening and adjudication.** BibMedEd records a shared screening decision. If your protocol needs two blinded votes with conflict resolution, use a dedicated screening workflow such as [Covidence](https://www.covidence.org/).
- **Network figures.** Inspect co-authorship and keyword networks in the dashboard. For a publication figure, export the records and refine the visualization in [VOSviewer](https://www.vosviewer.com/) or [Bibliometrix](https://www.bibliometrix.org/).
- **Full texts and citation management.** Keep PDFs and citation formatting in a reference manager such as [Zotero](https://www.zotero.org/). Bring RIS or BibTeX exports into BibMedEd. Abstract-based extraction cannot verify the full paper.
- **New sources and reproducible scripts.** Follow the [adapter guide](adapters.md) or use the [CLI and API](scripting.md) to work from a notebook or terminal.

## Hosting and access

The [MIT license](https://github.com/ata381/BibMedEd/blob/master/LICENSE) covers the software. The browser workspace is free and uses downloaded files for persistence. There is no hosted account or subscription to sign up for. A lab running the full stack is responsible for controlling access, operating the services and backing up its data. Review the [security model](deploy.md#security-model) before sharing an installation.

See the [case study](case-study.md) for a worked example and the [roadmap](https://github.com/ata381/BibMedEd/blob/master/ROADMAP.md) for future work.
