import { add, type Fields, type Warn } from "./import-fields";

// TC counts Core Collection citations. Z9 includes other databases and NR counts references.
const tags = new Map(Object.entries({
  TI: "title", SO: "journal", AB: "abstract", PY: "year", DI: "doi",
  PM: "pmid", TC: "citations", DT: "type", DE: "KW", ID: "indexTerm",
}));
const authorTags = new Set(["AU", "AF", "CA", "BA", "BF", "GP"]);

function withAuthors(fields: Fields, names: Fields, warn: Warn) {
  // For a chapter, the book authors need not be the authors of the chapter.
  const book = !names.has("AU") && !names.has("AF") && !names.has("CA");
  const short = names.get(book ? "BA" : "AU") ?? [];
  const full = names.get(book ? "BF" : "AF") ?? [];
  if (full.length && full.length < short.length) {
    warn("Some Web of Science full author lists were incomplete. Abbreviated names were used instead.");
  }
  const authors = full.length >= short.length ? full : short;
  const groups = names.get(book ? "GP" : "CA") ?? [];
  for (const name of groups) {
    add(fields, "literalAuthor", String(authors.length));
    authors.push(name);
  }
  fields.set("AU", authors);
  return fields;
}

export function* wosEntries(text: string, warn: Warn): Generator<Fields | null> {
  let fields: Fields | null = null;
  let names: Fields = new Map();
  let tag = "";
  let parts: string[] = [];
  let found = false;
  function flush() {
    const key = tags.get(tag);
    if (fields && key) add(fields, key, parts.join(" "));
    parts = [];
    tag = "";
  }

  for (const [line] of text.matchAll(/[^\n]+/g)) {
    if (!line.trim()) continue;
    if (/^(?:   |\t)/.test(line)) {
      if (authorTags.has(tag)) add(names, tag, line);
      else if (tags.has(tag)) parts.push(line);
      continue;
    }

    flush();
    if (/^PT +[A-Z]\s*$/.test(line)) {
      if (fields) {
        warn("Some Web of Science records lacked an ER end tag. Check the preview for incomplete records.");
        yield withAuthors(fields, names, warn);
      }
      found = true;
      fields = new Map();
      names = new Map();
    } else if (/^ER\s*$/.test(line)) {
      if (fields) yield withAuthors(fields, names, warn);
      else yield null;
      fields = null;
    } else if (/^EF\s*$/.test(line)) {
      break;
    } else if (fields) {
      const match = /^([A-Z][A-Z0-9]) (.*)$/.exec(line);
      if (!match) {
        warn("Some Web of Science lines could not be read. Export again as a Plain Text File.");
        continue;
      }
      tag = match[1];
      if (authorTags.has(tag)) add(names, tag, match[2]);
      else if (tags.has(tag)) parts.push(match[2]);
    }
  }

  if (fields) {
    flush();
    warn("Some Web of Science records lacked an ER end tag. Check the preview for incomplete records.");
    yield withAuthors(fields, names, warn);
  }
  if (!found) warn("In Web of Science, export as a Plain Text File with full records (PT to ER).");
}
