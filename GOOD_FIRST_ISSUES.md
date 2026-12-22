# Good First Contributions

Start with the [open good first issues](https://github.com/ata381/BibMedEd/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Check the issue for current status and assignments before writing code.

- **Accessibility testing** · [Extend axe scans to additional screens](https://github.com/ata381/BibMedEd/issues/89).
- **Data visualization** · [Prevent overlapping network labels](https://github.com/ata381/BibMedEd/issues/95).
- **Python** · [Add an arXiv adapter](https://github.com/ata381/BibMedEd/issues/9) with offline fixtures, parsing and pagination tests and a short setup guide.

## Claim an issue

1. Choose one open, unclaimed task.
2. Leave a comment describing your approach or asking about the acceptance criteria.
3. If no issue exists, open an [adapter request](https://github.com/ata381/BibMedEd/issues/new?template=adapter_request.yml) and tick the claim checkbox.
4. Open a PR linked to the issue. Include tests for the change and use offline fixtures for adapters.

Open items have one active owner at a time. The claim rules (when an issue is assigned, how many claims you can hold, and release after 14 days without a linked draft PR) are in [Claiming an issue](CONTRIBUTING.md#claiming-an-issue), and the maintainer [response times](CONTRIBUTING.md#response-times) are in the same file.

For new sources, start with the [adapter guide](https://ata381.github.io/BibMedEd/adapters/). See [the existing adapters](bibmeded/bibmeded/adapters/) for implementation examples.

## Open-access sources (no API key needed)

| Source | API | Notes | Status |
|---|---|---|---|
| **arXiv** | <https://info.arxiv.org/help/api/index.html> | Preprints relevant to med-AI / informatics papers. | [#9](https://github.com/ata381/BibMedEd/issues/9) |
| **OpenCitations** | <https://opencitations.net/index/api/v2> | Citation links by DOI; pairs well with CrossRef. | [#11](https://github.com/ata381/BibMedEd/issues/11) |

## API-key sources (free tier available)

| Source | API | Notes | Status |
|---|---|---|---|
| **Dimensions** | <https://docs.dimensions.ai/dsl/> | Strong grant + clinical-trial linkage. Free for non-commercial. | [#69](https://github.com/ata381/BibMedEd/issues/69) |

## Institutional / paid sources

| Source | API | Notes | Status |
|---|---|---|---|
| **Scopus (Elsevier)** | <https://dev.elsevier.com/sc_apis.html> | Most-requested commercial source. Requires institutional key. | Open |
| **Web of Science** | <https://developer.clarivate.com/apis/wos> | Citation-network gold standard. Institutional access. | Open |

## Other project ideas

- **Strategic diagram (thematic quadrants)** — [#92](https://github.com/ata381/BibMedEd/issues/92)
- **Locale-aware date parsing** in `bibmeded/services/cleaning.py`: currently assumes ISO; some adapters emit `DD-MM-YYYY`.

For an untracked idea above, open a [feature request](https://github.com/ata381/BibMedEd/issues/new?template=feature_request.yml) before starting so the scope can be agreed.

## Open a pull request

Fork the repository, branch from `master` and follow the [testing instructions](CONTRIBUTING.md) for the part you change. Use the PR template to explain what you checked and link to the issue with `Closes #N`.
