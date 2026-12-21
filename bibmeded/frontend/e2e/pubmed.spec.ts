import { expect, test } from "@playwright/test";
import { parseReferences } from "../src/lib/references";

test("PubMed keeps publication metadata, paired names and group credits without counting collaborators", () => {
  const result = parseReferences([
    "\uFEFFPMID- 000123", "OWN - NLM", "DP  - 2025 Winter", "DEP - 20241231",
    "TI  - Feedback after simulation", "      in medical education.",
    "LID - S1234-5000 [pii]", "LID - 10.1234/Sim [doi]",
    "AB  - BACKGROUND: Residents", "      received feedback.", "      METHODS: Interviews.",
    "FAU - Çelik, Ayşe", "AU  - Çelik A", "AUID- ORCID: 0000-0000-0000-0000",
    "AD  - Example College.", "FAU - Li, Ann", "AU  - Li A", "CN  - Training Consortium",
    "PT  - Comparative Study", "PT  - Journal Article", "JT  - Journal of", "      Medical Education",
    "TA  - J Med Educ", "MH  - *Education, Medical/methods", "OT  - simulation",
    "MH  - Physicians/*education", "FIR - Doe, Alex", "IR  - Doe A",
    "RF  - 21", "AID - 1234567 [pii]", "AID - 10.1234/SIM [doi]", "",
  ].join("\r\n"), "pubmed");
  expect(result.warnings).toEqual([]);
  expect(result.records).toEqual([{
    format: "pubmed", title: "Feedback after simulation in medical education.",
    authors: ["Çelik, Ayşe", "Li, Ann", "Training Consortium"], literalAuthors: [2],
    abstract: "BACKGROUND: Residents received feedback. METHODS: Interviews.",
    journal: "Journal of Medical Education", type: "Journal Article", year: 2025,
    pmid: "123", doi: "10.1234/sim", citations: null,
    keywords: ["simulation", "Education, Medical", "Physicians"], indexedKeywords: [1, 2],
  }]);
});

test("PubMed separates adjacent records, handles missing full names, old dates and electronic dates", () => {
  const result = parseReferences([
    "PMID- 1", "TT  - Teaching", "AU  - Diaz T", "CN  - Teaching Group",
    "FAU - Wang, Lei", "AU  - Wang L", "DP  - 1998-1999", "TA  - Med Educ", "PT  - Review",
    "PMID - 2", "TI  - Research training", "DEP - 20230115", "OAB - Other abstract",
    "AID - 1234 [pii]", "LID - https://doi.org/10.2345/Train [doi]", "",
    "PMID- 3", "BTI - Case studies", "ED  - Editor A", "EDAT- 2024/01/01 06:00",
  ].join("\n"), "pubmed");
  expect(result.warnings).toEqual([]);
  expect(result.records).toMatchObject([
    { title: "Teaching", pmid: "1", year: 1998, journal: "Med Educ", type: "Review",
      authors: ["Diaz T", "Teaching Group", "Wang, Lei"], literalAuthors: [1] },
    { title: "Research training", pmid: "2", doi: "10.2345/train", year: 2023, abstract: "Other abstract" },
    { title: "Case studies", pmid: "3", year: null, doi: null, authors: [] },
  ]);
});

test("PubMed warns about malformed records and identifiers without exposing private data", () => {
  const result = parseReferences([
    "TI  - Private header", "", "PMID- 1", "AU  - Private Author", "",
    "PMID- invalid", "TI  - Usable study", "DP  - undated", "AID - private [doi]",
    "LID - 10.9999/Working [doi]", "Private untagged line",
    "PMID- 4", "TI  - Final study", "AID - 10.2345/other [pii]",
  ].join("\n"), "pubmed");
  expect(result.skipped).toBe(2);
  expect(result.records).toMatchObject([
    { title: "Usable study", pmid: null, doi: "10.9999/working", year: null },
    { title: "Final study", pmid: "4", doi: null },
  ]);
  expect(result.warnings.join(" ")).toMatch(/Citation Manager/);
  expect(result.warnings.join(" ")).toMatch(/DOI/);
  expect(result.warnings.join(" ")).not.toMatch(/private/i);
});

test("PubMed counts invalid and over-limit entries toward the file limit", () => {
  const result = parseReferences("PMID- 1\nTI  - Oversized\n" + "AU  - Smith A\n".repeat(501) +
    "PMID- 2\nTI  - Long\nAB  - " + "X".repeat(100001) + "\nPMID- 3\nTI  - Short", "pubmed");
  expect(result.skipped).toBe(2);
  expect(result.records).toMatchObject([{ title: "Short" }]);
  expect(() => parseReferences("PMID- 1\n".repeat(10001), "pubmed")).toThrow(RangeError);
});
