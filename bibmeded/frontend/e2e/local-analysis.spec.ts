import { expect, test } from "@playwright/test";
import { analyzeReferences, referencesCsv, referencesReport, topicSource } from "../src/lib/local-analysis";
import type { ReferenceRecord } from "../src/lib/references";

function reference(fields: Partial<ReferenceRecord> = {}): ReferenceRecord {
  return {
    format: "ris", title: "Rural placements", authors: [], year: null, journal: null,
    doi: null, pmid: null, abstract: null, keywords: [], type: null, citations: null, ...fields,
  };
}

const metadata = { imported: 2, skipped: 3, duplicates: 4, excluded: 1, sources: ["library.ris"] };

test("the report distinguishes singular, plural and zero duplicate decisions", () => {
  expect(referencesReport([], { ...metadata, preferred: 1, separated: 1, assigned: 1 }))
    .toContain("1 preferred copy, 1 copy kept separate and 1 confirmed match.");
  expect(referencesReport([], { ...metadata, separated: 2, assigned: 3 }))
    .toContain("0 preferred copies, 2 copies kept separate and 3 confirmed matches.");
});

test("one paper with two origins for the same term shows both and counts once", () => {
  const item = reference({ format: "pubmed", keywords: ["Career choice", "Career Choice"], indexedKeywords: [1] });
  expect(analyzeReferences([item]).keywords).toEqual([{ label: "Career choice", count: 1 }]);
  expect(topicSource(item, "Career choice")).toBe("Other term · MeSH descriptor");
  expect(topicSource({ ...item, format: "scopus" }, "Career choice")).toBe("Author keyword · Index keyword");
});

test("counts each label once per record and orders years independently of file order", () => {
  const values = [
    reference({ year: 2022, authors: [" Lee   A ", "Lee A", "Jones"], journal: "J. Education", keywords: ["AI", "ai"] }),
    reference({ year: 2011, authors: ["lee a"], journal: "j. education", keywords: ["AI", "Assessment"], citations: 0 }),
    reference({ year: 2022, authors: [" "], keywords: [" "], journal: "  ", citations: 12 }),
    reference(),
  ];
  const summary = analyzeReferences(values);
  expect(summary).toEqual({
    total: 4,
    timeline: [{ year: 2011, count: 1 }, { year: 2022, count: 2 }],
    authors: [{ label: "Lee A", count: 2 }, { label: "Jones", count: 1 }],
    journals: [{ label: "J. Education", count: 2 }],
    keywords: [{ label: "AI", count: 2 }, { label: "Assessment", count: 1 }],
    missing: { authors: 2, year: 1, keywords: 2, journal: 2 },
    citations: { known: 2, missing: 2, total: 12 },
  });
  expect(values[0].authors).toEqual([" Lee   A ", "Lee A", "Jones"]);
});

test("distinguishes unknown citations from a measured zero", () => {
  expect(analyzeReferences([]).citations.total).toBeNull();
  expect(analyzeReferences([reference()]).citations).toEqual({ known: 0, missing: 1, total: null });
  expect(analyzeReferences([reference({ citations: 0 })]).citations).toEqual({ known: 1, missing: 0, total: 0 });
  const html = referencesReport([reference()], metadata);
  expect(html).toContain("No citation counts available");
  expect(html).not.toMatch(/NaN|Infinity|undefined/);
});

test("CSV preserves quotes, numbers and empty values and neutralizes formula prefixes", () => {
  const csv = referencesCsv([reference({
    title: '  =A1,"quoted"', authors: ["@sum"], abstract: "\n+1", journal: "\t-2",
    keywords: ["\u200B=1"], type: "＝1", citations: 0, year: 2020,
  }), reference()]);
  expect(csv.split("\r\n")).toHaveLength(4);
  expect(csv).toContain('"\'  =A1,""quoted"""');
  for (const escaped of ["'@sum", "' +1", "' -2", "'\u200B=1", "'＝1"]) {
    expect(csv).toContain('"' + escaped + '"');
  }
  expect(csv).toContain('"2020","0"');
  expect(csv.split("\r\n")[2]).toBe('"","","Rural placements","","","","","","","","ris"');
});

test("report is self-contained and renders labels and provenance as inert text", async ({ page }) => {
  const text = '</title><img src="https://invalid.example/a"><script>1</script> & "data"';
  const report = referencesReport([reference({ journal: text, year: 2005, citations: 0 })], {
    ...metadata, title: text, sources: [text], methods: text,
  });
  await page.setContent(report);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(text);
  await expect(page.locator("ul li")).toHaveText(text);
  await expect(page.locator("figure li span")).toHaveText(["2005", text]);
  await expect(page.locator("script,img,iframe,link,a")).toHaveCount(0);
  await expect(page.locator("dd")).toHaveText(["3", "4", "2", "1", "1"]);
  await expect(page.locator("body")).toContainText("Recorded citations total 0");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
