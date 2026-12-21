import { add, type Fields, type Warn } from "./import-fields";

// Quoted fields can span lines. Keep one forward cursor and bound the row
// buffer even if a damaged file contains millions of consecutive commas.
function* csvRows(text: string): Generator<string[] | null, void> {
  let pos = 0;
  while (pos < text.length) {
    let row: string[] | null = [];
    while (true) {
      while (text[pos] === " " || text[pos] === "\t") pos++;
      let value: string;
      if (text[pos] === '"') {
        const start = ++pos;
        while (pos < text.length) {
          if (text[pos] !== '"') pos++;
          else if (text[pos + 1] === '"') pos += 2;
          else break;
        }
        if (pos === text.length) {
          yield null;
          return;
        }
        value = text.slice(start, pos++).replace(/""/g, '"');
        while (text[pos] === " " || text[pos] === "\t") pos++;
      } else {
        const start = pos;
        while (pos < text.length && text[pos] !== "," && text[pos] !== "\n" && text[pos] !== '"') pos++;
        value = text.slice(start, pos);
      }
      if (row && row.length < 256) row.push(value.trim());
      else row = null;
      if (text[pos] === ",") {
        pos++;
        continue;
      }
      if (pos < text.length && text[pos] !== "\n") {
        row = null;
        while (pos < text.length && text[pos] !== "\n") pos++;
      }
      if (!row || row.length !== 1 || row[0]) yield row;
      pos++;
      break;
    }
  }
}

const markers = ["source title", "cited by", "author full names", "author(s) id", "eid"];
const columns = [
  ...markers, "title", "authors", "year", "doi", "pubmed id", "abstract",
  "author keywords", "index keywords", "indexed keywords", "document type",
];

function authorList(names: string, full: boolean) {
  // Older exports use "Smith A., Lee B." Modern exports use "Smith, A.; Lee, B."
  const legacy = !full && !names.includes(";") && /\.\s*,/.test(names);
  const authors: string[] = [];
  for (const [part] of names.matchAll(legacy ? /[^,]+/g : /[^;]+/g)) {
    const name = part.trim().replace(/\(\d+\)$/, "").trim().replace(/\s+/g, " ");
    if (name) authors.push(name);
    if (authors.length > 500) break;
  }
  return authors;
}

export function* scopusEntries(text: string, warn: Warn): Generator<Fields | null> {
  const csv = csvRows(text);
  const header = csv.next().value?.map((cell) => cell.toLowerCase().replace(/\s+/g, " "));
  if (!header?.includes("title") || !markers.some((name) => header.includes(name)) ||
      columns.some((name) => header.indexOf(name) !== header.lastIndexOf(name))) {
    warn("Use a Scopus CSV with English column names, including Title and a field such as Source title or Cited by.");
    return;
  }
  for (const row of csv) {
    if (!row || row.length !== header.length || row.every((cell, i) => cell.toLowerCase() === header[i])) {
      warn("Skipped malformed rows or repeated headers in the Scopus CSV. Check the quotes and column count.");
      yield null;
      continue;
    }
    const fields: Fields = new Map();
    const read = (column: string) => {
      const value = row[header.indexOf(column)] ?? "";
      return /^\[no (?:title|abstract|author name|author id) available\]$/i.test(value) ? "" : value;
    };
    add(fields, "title", read("title"));
    add(fields, "year", read("year"));
    add(fields, "journal", read("source title"));
    add(fields, "doi", read("doi"));
    add(fields, "pmid", read("pubmed id"));
    add(fields, "abstract", read("abstract"));
    add(fields, "type", read("document type"));
    add(fields, "citations", read("cited by"));

    const full = authorList(read("author full names"), true);
    const short = authorList(read("authors"), false);
    if (full.length && full.length < short.length) {
      warn("Some Scopus full author lists were incomplete. Abbreviated names were used instead.");
    }
    fields.set("AU", full.length >= short.length ? full : short);
    const authorTerms = new Set<string>();
    const indexTerms = new Set<string>();
    for (const column of ["author keywords", "index keywords", "indexed keywords"]) {
      const terms = column === "author keywords" ? authorTerms : indexTerms;
      for (const [term] of read(column).matchAll(/[^;]+/g)) {
        const label = term.trim();
        if (!label || terms.has(label)) continue;
        terms.add(label);
        add(fields, column === "author keywords" ? "KW" : "indexTerm", label);
        if (authorTerms.size + indexTerms.size > 500) break;
      }
    }
    yield fields;
  }
}
