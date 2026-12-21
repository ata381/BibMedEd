export type ReferenceRecord = {
  format: "ris" | "bibtex";
  title: string;
  authors: string[];
  literalAuthors?: number[];
  year: number | null;
  journal: string | null;
  doi: string | null;
  pmid: string | null;
  abstract: string | null;
  keywords: string[];
  type: string | null;
  citations: number | null;
};

type Fields = Map<string, string[]>;
type Warn = (message: string) => void;

function add(fields: Fields, key: string, value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return;
  if (!fields.has(key)) fields.set(key, []);
  fields.get(key)!.push(clean);
}

function* risEntries(text: string, warn: Warn): Generator<Fields | null> {
  let fields: Fields | null = null;
  let tag = "";
  let parts: string[] = [];
  for (const [line] of text.matchAll(/[^\n]+/g)) {
    const match = /^\s*([A-Z][A-Z0-9]|PMID|FAU)[ \t]+-[ \t]?(.*)$/i.exec(line);
    if (!match) {
      if (fields && line.trim()) parts.push(line.trim());
      continue;
    }
    if (fields) add(fields, tag, parts.join(" "));
    tag = match[1].toUpperCase();
    parts = [match[2]];
    if (tag === "TY") {
      if (fields) {
        warn("Some RIS entries lacked an ER end tag.");
        yield fields;
      }
      fields = new Map();
    } else if (tag === "ER" && fields) {
      yield fields;
      fields = null;
    }
  }
  if (fields) {
    add(fields, tag, parts.join(" "));
    warn("Some RIS entries lacked an ER end tag.");
    yield fields;
  }
}

const latexSymbols = new Map(Object.entries({
  textbackslash: "\\", textbraceleft: "{", textbraceright: "}",
  textasciitilde: "~", textasciicircum: "^", ss: "ß", ae: "æ", AE: "Æ",
  aa: "å", AA: "Å", o: "ø", O: "Ø", l: "ł", L: "Ł",
}));

function latex(value: string) {
  const accents = "\"'\x60^~=.";
  const marks = "\u0308\u0301\u0300\u0302\u0303\u0304\u0307";
  return value
    .replace(/\\(["'\x60^~=.])\{?([a-z])\}?/gi, (_, mark, letter) => letter + marks[accents.indexOf(mark)])
    .replace(/\\(?:([a-zA-Z]+)(?:\{\})?|(.))|[{}~]/g, (raw, command, char) =>
      command ? latexSymbols.get(command) ?? raw : char ?? (raw === "~" ? " " : ""))
    .normalize("NFC").trim();
}

function appendAuthors(value: string, authors: string[], literals: number[]) {
  let depth = 0;
  let start = 0;
  let outerEnd = -1;
  function finish(end: number) {
    const name = latex(value.slice(start, end));
    if (!name) return;
    if (value[start] === "{" && outerEnd === end) literals.push(authors.length);
    authors.push(name);
  }
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "\\") i++;
    else if (value[i] === "{") depth++;
    else if (value[i] === "}") {
      depth--;
      if (!depth && outerEnd < 0) outerEnd = i + 1;
    } else if (!depth && value[i] === " " && value.slice(i, i + 5).toLowerCase() === " and ") {
      finish(i);
      start = i + 5;
      outerEnd = -1;
      i += 4;
    }
  }
  finish(value.length);
}

// Keep a single forward cursor, even when recovering after an unterminated entry.
function* bibEntries(text: string, warn: Warn): Generator<Fields | null> {
  const header = /@([a-z][\w-]*)\s*([({])|%[^\n]*/gi;
  const nextEntry = /[ \t]*@[a-z][\w-]*\s*[({]/iy;
  const key = /([\w:-]+)\s*=\s*/y;
  const token = /[\w:.-]+/y;
  let pos = 0;
  function space() {
    while (pos < text.length) {
      if (/\s/.test(text[pos])) pos++;
      else if (text[pos] === "%") {
        const newline = text.indexOf("\n", pos);
        pos = newline < 0 ? text.length : newline + 1;
      } else break;
    }
  }
  function valuePart(comment = false): string | null {
    const open = text[pos];
    if (open !== "{" && open !== '"') {
      token.lastIndex = pos;
      const bare = token.exec(text);
      if (!bare) return null;
      pos = token.lastIndex;
      if (!/^\d+$/.test(bare[0])) warn("BibTeX string macros are kept as names, without expansion.");
      return bare[0];
    }
    const close = open === "{" ? "}" : '"';
    const start = ++pos;
    let depth = 0;
    while (pos < text.length) {
      const char = text[pos];
      if (char === close && depth === 0) return text.slice(start, pos++);
      if (char === "\\") pos++;
      else if (char === "{") depth++;
      else if (char === "}") {
        if (!depth) return null;
        depth--;
      } else if (!comment && char === "\n") {
        // A missing closing brace must not consume the next indented entry.
        nextEntry.lastIndex = pos + 1;
        if (nextEntry.test(text)) return null;
      }
      pos++;
    }
    return null;
  }

  while (pos < text.length) {
    header.lastIndex = pos;
    const entry = header.exec(text);
    if (!entry) break;
    pos = header.lastIndex;
    if (!entry[1]) continue;
    const type = entry[1].toLowerCase();
    const end = entry[2] === "{" ? "}" : ")";
    if (["comment", "preamble", "string"].includes(type)) {
      if (end === "}") {
        pos--;
        valuePart(true);
      } else {
        while (pos < text.length && text[pos] !== ")") pos++;
      }
      continue;
    }
    const fields: Fields = new Map();
    add(fields, "type", type);
    while (pos < text.length && ![",", end, "@"].includes(text[pos])) pos++;
    let valid = true;
    while (text[pos] === ",") {
      pos++;
      space();
      if (text[pos] === end) break;
      key.lastIndex = pos;
      const field = key.exec(text);
      if (!field) { valid = false; break; }
      pos = key.lastIndex;
      const parts: string[] = [];
      while (true) {
        const part = valuePart();
        if (part === null) { valid = false; break; }
        parts.push(part);
        space();
        if (text[pos] !== "#") break;
        pos++;
        space();
      }
      if (!valid) break;
      add(fields, field[1].toLowerCase(), parts.join(""));
    }
    if (valid && text[pos] === end) {
      pos++;
      yield fields;
    } else yield null;
  }
}

export function normalizeDoi(value?: string | null) {
  const doi = value?.trim().toLowerCase().replace(/^doi:\s*/, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//, "");
  return doi && doi.length <= 255 && /^10\.\d{4,9}\/\S+$/.test(doi) ? doi : null;
}

export function normalizePmid(value?: string | null) {
  const pmid = value?.trim().replace(/^pmid:\s*/i, "");
  return pmid && /^\d{1,10}$/.test(pmid) && Number(pmid) > 0 ? String(Number(pmid)) : null;
}

function toRecord(fields: Fields, format: ReferenceRecord["format"], warn: Warn): ReferenceRecord | null {
  const bib = format === "bibtex";
  const decode = (s: string) => bib ? latex(s) : s;
  const items = (...keys: string[]) => keys.flatMap((k) => fields.get(k) ?? []);
  const first = (...keys: string[]) => decode(items(...keys)[0] ?? "");
  const title = first("title", "TI", "T1", "CT");
  if (!title) return null;
  const authors: string[] = bib ? [] : (fields.get("AU") ?? items("A1", "FAU"));
  const literalAuthors: number[] = [];
  if (bib) for (const value of items("author")) appendAuthors(value, authors, literalAuthors);
  const keywords = items("keywords", "keyword", "KW").flatMap((s) => s.split(bib ? /[,;]/ : /;/))
    .map((s) => decode(s.trim())).filter(Boolean);
  const type = first("type", "TY") || null;
  const journal = first("journal", "journaltitle", "booktitle", "JO", "JF", "T2", "JA", "J1", "J2") || null;
  const abstract = first("abstract", "AB", "N2") || null;
  if (title.length > 10000 || (abstract?.length ?? 0) > 100000 || (journal?.length ?? 0) > 500 ||
      (type?.length ?? 0) > 100 || authors.length > 500 || keywords.length > 500 ||
      authors.some((s) => s.length > 255) || keywords.some((s) => s.length > 255)) {
    warn("Some entries exceeded field length or author and keyword limits.");
    return null;
  }
  const yearText = first("year", "date", "PY", "Y1", "DA", "DP");
  const year = Number(/(?:^|\D)([1-9]\d{3})(?!\d)/.exec(yearText)?.[1]) || null;
  const urls = items("UR", "url");
  const doiText = items("doi", "DO")[0]?.replace(/\\([_&%#$])/g, "$1");
  const doi = normalizeDoi(doiText) ?? urls.map(normalizeDoi).find(Boolean) ?? null;
  // AN is a source-specific accession number, not necessarily a PMID.
  const accession = first("AN");
  const pmidText = first("pmid", "PMID", "PM") ||
    (/^pmid:/i.test(accession) || /^(pubmed|medline)\b/i.test(first("DB")) ? accession : "");
  const pubmed = urls.find((url) => /^https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//i.test(url));
  const pmid = normalizePmid(pmidText) ?? normalizePmid(pubmed?.split("/")[3]?.split(/[?#]/)[0]);
  const count = first("citations", "citedby", "citedbycount", "timescited", "times-cited", "TC") ||
    /^(?:cited by|times cited)\s*:\s*(\d+)(?:\s|;|$)/i.exec(first("note", "N1"))?.[1] || "";
  const citations = /^\d{1,10}$/.test(count) && Number(count) <= 2147483647 ? Number(count) : null;
  if ((yearText && !year) || (doiText && !doi) || (pmidText && !pmid) || (count && citations === null)) {
    warn("Invalid years, identifiers or citation counts were left blank.");
  }
  const record: ReferenceRecord = { format, title, authors, year, journal, doi, pmid, abstract, keywords, type, citations };
  if (literalAuthors.length) record.literalAuthors = literalAuthors;
  return record;
}

export function parseReferences(text: string, format: ReferenceRecord["format"]) {
  const records: ReferenceRecord[] = [];
  const warnings = new Set<string>();
  const warn = (message: string) => warnings.add(message);
  let skipped = 0;
  if (text.includes("\0")) return { records, skipped, warnings: ["Use a plain UTF-8 text file without null characters."] };
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const entries = format === "ris" ? risEntries(input, warn) : bibEntries(input, warn);
  for (const fields of entries) {
    if (records.length + skipped >= 10000) throw new RangeError("Import up to 10,000 entries at a time.");
    const record = fields && toRecord(fields, format, warn);
    if (record) records.push(record);
    else skipped++;
  }
  if (skipped) warn("Skipped malformed entries, entries without a title or entries exceeding field limits.");
  if (!records.length) warn("No readable references found. Check the file format and titles.");
  return { records, skipped, warnings: [...warnings] };
}

// Preserve the two independent matches. A bridge between existing papers
// must never combine them or transfer one paper's identifier to the other.
export function matchReferences(records: ReferenceRecord[]) {
  const byDoi = new Map<string, number>();
  const byPmid = new Map<string, number>();
  return records.map((record, index) => {
    const doi = normalizeDoi(record.doi);
    const pmid = normalizePmid(record.pmid);
    const doiMatch = doi ? byDoi.get(doi) : undefined;
    const pmidMatch = pmid ? byPmid.get(pmid) : undefined;
    const anchor = doiMatch ?? pmidMatch ?? index;
    if (doi && doiMatch === undefined) byDoi.set(doi, anchor);
    if (pmid && pmidMatch === undefined) byPmid.set(pmid, anchor);
    return { anchor, doi, pmid, doiMatch, pmidMatch };
  });
}

export function deduplicateReferences(records: ReferenceRecord[]): ReferenceRecord[] {
  const unique = new Map<number, ReferenceRecord>();
  matchReferences(records).forEach(({ anchor, doi, pmid, doiMatch, pmidMatch }, index) => {
    const retained = unique.get(anchor);
    if (!retained) unique.set(anchor, { ...records[index], doi, pmid });
    else {
      if (doiMatch === undefined) retained.doi ??= doi;
      if (pmidMatch === undefined) retained.pmid ??= pmid;
    }
  });
  return [...unique.values()];
}
