import type { ReferenceRecord } from "./references";

export interface Frequency {
  label: string;
  count: number;
}

export interface ReferenceAnalysis {
  total: number;
  timeline: { year: number; count: number }[];
  authors: Frequency[];
  journals: Frequency[];
  keywords: Frequency[];
  citations: { known: number; missing: number; total: number | null };
  missing: { year: number; authors: number; journal: number; keywords: number };
}

export interface ReportMetadata {
  imported: number;
  duplicates: number;
  skipped: number;
  excluded: number;
  sources: string[];
  title?: string;
  methods?: string;
  preferred?: number;
  separated?: number;
  assigned?: number;
}

const alphabetical = new Intl.Collator("en", { numeric: true });

function normalizedLabel(text: string) {
  return text.normalize().trim().replace(/\s+/g, " ");
}

export function papersWithKeyword(records: ReferenceRecord[], keyword: string) {
  const key = normalizedLabel(keyword).toLowerCase();
  return records.filter(record => record.keywords.some(term => normalizedLabel(term).toLowerCase() === key));
}

export function topicSource(record: ReferenceRecord, keyword: string) {
  const labels = {
    pubmed: ["Other term", "MeSH descriptor"],
    scopus: ["Author keyword", "Index keyword"],
    wos: ["Author keyword", "Keywords Plus"],
  };
  if (record.format === "ris" || record.format === "bibtex") return "Keyword";
  const [regular, indexed] = labels[record.format];
  const key = normalizedLabel(keyword).toLowerCase();
  const indices = new Set(record.indexedKeywords);
  const origins = new Set<string>();
  record.keywords.forEach((value, i) => {
    if (normalizedLabel(value).toLowerCase() === key) origins.add(indices.has(i) ? indexed : regular);
  });
  return [...origins].join(" · ");
}

function frequencies(records: ReferenceRecord[], labels: (record: ReferenceRecord) => string[]) {
  const entries = new Map<string, Frequency>();
  let missing = 0;
  for (const record of records) {
    const seen = new Set<string>();
    for (const text of labels(record)) {
      const label = normalizedLabel(text);
      const key = label.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const entry = entries.get(key);
      if (entry) entry.count++;
      else entries.set(key, { label, count: 1 });
    }
    if (!seen.size) missing++;
  }
  const ranked = Array.from(entries.values()).sort(
    (a, b) => b.count - a.count || alphabetical.compare(a.label, b.label),
  );
  return { ranked, missing };
}

export function analyzeReferences(records: ReferenceRecord[]): ReferenceAnalysis {
  const years = new Map<number, number>();
  let undated = 0;
  let known = 0;
  let total = 0;
  for (const { year, citations } of records) {
    if (year === null) undated++;
    else years.set(year, (years.get(year) ?? 0) + 1);
    if (citations !== null) {
      known++;
      total += citations;
    }
  }
  const authors = frequencies(records, (r) => r.authors);
  const journals = frequencies(records, (r) => r.journal ? [r.journal] : []);
  const keywords = frequencies(records, (r) => r.keywords);
  return {
    total: records.length,
    timeline: Array.from(years, ([year, count]) => ({ year, count })).sort((a, b) => a.year - b.year),
    authors: authors.ranked,
    journals: journals.ranked,
    keywords: keywords.ranked,
    citations: { known, missing: records.length - known, total: known ? total : null },
    missing: { year: undated, authors: authors.missing, journal: journals.missing, keywords: keywords.missing },
  };
}

export function csvCell(value: string | number | null) {
  const text = String(value ?? "").replace(/[\r\n\t]+/g, " ");
  // Some spreadsheet readers strip leading spaces or invisible characters before evaluation.
  const formula = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u.test(text.normalize("NFKC"));
  return '"' + (formula ? "'" : "") + text.replaceAll('"', '""') + '"';
}

export function referencesCsv(records: ReferenceRecord[]): string {
  const rows = ["PMID,DOI,Title,Authors,Journal,Year,Citations,Keywords,Abstract,Type,Format"];
  for (const r of records) {
    rows.push([
      r.pmid, r.doi, r.title, r.authors.join("; "), r.journal, r.year, r.citations,
      r.keywords.join("; "), r.abstract, r.type, r.format,
    ].map(csvCell).join(","));
  }
  return rows.join("\r\n") + "\r\n";
}

function escapeHtml(text: string | number) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function chart(heading: string, rows: Frequency[], missing: number): string {
  const max = rows.reduce((peak, row) => Math.max(peak, row.count), 0);
  const bars = rows.map(({ label, count }) => `<li>
    <span>${escapeHtml(label)}</span>
    <i aria-hidden="true" style="width:${100 * count / max}%"></i><b>${count}</b>
  </li>`).join("");
  return `<figure><figcaption>${heading}</figcaption>
    <p>${missing} ${missing === 1 ? "record" : "records"} missing this field</p>
    ${bars ? `<ol>${bars}</ol>` : "<p>No data available</p>"}
  </figure>`;
}

const reportStyle = `
  body { max-width: 52rem; margin: auto; padding: 5%; color: #142a33; font: 1rem/1.5 system-ui, sans-serif;
    overflow-wrap: anywhere; font-variant-numeric: tabular-nums }
  header { border-top: 5px solid #096a73; padding-top: 1rem; color: #096a73; font-weight: bold }
  h1 { font: 2.2rem/1.2 Georgia, serif }
  h2, figcaption { font-size: 1.25rem; font-weight: bold; margin-top: 2rem; break-after: avoid }
  dl { display: grid; grid-template-columns: repeat(auto-fit,minmax(8rem,1fr)); gap: 1rem }
  dl div { border-top: 1px solid #bed3d6; padding-top: .5rem }
  dd { margin: 0; font-size: 1.75rem; font-weight: bold }
  figure { margin: 0; break-inside: avoid }
  figure p { color: #425865; margin: 0 0 .75rem; font-size: .9rem }
  ol { margin: 0; padding: 0 }
  ol li { display: grid; grid-template-columns: 41% 1fr 3em; align-items: center; gap: .75rem;
    padding: .3rem 0; break-inside: avoid; border-bottom: 1px solid #dfe9eb }
  i { border-top: .65rem solid #096a73 }
  b { text-align: right }
  @media print { body { font-size: 10pt; padding: 0 } }
`;

export function referencesReport(records: ReferenceRecord[], metadata: ReportMetadata): string {
  const { imported, duplicates, skipped, excluded, sources, title, methods } = metadata;
  const { preferred = 0, separated = 0, assigned = 0 } = metadata;
  const report = analyzeReferences(records);
  const { citations, missing } = report;
  const heading = escapeHtml(title?.trim() || "Bibliometric report");
  const years = report.timeline.map(({ year, count }) => ({ label: String(year), count }));
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · BibMedEd</title><style>${reportStyle}</style>
</head><body>
<header>BibMedEd · Local reference analysis</header>
<main>
<h1>${heading}</h1>
<dl>
  <div><dt>Skipped</dt><dd>${escapeHtml(skipped)}</dd></div>
  <div><dt>Duplicates</dt><dd>${escapeHtml(duplicates)}</dd></div>
  <div><dt>Imported</dt><dd>${escapeHtml(imported)}</dd></div>
  <div><dt>Excluded</dt><dd>${escapeHtml(excluded)}</dd></div>
  <div><dt>Analyzed</dt><dd>${report.total}</dd></div>
</dl>
<h2>Sources and methods</h2>
${sources.length ? `<ul>${sources.map((source) => `<li>${escapeHtml(source)}</li>`).join("")}</ul>` : "<p>No source names supplied.</p>"}
<p>BibMedEd processed the supplied files locally. The importer skips malformed, untitled or oversized entries and matches duplicates by normalized DOI or PMID. By default it keeps the first matching record and fills missing identifiers where available. Imported counts reflect the papers retained after duplicate review.</p>
<p>Manual duplicate decisions included ${escapeHtml(preferred)} preferred ${preferred === 1 ? "copy" : "copies"}, ${escapeHtml(separated)} ${separated === 1 ? "copy" : "copies"} kept separate and ${escapeHtml(assigned)} confirmed ${assigned === 1 ? "match" : "matches"}. Excluded papers were omitted from the analysis.</p>
${methods?.trim() ? `<p>${escapeHtml(methods)}</p>` : ""}
<h2>Citation coverage</h2>
<p>${citations.total === null ? "No citation counts available." :
    `Recorded citations total ${citations.total} across ${citations.known} of ${report.total} records.`}
  ${citations.missing} ${citations.missing === 1 ? "record lacks" : "records lack"} citation counts. Only explicitly recorded zeros count as zero.</p>
${chart("Records by publication year", years, missing.year)}
${chart("Most frequent author names", report.authors.slice(0, 10), missing.authors)}
${chart("Most frequent journals", report.journals.slice(0, 10), missing.journal)}
${chart("Most frequent keywords", report.keywords.slice(0, 10), missing.keywords)}
<h2>How to read these figures</h2>
<p>Bars count records. The timeline shows only years present in the files. Each ranking shows up to ten labels. Repeated labels within a record count once. BibMedEd ignores differences in case and spacing when grouping labels.</p>
<h2>Limitations</h2>
<p>Identical names can represent different authors, and name variants can split one author across multiple entries. Records without shared identifiers may include duplicates. Missing metadata limits all comparisons.</p>
<p>The files alone cannot establish database coverage, search dates or screening procedures. BibMedEd made no external lookups and inferred no country affiliations.</p>
</main></body></html>`;
}
