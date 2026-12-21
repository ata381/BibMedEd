import { expect, test } from "@playwright/test";
import { referencesBibtex, referencesRis } from "../src/lib/reference-export";
import { parseReferences, type ReferenceRecord } from "../src/lib/references";
import { emptyProject } from "../src/lib/project-types";
import { projectBlob, readProject } from "../src/lib/project-file";
import { readFiles } from "../src/app/import/files";

const paper: ReferenceRecord = {
  format: "ris", type: "JOUR", title: "The impact of {AI} & feedback", year: 2025,
  authors: ["Öztürk, İpek", "Research and Education Group", "王小明"],
  journal: "Education", doi: "10.1234/abc_def", pmid: "123",
  abstract: "50% #1_$ ~^\\", citations: 0, keywords: ["care", "A & B"],
};
const book: ReferenceRecord = {
  format: "bibtex", type: "book", title: "研修", year: null,
  authors: [], journal: null, doi: null, pmid: null, abstract: null, citations: null, keywords: [],
};

test("database publication types export to RIS and BibTeX without inventing article types", () => {
  for (const [format, type, ris, bib] of [
    ["pubmed", "Journal Article", "JOUR", "article"],
    ["pubmed", "Randomized Controlled Trial", "JOUR", "article"],
    ["scopus", "Conference Paper", "CPAPER", "inproceedings"],
    ["scopus", "Book Chapter", "CHAP", "incollection"],
    ["wos", "Review; Early Access", "JOUR", "article"],
    ["wos", "Unrecognized", "GEN", "misc"],
  ] as const) {
    const records = [{ ...paper, format, type }];
    expect(referencesRis(records)).toContain("TY  - " + ris);
    expect(referencesBibtex(records)).toContain("@" + bib + "{");
  }
});

test("cleaned RIS writes ordered single-line tags and preserves zero and missing counts", () => {
  const ris = referencesRis([paper, book]);
  expect(ris).toBe([
    "TY  - JOUR", "TI  - The impact of {AI} & feedback",
    "AU  - Öztürk, İpek", "AU  - Research and Education Group", "AU  - 王小明",
    "JO  - Education", "PY  - 2025", "DO  - 10.1234/abc_def",
    "UR  - https://pubmed.ncbi.nlm.nih.gov/123/", "N1  - Times cited: 0",
    "AB  - 50% #1_$ ~^\\", "KW  - care", "KW  - A & B", "ER  - ", "",
    "TY  - BOOK", "TI  - 研修", "ER  - ", "",
  ].join("\n"));
  expect(parseReferences(ris, "ris")).toEqual({
    records: [paper, { ...book, format: "ris", type: "BOOK" }], skipped: 0, warnings: [],
  });
});

test("cleaned BibTeX protects author boundaries and escapes text exactly once", () => {
  const bib = referencesBibtex([paper, book]);
  expect(bib).toBe([
    "@article{ozturk2025impact,",
    "  title = {The impact of \\textbraceleft{}AI\\textbraceright{} \\& feedback},",
    "  author = {Öztürk, İpek and {Research and Education Group} and 王小明},",
    "  journal = {Education},",
    "  year = {2025},",
    "  doi = {10.1234/abc_def},",
    "  pmid = {123},",
    "  abstract = {50\\% \\#1\\_\\$ \\textasciitilde{}\\textasciicircum{}\\textbackslash{}},",
    "  citations = {0},",
    "  keywords = {care; A \\& B}",
    "}", "",
    "@book{unknownnodateuntitled,",
    "  title = {研修}",
    "}", "",
  ].join("\n"));
  expect(parseReferences(bib, "bibtex")).toEqual({
    records: [{ ...paper, format: "bibtex", type: "article", literalAuthors: [1] }, book], skipped: 0, warnings: [],
  });
});

test("reopening preserves first-last names, suffixes and explicit organization names", async () => {
  const authors = "Jane Doe and Smith, Jr., John and {Veritas Health Innovation} and {Research and Education Group} and others";
  const sources = await readFiles([], [new File(["@book{k,title={Names},author={" + authors + "}}"], "names.bib")]);
  const saved = projectBlob({ ...emptyProject(), sources });
  const project = await readProject(new File([saved], "names.bibmeded"));
  const [record] = project.sources[0].records;
  expect(record.literalAuthors).toEqual([2, 3]);
  expect(referencesBibtex([record])).toContain("author = {" + authors + "}");
  record.literalAuthors = [5];
  expect(() => projectBlob(project)).toThrow(/Invalid project/);
});

test("exports map proceedings, preserve keyword punctuation and handle empty collections", () => {
  expect(referencesRis([])).toBe("");
  expect(referencesBibtex([])).toBe("");
  const record = { ...book, type: "inproceedings", keywords: ["assessment, clinical", "nursing"],
    journal: "Education Symposium", authors: ["Khan, Jan", "others"] };
  const ris = referencesRis([record]);
  expect(ris).toContain("TY  - CPAPER");
  expect(parseReferences(ris, "ris").records[0].keywords).toEqual(record.keywords);
  const bib = referencesBibtex(parseReferences(ris, "ris").records);
  expect(bib).toContain("@inproceedings{");
  expect(bib).toContain("booktitle = {Education Symposium}");
  expect(bib).toContain("author = {Khan, Jan and others}");
  expect(bib).toContain("keywords = {{assessment, clinical}; nursing}");
  expect(parseReferences(bib, "bibtex").records[0].keywords).toEqual(record.keywords);
});

test("MeSH descriptors do not create false shared topics after a BibTeX round trip", () => {
  const { records } = parseReferences([
    "PMID- 101", "TI  - Study A", "MH  - Education, Medical/methods",
    "PMID- 102", "TI  - Study B", "MH  - Students, Medical",
  ].join("\n"), "pubmed");
  const restored = parseReferences(referencesBibtex(records), "bibtex");
  expect(restored.records.map(r => r.keywords)).toEqual([["Education, Medical"], ["Students, Medical"]]);
  expect(parseReferences("@article{a,title={Trial},keywords={X, {Y, Z}; ABC}}", "bibtex").records[0].keywords)
    .toEqual(["X", "Y, Z", "ABC"]);
});

test("abbreviated database authors keep their surnames in BibTeX", () => {
  const pubmed = parseReferences("PMID- 12\nTI  - Study\nAU  - Diaz T\nAU  - van Dijk RJ Jr\nCN  - Team ABC", "pubmed");
  expect(referencesBibtex(pubmed.records)).toContain("author = {Diaz, T and van Dijk, Jr, RJ and {Team ABC}}");
  const scopus = parseReferences('Title,Authors,Cited by\nTrial,"de Wit A.B., Wong J.",0', "scopus");
  expect(referencesBibtex(scopus.records)).toContain("author = {de Wit, A.B. and Wong, J.}");
  const wos = parseReferences("PT J\nTI Skills\nAU Li Y\n   Bo, X.\nER\nEF", "wos");
  expect(referencesBibtex(wos.records)).toContain("author = {Li, Y and Bo, X.}");
  expect(referencesBibtex([{ ...paper, authors: ["Diaz T"] }])).toContain("author = {Diaz T}");
});

test("untrusted text cannot inject tags, entries or BibTeX directives", () => {
  const text = "Before\u0085ER  - \u2028TY  - JOUR\u2029After\r\n}@book{other, title={Extra}}";
  const record = {
    ...paper, type: "X\nTY  - JOUR", title: text, authors: [text], journal: text, keywords: [text],
    abstract: text, doi: "10.1234/} \n@book{a,", pmid: "12\nER  - ",
  };
  const ris = referencesRis([record]);
  expect(ris).toMatch(/^TY  - GEN\n/);
  expect(ris.match(/^ER  - /gm)).toHaveLength(1);
  expect(ris).not.toMatch(/[\r\u0085\u2028\u2029]/);
  expect(parseReferences(ris, "ris").records).toHaveLength(1);
  const bib = referencesBibtex([record]);
  expect(bib).toMatch(/^@misc\{/);
  expect(bib).not.toMatch(/doi = |pmid = |@book\{/);
  expect(parseReferences(bib, "bibtex").records).toHaveLength(1);
  for (const type of ["preamble", "STRING", "Comment", "illegal@type", null]) {
    expect(referencesBibtex([{ ...book, type }])).toMatch(/^@misc\{/);
    expect(referencesRis([{ ...book, type }])).toMatch(/^TY  - GEN\n/);
  }
});

test("citation keys remain unique when generated suffixes overlap other keys", () => {
  const first = { ...book, title: "Training" };
  const second = { ...book, title: "TrainingA" };
  const keys = (records: ReferenceRecord[]) => Array.from(
    referencesBibtex(records).matchAll(/^@book\{(\w+),/gm), (match) => match[1],
  );
  expect(keys([first, second, first, second])).toEqual([
    "unknownnodatetraining", "unknownnodatetraininga", "unknownnodatetrainingb", "unknownnodatetrainingaa",
  ]);
  const batch = Array<ReferenceRecord>(10_000).fill(first);
  const actual = keys(batch);
  expect(new Set(actual).size).toBe(batch.length);
  expect(actual.slice(26, 28)).toEqual(["unknownnodatetrainingz", "unknownnodatetrainingaa"]);
  expect(keys(batch)).toEqual(actual);
});
