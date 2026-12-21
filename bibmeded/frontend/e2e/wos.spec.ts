import { expect, test } from "@playwright/test";
import { parseReferences } from "../src/lib/references";

test("Web of Science reads plain text records without importing cited papers", () => {
  const result = parseReferences([
    "\uFEFFFN Clarivate Analytics Web of Science", "VR 1.0", "PT J",
    "AU Çelik, A", "   Wang, M", "AF Çelik, Ayşe", "   Wang, Mei",
    "TI Clinical placements", "SO Nursing", "DT Article",
    "DE skills; mentoring", "ID Education, Medical; Humans", "AB A synthetic study.",
    "C1 [Çelik, A] Training Centre, Ankara, Turkey.", "   [Wang, M] Research Centre, China.",
    "CR FORD B, 2005, TRAINING, DOI 10.1234/other", "   DOI 10.1234/another", "NR 2",
    "TC 0", "PY 2024", "DI 10.1234/Study", "UT PUBMED:123", "PM 123", "ER", "",
    "PT J", "TI No count", "UT WOS:1234", "NR 12", "Z9 42", "ER", "", "EF", "",
  ].join("\r\n"), "wos");
  expect(result.warnings).toEqual([]);
  expect(result.skipped).toBe(0);
  expect(result.records).toHaveLength(2);
  expect(result.records[0]).toEqual({
    format: "wos", title: "Clinical placements", authors: ["Çelik, Ayşe", "Wang, Mei"],
    journal: "Nursing", type: "Article", year: 2024, doi: "10.1234/study", pmid: "123",
    abstract: "A synthetic study.", keywords: ["skills", "mentoring", "Education, Medical", "Humans"],
    indexedKeywords: [2, 3], citations: 0,
  });
  expect(result.records[1]).toMatchObject({ title: "No count", authors: [], citations: null, pmid: null });
});

test("folded text stays together while each author and repeated keyword tag is retained", () => {
  const result = parseReferences([
    "PT J", "AU Lee, K", "AU Garcia, A", "   Díaz, L", "CA Research and Education Group",
    "   Simulation Team", "BI Unused", "   ignored", "TI Training for", "   rural practice",
    "SO Journal of", "   Education", "AB First.", "   ER visits.", "   Second.",
    "DE clinical skills; rural", "   health", "ID NURSES", "DE education",
    "TC 7", "Z9 35", "NR 91", "EY 2022", "PY 2023", "PM 000451",
    "D2 10.1234/book", "DI https://doi.org/10.1234/THIS", "ER", "EF",
  ].join("\n"), "wos");
  expect(result.warnings).toEqual([]);
  expect(result.records[0]).toMatchObject({
    title: "Training for rural practice", journal: "Journal of Education",
    authors: ["Lee, K", "Garcia, A", "Díaz, L", "Research and Education Group", "Simulation Team"],
    literalAuthors: [3, 4], abstract: "First. ER visits. Second.",
    keywords: ["clinical skills", "rural health", "education", "NURSES"], indexedKeywords: [3],
    citations: 7, year: 2023, doi: "10.1234/this", pmid: "451",
  });
});

test("incomplete full names and book-level credits do not displace individual authors", () => {
  const result = parseReferences([
    "PT B", "TI Chapter", "AU Khan, M", "   Young, K", "AF Young, Kai", "BF Book, Anna", "ER",
    "PT B", "TI Book", "BA Book, A", "BF Book, Anna", "GP Study Group", "ER", "EF",
  ].join("\n"), "wos");
  expect(result.records[0].authors).toEqual(["Khan, M", "Young, K"]);
  expect(result.records[1]).toMatchObject({ authors: ["Book, Anna", "Study Group"], literalAuthors: [1] });
  expect(result.warnings.join(" ")).toContain("incomplete");
});

test("missing ER boundaries, invalid values and titleless entries allow later records to load", () => {
  const result = parseReferences([
    "PT J", "AU Private, A", "ER", "PT J", "TI One", "PY n.d.", "TC -5", "DI private", "PM private",
    "PT J", "TI Two", "ER", "PT J", "TI Three", "EF",
  ].join("\n"), "wos");
  expect(result.skipped).toBe(1);
  expect(result.records.map((r) => r.title)).toEqual(["One", "Two", "Three"]);
  expect(result.records[0]).toMatchObject({ doi: null, pmid: null, year: null, citations: null });
  expect(result.warnings.join(" ")).toContain("ER end tag");
  expect(result.warnings.join(" ")).not.toMatch(/private/i);
});

test("other text exports receive Web of Science instructions without revealing the input", () => {
  for (const text of [
    "PT\tAU\tTI\nJ\tSmith, A\tPrivate", "PMID- 123\nPT  - Journal Article\nTI  - Private",
    "TY  - JOUR\nTI  - Private\nER  -", "TI Private\nER\nEF", "Private notes",
  ]) {
    const result = parseReferences(text, "wos");
    expect(result.records).toEqual([]);
    expect(result.warnings.join(" ")).toContain("Plain Text File");
    expect(result.warnings.join(" ")).not.toMatch(/private/i);
  }
});

test("Web of Science enforces field limits and counts skipped records toward the entry limit", () => {
  const result = parseReferences("PT J\nTI Large team\n" + "AU Smith, A\n".repeat(501) +
    "ER\nPT J\nTI Many terms\nDE training\nID " + "skills;".repeat(500) + "\nER\nPT J\nTI Short\nER\nEF", "wos");
  expect(result.skipped).toBe(2);
  expect(result.records).toMatchObject([{ title: "Short" }]);
  expect(() => parseReferences("PT J\nER\n".repeat(10001), "wos")).toThrow(RangeError);
});
