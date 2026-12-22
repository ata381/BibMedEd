import { expect, test } from "@playwright/test";
import { analyzeReferences, referencesCsv, referencesReport } from "../src/lib/local-analysis";
import { referencesBibtex, referencesRis } from "../src/lib/reference-export";
import { deduplicateReferences, normalizeDoi, parseReferences } from "../src/lib/references";

test("RIS reads repeated tags, folded lines, dates and explicit database identifiers", () => {
  const ris = [
    "\uFEFFTY  - JOUR", "T1  - Rural training", "      for nurses", "A1  - Çelik, Ayşe",
    "A1  - 王小明", "JF  - Nursing", "Y1  - 2021/03/15", "DO  - https://DX.DOI.ORG/10.1234/AB",
    "DB  - MEDLINE", "AN  - 000122", "N2  - First sentence.", "Second sentence.",
    "KW  - skills", "KW  - care; placements", "TC  - 0", "ER  -",
    "TY  - CONF", "TI  - Methods", "AN  - 3456", "ER  -",
    "TY  - JOUR", "TI  - Other", "PMID  - 7654", "N1  - Cited by: 42", "ER  -",
  ].join("\r\n");
  const result = parseReferences(ris, "ris");
  expect(result.warnings).toEqual([]);
  expect(result.records).toHaveLength(3);
  expect(result.records[0]).toEqual({
    format: "ris", type: "JOUR", title: "Rural training for nurses", journal: "Nursing",
    authors: ["Çelik, Ayşe", "王小明"], year: 2021, keywords: ["skills", "care", "placements"],
    doi: "10.1234/ab", pmid: "122", abstract: "First sentence. Second sentence.", citations: 0,
  });
  expect(result.records[1]).toMatchObject({ pmid: null, citations: null, year: null });
  expect(result.records[2]).toMatchObject({ pmid: "7654", citations: 42 });
});

test("RIS and BibTeX retain multiple private notes without confusing ordinary notes with citation counts", () => {
  const ris = parseReferences([
    "TY  - JOUR", "TI  - Learning", "N1  - First note", "      line two", "", "Next paragraph",
    "N1  - Cited by: 42", "N1  - Recheck p. 6.", "ER  -",
  ].join("\r\n"), "ris");
  expect(ris.records[0]).toMatchObject({ notes: ["First note\nline two\n\nNext paragraph", "Recheck p. 6."], citations: 42 });
  const bib = parseReferences([
    "@misc{a,title={Learning},note={Times cited: 0},note={A \\& B},note=\"One\" # \" more\"}",
    "@misc{b,title={Example},note={Cited by: 5; see p. 14}}",
    "@misc{c,title={Third},note={Times cited: 1}}",
  ].join("\n"), "bibtex");
  expect(bib.records[0]).toMatchObject({ notes: ["A & B", "One more"], citations: 0 });
  expect(bib.records[1]).toMatchObject({ notes: ["Cited by: 5; see p. 14"], citations: 5 });
  expect(bib.records[2].notes).toBeUndefined();
  expect(bib.warnings).toEqual([]);
});

test("folded RIS notes stay out of public fields, analysis and bibliography exports", () => {
  const folded = [
    "AB  - Private eligibility concerns", "", "AU  - Private reviewer", "KW  - Private judgment",
    "DO  - 10.1234/private", "ER  -", "TY  - JOUR", "TI  - Private title", "N1  - Private comment",
  ];
  for (const margin of ["", "    ", "\t"]) {
    const text = [
      "TY  - JOUR", "TI  - Study", "N1  - Notes\u2028Private", ...folded.map(line => "      " + line),
      "AB  - Public abstract", "AU  - Public author", "KW  - Public keyword", "ER  -",
      "TY  - JOUR", "TI  - Missing abstract", "N1  - Another note", "", "      AB  - Private details", "ER  -",
    ].map(line => margin + line).join("\r\n");
    const { records, warnings, skipped } = parseReferences(text, "ris");
    expect(skipped).toBe(0);
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      title: "Study", abstract: "Public abstract", authors: ["Public author"], keywords: ["Public keyword"],
      doi: null, notes: [["Notes\u2028Private", ...folded].join("\n")],
    });
    expect(records[1]).toMatchObject({ abstract: null, notes: ["Another note\n\nAB  - Private details"] });
    expect(warnings).toEqual([expect.stringMatching(/indented RIS tags.*review/i)]);
    const report = referencesReport(records, { imported: 2, skipped, duplicates: 0, excluded: 0, sources: ["RIS"] });
    for (const output of [referencesRis(records), referencesBibtex(records), referencesCsv(records), report,
      JSON.stringify(analyzeReferences(records)), ...warnings]) {
      expect(output).not.toMatch(/private/i);
    }
  }
});

test("inconsistent RIS margins cannot promote note continuations to public fields", () => {
  const { records, warnings } = parseReferences([
    "TY  - JOUR", "TI  - One", "  N1  - Local", "  AB  - Private text", "AB  - Actual abstract", "ER  -",
    "  TY  - JOUR", "  TI  - Two", "N1  - Local", "  AB  - Private text", "ER  -",
    "\tTY  - JOUR", "\tTI  - Three", "\tN1  - Local", "  AB  - Private text", "\tER  -",
    "TY  - JOUR", "TI  - Four", "RN  - Omitted", "      AB  - Private text", "ER  -",
  ].join("\n"), "ris");
  expect(records.map(r => r.abstract)).toEqual(["Actual abstract", null, null, null]);
  for (const record of records.slice(0, 3)) expect(record.notes).toEqual(["Local\nAB  - Private text"]);
  expect(warnings.join(" ")).toMatch(/indented RIS tags/i);
  expect(warnings.join(" ")).not.toContain("Private text");
});

test("DOIs reject unpaired Unicode surrogates while retaining valid pairs", () => {
  for (const half of ["\uD800", "\uDFFF"]) {
    const doi = "10.1234/example" + half;
    expect(normalizeDoi(doi)).toBeNull();
    const { records, warnings } = parseReferences(["TY  - JOUR", "TI  - Study", "DO  - " + doi, "ER  -"].join("\n"), "ris");
    expect(records[0].doi).toBeNull();
    expect(warnings.join(" ")).toMatch(/invalid.*identifiers/i);
  }
  expect(normalizeDoi("https://doi.org/10.1234/𠀀")).toBe("10.1234/𠀀");
});

test("omitted notes have an actionable warning without exposing their text", () => {
  const input = "@misc{a,title={Study},annote={Private annotation},note={" + "x".repeat(100001) + "},note={Kept}}";
  const result = parseReferences(input, "bibtex");
  expect(result.records[0].notes).toEqual(["Kept"]);
  expect(result.warnings.join(" ")).toMatch(/100,000/);
  expect(result.warnings.join(" ")).toContain("RIS N1 or BibTeX note");
  expect(result.warnings.join(" ")).not.toContain("Private");
});

test("BibTeX preserves nested names, quoted commas, accents and adjacent entries", () => {
  const bib = [
    "\uFEFF% @article{ignored, title={Ignore}}",
    "@comment{",
    "@book{ignored, title={Ignore}}",
    "}",
    "@STRING{org = {irrelevant}}",
    "@article(abc, TITLE = \"A {study},\" # \" in {AI}\",",
    "author = {Garc{\\'i}a, Ana and {Research and Education Group} and Zo{\\\"e} Doe},",
    "date = {2022-10-12}, journaltitle = {A \\& B},",
    "abstract = {First \\{sample\\},",
    "second {part}.}, % comment",
    "doi = {doi:10.1234/AA\\_B}, pmid = 0123, keywords = {one, two; three},",
    "citations = 20,)@inproceedings{x, title={Other}, booktitle={Workshop}, year=2020}",
  ].join("\n");
  const result = parseReferences(bib, "bibtex");
  expect(result.warnings).toEqual([]);
  expect(result.records).toHaveLength(2);
  expect(result.records[0]).toEqual({
    format: "bibtex", type: "article", title: "A study, in AI", journal: "A & B",
    authors: ["García, Ana", "Research and Education Group", "Zoë Doe"], literalAuthors: [1], year: 2022,
    abstract: "First {sample}, second part.", doi: "10.1234/aa_b", pmid: "123",
    keywords: ["one", "two", "three"], citations: 20,
  });
  expect(result.records[1]).toMatchObject({ type: "inproceedings", journal: "Workshop", year: 2020 });
});

test("BibMedEd RIS and BibTeX export conventions round-trip shared fields", () => {
  const ris = [
    "TY  - JOUR", "TI  - {AI} & training: 50% #1_$ ~^\\", "AU  - Research and Education Group",
    "AU  - Smith, J.", "JO  - Education", "PY  - 2025", "DO  - 10.1234/a_b", "AN  - pub-42",
    "UR  - https://pubmed.ncbi.nlm.nih.gov/42/", "AB  - Synthetic record", "ER  - ",
  ].join("\n");
  const bib = [
    "@article{research2025ai,",
    "  title = {\\textbraceleft{}AI\\textbraceright{} \\& training: 50\\% \\#1\\_\\$ \\textasciitilde{}\\textasciicircum{}\\textbackslash{}},",
    "  author = {{Research and Education Group} and {Smith, J.}},",
    "  journal = {Education}, year = {2025}, doi = {10.1234/a_b}, pmid = {42},",
    "  abstract = {Synthetic record}",
    "}",
  ].join("\n");
  const record = parseReferences(ris, "ris").records[0];
  expect(record.pmid).toBe("42");
  expect(parseReferences(bib, "bibtex").records).toEqual([{ ...record, format: "bibtex", type: "article", literalAuthors: [0, 1] }]);
});

test("deduplication registers secondary identifiers without changing input or matching titles", () => {
  const { records } = parseReferences([
    "@article{a,title={First},doi={10.1234/X}}",
    "@article{b,title={Second},doi={https://doi.org/10.1234/x},pmid={0123}}",
    "@article{c,title={Third},pmid=123}",
    "@article{d,title={First}}",
    "@article{e,title={First}}",
  ].join("\n"), "bibtex");
  expect(deduplicateReferences(records)).toEqual([
    { ...records[0], doi: "10.1234/x", pmid: "123" }, records[3], records[4],
  ]);
  expect(records[0].pmid).toBeNull();
  expect(deduplicateReferences([records[0], records[2], records[1]])).toEqual([records[0], records[2]]);
});

test("malformed references do not swallow later records or leak data in warnings", () => {
  const bad = parseReferences([
    "@article{bad,title={Private detail",
    "@article{missing,author={Private author}}",
    "@article{valid,title={Valid},year={n.d.},doi={private},pmid={0},citations={-2}}",
  ].join("\n"), "bibtex");
  expect(bad.skipped).toBe(2);
  expect(bad.records).toHaveLength(1);
  expect(bad.records[0]).toMatchObject({ title: "Valid", year: null, doi: null, pmid: null, citations: null });
  expect(bad.warnings.length).toBeGreaterThan(0);
  expect(bad.warnings.join(" ")).not.toMatch(/private/i);
  const ris = parseReferences("TY - JOUR\nAU - Missing title\nTY - BOOK\nTI - A title", "ris");
  expect(ris.skipped).toBe(1);
  expect(ris.records[0].title).toBe("A title");
  expect(ris.warnings.length).toBeGreaterThan(0);
  for (const text of ["", "not a reference", "TY - JOUR\nTI - Bad\0data\nER -"]) {
    expect(parseReferences(text, "ris").records).toEqual([]);
  }
});

test("recovery keeps indented BibTeX entries and ordinary @ text on a new line", () => {
  const parsed = parseReferences([
    "@article{bad,title={Unclosed",
    "  @article{b,title={Real study},year={2025}}",
    "\t@article(c,title={Other},abstract={Contact\n@research for details})",
  ].join("\n"), "bibtex");
  expect(parsed.skipped).toBe(1);
  expect(parsed.records.map((r) => r.title)).toEqual(["Real study", "Other"]);
  expect(parsed.records[1].abstract).toBe("Contact @research for details");
});

test("deep nesting is iterative, macros are never expanded and field limits are enforced", () => {
  const input = "@string{repeat=repeat # repeat}\n" +
    "@article{a,title=" + "{".repeat(20000) + "OK" + "}".repeat(20000) + ",journal=repeat}\n" +
    "@article{b,title={" + "x".repeat(10001) + "}}\n" +
    "@article{c,title={Paper}, author={" + "A and ".repeat(500) + "B}}";
  const result = parseReferences(input, "bibtex");
  expect(result.records).toHaveLength(1);
  expect(result.records[0]).toMatchObject({ title: "OK", journal: "repeat" });
  expect(result.skipped).toBe(2);
  expect(result.warnings.length).toBeGreaterThan(0);
});

test("the entry cap includes invalid references", () => {
  expect(() => parseReferences("TY - JOUR\nER -\n".repeat(10000) + "TY - JOUR\nTI - One\nER -", "ris"))
    .toThrow(RangeError);
});
