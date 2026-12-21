import {
  MAX_ENTRIES, MAX_FILES, MAX_INPUT_BYTES, MAX_REASON, PROJECT_VERSION, type ReviewProject,
} from "./project-types";
import { formatNames, normalizeDoi, normalizePmid, type ReferenceRecord } from "./references";
import { resolveProject } from "./review-project";

// One control character may occupy six bytes in JSON. Allow space for the
// record envelopes, decisions and a 300-character reason per reference too.
export const MAX_PROJECT_BYTES = 88 * 1024 * 1024;
const invalid = "Invalid project data. Choose an intact .bibmeded file.";
const tooLarge = "The project file exceeds the 88 MiB limit.";

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error(invalid);
}

function shape(value: unknown, fields: string[]) {
  check(value && typeof value === "object" && !Array.isArray(value));
  check(Object.keys(value).every(key => fields.includes(key)));
}

function integer(n: number, max: number, min = 0) {
  return Number.isSafeInteger(n) && n >= min && n <= max;
}

function text(value: string, limit: number) {
  return typeof value === "string" && value.length <= limit && value.trim() && !value.includes("\0");
}

function validateRecord(row: ReferenceRecord) {
  shape(row, ["format", "title", "authors", "literalAuthors", "keywords", "indexedKeywords", "year", "citations", "journal", "abstract", "type", "doi", "pmid"]);
  check(text(row.title, 10000));
  check(row.year === null || integer(row.year, 9999, 1000));
  check(row.citations === null || integer(row.citations, 2147483647));
  check(row.journal === null || text(row.journal, 500));
  check(row.abstract === null || text(row.abstract, 100000));
  check(row.type === null || text(row.type, 100));
  check(row.doi === null || (text(row.doi, 255) && normalizeDoi(row.doi) === row.doi));
  check(row.pmid === null || (text(row.pmid, 10) && normalizePmid(row.pmid) === row.pmid));
  for (const labels of [row.authors, row.keywords]) {
    check(Array.isArray(labels) && labels.length <= 500 && labels.every(label => text(label, 255)));
  }
  if (row.indexedKeywords !== undefined) {
    const indices = row.indexedKeywords;
    check(row.format === "pubmed" || row.format === "scopus" || row.format === "wos");
    check(Array.isArray(indices) && indices.length <= row.keywords.length);
    check(indices.every((n, i) => integer(n, row.keywords.length - 1) && (i === 0 || n > indices[i - 1])));
  }
  if (row.literalAuthors !== undefined) {
    const literals = row.literalAuthors;
    check(row.format === "bibtex" || row.format === "pubmed" || row.format === "wos");
    check(Array.isArray(literals) && literals.length <= row.authors.length);
    check(literals.every((n, i) => integer(n, row.authors.length - 1) && (i === 0 || n > literals[i - 1])));
  }
  const fields = [row.title, row.journal, row.abstract, row.type, row.doi, row.pmid, ...row.authors, ...row.keywords];
  return fields.reduce((length, value) => length + (value?.length ?? 0), 0);
}

function validId(id: string) {
  return typeof id === "string" && /^[1-9]\d?\.[1-9]\d{0,4}$/.test(id);
}

function validate(project: ReviewProject) {
  shape(project, ["kind", "version", "matchPolicy", "example", "sources", "exclusions", "choices", "assignments"]);
  check(project.kind === "bibmeded" && typeof project.example === "boolean");
  if ((project.version !== 1 && project.version !== PROJECT_VERSION) || project.matchPolicy !== "exact-v1") {
    throw new Error("Unsupported project version. Open it with a compatible version of BibMedEd.");
  }
  check(Array.isArray(project.sources) && project.sources.length > 0 && project.sources.length <= MAX_FILES);
  let entries = 0;
  let bytes = 0;
  let parsed = 0;
  let previousBatch = 0;
  for (const [index, source] of project.sources.entries()) {
    shape(source, ["id", "batchId", "name", "size", "format", "skipped", "warnings", "records"]);
    check(source.id === index + 1 && integer(source.batchId, previousBatch + 1, Math.max(1, previousBatch)));
    previousBatch = source.batchId;
    check(text(source.name, 1024));
    check(typeof source.format === "string" && Object.hasOwn(formatNames, source.format));
    if (project.version === 1) check(source.format === "ris" || source.format === "bibtex");
    check(integer(source.size, MAX_INPUT_BYTES) && integer(source.skipped, MAX_ENTRIES));
    check(Array.isArray(source.warnings) && source.warnings.length <= 20 && source.warnings.every(w => text(w, 500)));
    check(Array.isArray(source.records));
    parsed += source.records.length;
    bytes += source.size;
    entries += source.records.length + source.skipped;
    check(entries <= MAX_ENTRIES && bytes <= MAX_INPUT_BYTES);
    let characters = 0;
    for (const row of source.records) {
      characters += validateRecord(row);
      check(characters <= source.size);
      check(row.format === source.format);
    }
  }
  check(parsed > 0 && bytes > 0);
  for (const decisions of [project.exclusions, project.choices, project.assignments]) {
    check(Array.isArray(decisions) && decisions.length <= parsed);
  }
  for (const exclusion of project.exclusions) {
    shape(exclusion, ["groupId", "reason"]);
    check(validId(exclusion.groupId));
    check(exclusion.reason === undefined || text(exclusion.reason, MAX_REASON));
  }
  for (const choice of project.choices) {
    shape(choice, ["groupId", "preferredId"]);
    check(validId(choice.groupId) && validId(choice.preferredId));
  }
  for (const assignment of project.assignments) {
    shape(assignment, ["recordId", "targetGroupId"]);
    check(validId(assignment.recordId) && validId(assignment.targetGroupId));
  }
  try {
    resolveProject(project);
  } catch {
    throw new Error("The project contains inconsistent review decisions. Choose an intact copy.");
  }
}

export function projectBlob(project: ReviewProject) {
  validate(project);
  const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
  if (blob.size > MAX_PROJECT_BYTES) throw new Error(tooLarge);
  return blob;
}

export async function readProject(file: File): Promise<ReviewProject> {
  if (file.size > MAX_PROJECT_BYTES) throw new Error(tooLarge);
  let candidate: ReviewProject;
  try {
    const input = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    candidate = JSON.parse(input);
  } catch {
    throw new Error(invalid);
  }
  validate(candidate);
  candidate.version = PROJECT_VERSION;
  return candidate;
}
