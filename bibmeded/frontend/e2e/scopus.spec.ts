import { expect, test } from "@playwright/test";
import { parseReferences } from "../src/lib/references";

test("Scopus preserves quoted text and names, strips author IDs and distinguishes zero from missing counts", () => {
  const csv = [
    '\uFEFF"Authors","Author full names","Author(s) ID","Title","Year","Source title","Cited by","DOI","Abstract","Author Keywords","Index Keywords","PubMed ID","Document Type","EID"',
    '"Çelik, A.; Ng, T.","Çelik, Ayşe (11112222333); Ng, T. (22223333444)",11112222333;22223333444,"Care, ""at home""",2025,"Journal, A",0,https://doi.org/10.1234/AB,"First,',
    'second ""line"".","training; care, rural",training; education,000123,Article,2-s2.0-123',
    '[No author name available],,,Other,,,,,[No abstract available],,,,,2-s2.0-456',
  ].join("\r\n");
  const result = parseReferences(csv, "scopus");
  expect(result.warnings).toEqual([]);
  expect(result.records).toEqual([{
    format: "scopus", title: 'Care, "at home"', year: 2025, journal: "Journal, A",
    citations: 0, authors: ["Çelik, Ayşe", "Ng, T."], doi: "10.1234/ab", pmid: "123",
    abstract: 'First, second "line".', keywords: ["training", "care, rural", "training", "education"],
    indexedKeywords: [2, 3], type: "Article",
  }, {
    format: "scopus", title: "Other", year: null, journal: null, citations: null, authors: [],
    doi: null, pmid: null, abstract: null, keywords: [], type: null,
  }]);
});

test("Scopus handles reordered columns, modern and legacy abbreviated names, and a final empty cell", () => {
  const csv = [
    "", "  TITLE , AUTHORS , Cited   by , Indexed Keywords",
    'First,"Smith, A.; Wong, J.",12,skills',
    'Second,"de Wit A.B., Wong J.",0,',
    'Third,"Smith, A.",,',
  ].join("\n");
  const result = parseReferences(csv, "scopus");
  expect(result.warnings).toEqual([]);
  expect(result.records).toMatchObject([
    { authors: ["Smith, A.", "Wong, J."], citations: 12, keywords: ["skills"], indexedKeywords: [0] },
    { authors: ["de Wit A.B.", "Wong J."], citations: 0 },
    { authors: ["Smith, A."], citations: null },
  ]);
});

test("Scopus keeps both origins of a term and deduplicates across index columns", () => {
  const result = parseReferences([
    "Title,Source title,Indexed Keywords,Index Keywords,Author Keywords",
    "Training,Medicine,skills; feedback,skills; mentoring,feedback; assessment",
  ].join("\n"), "scopus");
  expect(result.records).toMatchObject([{
    keywords: ["feedback", "assessment", "skills", "mentoring", "feedback"], indexedKeywords: [2, 3, 4],
  }]);
});

test("Scopus rejects unrelated or ambiguous CSV headers", () => {
  for (const header of ["Title,Authors,Year", "Name,Source title", "Title,Title,EID", "Title;Cited by"]) {
    const result = parseReferences(header + "\nPrivate title,Other,2025", "scopus");
    expect(result.records).toEqual([]);
    expect(result.warnings.join(" ")).toContain("Scopus CSV");
    expect(result.warnings.join(" ")).not.toContain("Private");
  }
});

test("Scopus retains authors missing from a partial list of full names", () => {
  const result = parseReferences([
    "Title,Authors,Author full names,Cited by",
    'Nursing simulation,"Lee, K.; Grant, S.","Lee, Kim (123456)",4',
  ].join("\n"), "scopus");
  expect(result.records[0].authors).toEqual(["Lee, K.", "Grant, S."]);
  expect(result.warnings.join(" ")).toContain("incomplete");
});

test("Scopus skips damaged rows without shifting columns or leaking content into warnings", () => {
  const csv = [
    "Title,Source title,Cited by", "Private,missing", 'Private"bad",A,8', '"Private"junk,A,9',
    "Private,extra,A,0", "Title,Source title,Cited by", "[No title available],A,0",
    "Readable,A,-2", 'Second,"B",4', '"Private,unterminated',
  ].join("\n");
  const result = parseReferences(csv, "scopus");
  expect(result.records).toMatchObject([{ title: "Readable", citations: null }, { title: "Second", citations: 4 }]);
  expect(result.skipped).toBe(7);
  expect(result.warnings.join(" ")).not.toContain("Private");
});

test("Scopus enforces per-entry metadata and total import limits", () => {
  const header = "Title,Authors,Cited by,Author Keywords\n";
  const csv = header + "One," + "Smith A.;".repeat(501) + ",0,\nTwo,,1," +
    Array.from({ length: 501 }, (_, i) => "term" + i).join(";");
  expect(parseReferences(csv, "scopus").skipped).toBe(2);
  expect(() => parseReferences(header + "Title,,1,\n".repeat(10001), "scopus")).toThrow(RangeError);
});
