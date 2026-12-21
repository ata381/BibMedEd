import { add, normalizeDoi, type Fields, type Warn } from "./import-fields";

const recordStart = /^PMID[ \t]*-/;

// https://pubmed.ncbi.nlm.nih.gov/help/#pubmed-format
function pubmedRecord(lines: string[], warn: Warn): Fields | null {
  if (!recordStart.test(lines[0])) {
    warn("Each PubMed entry should start with PMID-. Export an .nbib file using Send to → Citation Manager.");
    return null;
  }
  const raw: Fields = new Map();
  const fields: Fields = new Map();
  let tag = "";
  let parts: string[] = [];
  let fullName = false;
  function finishTag() {
    const value = parts.join(" ").trim();
    if (!value) return;
    // FAU and the following AU describe one author. Older records can have AU alone.
    if (tag === "FAU" || tag === "AU" || tag === "CN") {
      if (tag === "CN") add(fields, "literalAuthor", String(fields.get("AU")?.length ?? 0));
      if (tag !== "AU" || !fullName) add(fields, "AU", value);
    } else {
      add(raw, tag, value);
    }
    if (tag !== "AUID") fullName = tag === "FAU";
  }
  for (const line of lines) {
    const match = /^([A-Z][A-Z0-9]{1,3})[ \t]*-[ \t]*(.*)$/.exec(line);
    if (match) {
      finishTag();
      tag = match[1];
      parts = [match[2]];
    } else if (/^[ \t]/.test(line)) {
      parts.push(line.trim());
    } else {
      warn("Some untagged PubMed lines were ignored. Check the original .nbib export for missing text.");
    }
  }
  finishTag();

  const first = (key: string) => raw.get(key)?.[0] ?? "";
  add(fields, "pmid", first("PMID"));
  add(fields, "title", first("TI") || first("TT") || first("BTI"));
  add(fields, "journal", first("JT") || first("TA"));
  add(fields, "abstract", first("AB") || first("OAB"));
  const article = raw.get("PT")?.find((type) => type.toLowerCase() === "journal article");
  add(fields, "type", article || first("PT"));
  // DP may be a season or range. DEP is the electronic publication date (YYYYMMDD).
  const date = first("DP") || first("DEP");
  add(fields, "year", date.replace(/^(\d{4})\d{4}$/, "$1"));

  for (const id of [...(raw.get("AID") ?? []), ...(raw.get("LID") ?? [])]) {
    const candidate = id.replace(/\s*\[doi\]$/i, "");
    if (candidate === id && /\[[a-z]+\]$/i.test(id)) continue;
    const doi = normalizeDoi(candidate);
    if (doi) {
      add(fields, "doi", doi);
      break;
    }
    if (candidate !== id) warn("An invalid PubMed DOI was ignored. Check the AID or LID tags.");
  }
  for (const term of raw.get("OT") ?? []) add(fields, "KW", term);
  for (const heading of raw.get("MH") ?? []) {
    // Keep the MeSH descriptor without the major-topic star or subheadings.
    add(fields, "indexTerm", heading.split("/", 1)[0].replace(/^\*/, ""));
  }
  // RF counts references listed by the paper. PubMed supplies no cited-by count.
  return fields;
}

export function* pubmedEntries(text: string, warn: Warn): Generator<Fields | null> {
  let lines: string[] = [];
  for (const [line] of text.matchAll(/^[^\n]*/gm)) {
    if (lines.length && (!line.trim() || recordStart.test(line))) {
      yield pubmedRecord(lines, warn);
      lines = [];
    }
    if (line.trim()) lines.push(line);
  }
  if (lines.length) yield pubmedRecord(lines, warn);
}
