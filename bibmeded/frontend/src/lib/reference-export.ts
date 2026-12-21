import type { ReferenceRecord } from "./references";

const risToBib = new Map([
  ["JOUR", "article"], ["BOOK", "book"], ["CHAP", "incollection"],
  ["CPAPER", "inproceedings"], ["CONF", "proceedings"], ["RPRT", "techreport"], ["GEN", "misc"],
]);
const bibToRis = new Map(Array.from(risToBib, ([ris, bib]) => [bib, ris]));
const databaseTypes = new Map([
  ["article", "JOUR"], ["journal article", "JOUR"], ["review", "JOUR"], ["systematic review", "JOUR"],
  ["meta-analysis", "JOUR"], ["editorial", "JOUR"], ["editorial material", "JOUR"], ["letter", "JOUR"],
  ["note", "JOUR"], ["short survey", "JOUR"], ["case reports", "JOUR"], ["clinical trial", "JOUR"],
  ["randomized controlled trial", "JOUR"], ["comparative study", "JOUR"],
  ["book", "BOOK"], ["chapter", "CHAP"], ["book chapter", "CHAP"], ["book section", "CHAP"],
  ["proceedings paper", "CPAPER"], ["conference paper", "CPAPER"], ["conference review", "CONF"],
  ["report", "RPRT"], ["technical report", "RPRT"],
]);
const pmidPattern = /^[1-9]\d{0,9}$/;

function entryTypes(record: ReferenceRecord) {
  const type = record.type ?? "";
  if (record.format === "ris") {
    const ris = /^[a-zA-Z0-9]{2,8}$/.test(type) ? type.toUpperCase() : "GEN";
    return { ris, bib: risToBib.get(ris) ?? "misc" };
  }
  if (record.format !== "bibtex") {
    const ris = databaseTypes.get(type.split(";", 1)[0].trim().toLowerCase()) ?? "GEN";
    return { ris, bib: risToBib.get(ris) ?? "misc" };
  }
  const bib = /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(type) && !/^(comment|preamble|string)$/i.test(type)
    ? type.toLowerCase() : "misc";
  return { ris: bibToRis.get(bib) ?? "GEN", bib };
}

function singleLine(text: string) {
  return text.replace(/[\s\p{Cc}]+/gu, " ").trim();
}

export function referencesRis(records: ReferenceRecord[]): string {
  return records.map((r) => {
    const lines = ["TY  - " + entryTypes(r).ris, "TI  - " + singleLine(r.title)];
    for (const author of r.authors) lines.push("AU  - " + singleLine(author));
    if (r.journal) lines.push("JO  - " + singleLine(r.journal));
    if (r.year !== null) lines.push("PY  - " + r.year);
    if (r.doi) lines.push("DO  - " + singleLine(r.doi));
    if (r.pmid && pmidPattern.test(r.pmid)) lines.push(`UR  - https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`);
    if (r.citations !== null) lines.push("N1  - Times cited: " + r.citations);
    if (r.abstract) lines.push("AB  - " + singleLine(r.abstract));
    for (const keyword of r.keywords) lines.push("KW  - " + singleLine(keyword));
    lines.push("ER  - ", "");
    return lines.join("\n");
  }).join("\n");
}

const latexEscapes: Record<string, string> = {
  "\\": "\\textbackslash{}", "{": "\\textbraceleft{}", "}": "\\textbraceright{}",
  "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};

function latex(text: string) {
  return singleLine(text).replace(/[\\&%$#_{}~^]/g, (char) => latexEscapes[char] ?? "\\" + char);
}

function citeKeyTokens(text: string) {
  return text.normalize("NFKD").replace(/\P{ASCII}/gu, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

function suffix(index: number) {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(97 + (n - 1) % 26) + letters;
  }
  return letters;
}

function citeKey(record: ReferenceRecord, nextSuffix: Map<string, number>) {
  const author = citeKeyTokens(record.authors[0] ?? "")[0] ?? "unknown";
  const words = citeKeyTokens(record.title);
  const title = words.find((word) => !["a", "an", "the"].includes(word)) ?? words[0] ?? "untitled";
  const base = author + (record.year ?? "nodate") + title;
  let index = nextSuffix.get(base) ?? 0;
  let key = base;
  while (nextSuffix.has(key)) key = base + suffix(index++);
  // A generated key can itself be the base key of another paper.
  nextSuffix.set(base, index);
  if (key !== base) nextSuffix.set(key, 0);
  return key;
}

function bibtexAuthor(name: string, format: ReferenceRecord["format"], literal: boolean) {
  const clean = singleLine(name);
  if (literal || /(?:^| )and(?: |$)/i.test(clean)) return "{" + latex(clean) + "}";
  if (format !== "ris" && format !== "bibtex" && !clean.includes(",")) {
    // AU and legacy Scopus abbreviations list the surname before the initials.
    // BibTeX treats the last token as the surname unless a comma separates them.
    const parts = /^(.+?) ((?:\p{Lu}\.?-?){1,6})(?: (Jr\.?|Sr\.?|II|III|IV))?$/u.exec(clean);
    if (parts) return latex([parts[1], parts[3], parts[2]].filter(Boolean).join(", "));
  }
  return latex(clean);
}

export function referencesBibtex(records: ReferenceRecord[]): string {
  const nextSuffix = new Map<string, number>();
  return records.map((r) => {
    const { bib } = entryTypes(r);
    const fields: string[] = [];
    const add = (name: string, value: string | number) => fields.push(`${name} = {${value}}`);
    add("title", latex(r.title));
    const literals = new Set(r.literalAuthors);
    if (r.authors.length) add("author", r.authors.map((name, i) =>
      bibtexAuthor(name, r.format, literals.has(i))).join(" and "));
    if (r.journal) {
      const venue = ["inproceedings", "conference", "incollection"].includes(bib) ? "booktitle" : "journal";
      add(venue, latex(r.journal));
    }
    if (r.year !== null) add("year", r.year);
    if (r.doi && !/[{}\\\s\p{Cc}]/u.test(r.doi)) add("doi", r.doi);
    if (r.pmid && pmidPattern.test(r.pmid)) add("pmid", r.pmid);
    if (r.abstract) add("abstract", latex(r.abstract));
    if (r.citations !== null) add("citations", r.citations);
    if (r.keywords.length) add("keywords", r.keywords.map(term =>
      /[,;]/.test(term) ? "{" + latex(term) + "}" : latex(term)).join("; "));
    return `@${bib}{${citeKey(r, nextSuffix)},\n  ${fields.join(",\n  ")}\n}\n`;
  }).join("\n");
}
