import {
  findingsFit, MAX_ENTRIES, MAX_FILES, MAX_FINDING, MAX_FINDINGS, MAX_INPUT_BYTES, MAX_LOCATION,
  MAX_OUTCOMES, MAX_REASON, MAX_STUDY_FIELD, MAX_SUPPORT_LENGTH, MAX_THEME, PROJECT_VERSION, type EvidenceSpan, type ReviewProject,
} from "./project-types";
import { termKey } from "./evidence";
import {
  formatNames, MAX_IMPORTED_NOTE, MAX_IMPORTED_NOTES, normalizeDoi, normalizePmid, type ReferenceRecord,
} from "./references";
import { resolveProject } from "./review-project";

// Allow 88 MiB for sources and decisions, plus 14 MiB for two million
// research characters (six JSON bytes each at most) and 20,000 row envelopes.
// Up to 80,000 source spans fit in an additional 8 MiB without copying abstracts.
export const MAX_PROJECT_BYTES = (88 + 14 + 8) * 1024 * 1024;
const invalid = "Invalid project data. Choose an intact .bibmeded file.";
const tooLarge = `The project file exceeds the ${MAX_PROJECT_BYTES / 1024 / 1024} MiB limit.`;

type ProjectInput =
  | ReviewProject
  | (Omit<ReviewProject, "version"> & { version: 3 | 4 })
  | (Omit<ReviewProject, "version" | "findings" | "studies"> & {
      version: 1 | 2;
      findings?: never;
      studies?: never;
    });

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

function validateRecord(row: ReferenceRecord, version: ProjectInput["version"]) {
  shape(row, ["format", "title", "authors", "literalAuthors", "keywords", "indexedKeywords", "year", "citations", "journal", "abstract", "type", "doi", "pmid", "notes"]);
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
  if (row.notes !== undefined) {
    check(version >= 3 && (row.format === "ris" || row.format === "bibtex"));
    check(Array.isArray(row.notes) && row.notes.length <= MAX_IMPORTED_NOTES);
    check(row.notes.every(note => text(note, MAX_IMPORTED_NOTE)));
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
  const fields = [row.title, row.journal, row.abstract, row.type, row.doi, row.pmid, ...row.authors, ...row.keywords, ...(row.notes ?? [])];
  return fields.reduce((length, value) => length + (value?.length ?? 0), 0);
}

function validId(id: string) {
  return typeof id === "string" && /^[1-9]\d?\.[1-9]\d{0,4}$/.test(id);
}

export function recordAbstract(project: ReviewProject, id: string): string {
  check(validId(id));
  const [source, ordinal] = id.split(".").map(Number);
  const record = project.sources[source - 1]?.records[ordinal - 1];
  check(record);
  return record.abstract ?? "";
}

function validateSupport(span: EvidenceSpan, abstract: string, example: boolean) {
  shape(span, ["start", "end", "origin", "edited"]);
  check(span.origin === "browser" || span.origin === "server" || (example && span.origin === "example"));
  check(span.edited === undefined || span.edited === true);
  check(integer(span.start, abstract.length - 1) && integer(span.end, abstract.length, span.start + 1));
  const passage = abstract.slice(span.start, span.end);
  // Reject offsets that split a surrogate pair.
  check(text(passage, MAX_SUPPORT_LENGTH) && !/[\uD800-\uDFFF]/u.test(passage));
  return passage;
}

function validateResearch(project: ReviewProject, version: 3 | 4 | typeof PROJECT_VERSION) {
  check(Array.isArray(project.findings) && project.findings.length <= MAX_FINDINGS);
  const ids = new Set<string>();
  const linkedResults = new Set<string>();
  for (const finding of project.findings) {
    shape(finding, ["id", "recordId", "text", "location", "theme", "quote", "support"]);
    check(typeof finding.id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(finding.id) && !ids.has(finding.id));
    ids.add(finding.id);
    const abstract = recordAbstract(project, finding.recordId);
    check(text(finding.text, MAX_FINDING));
    check(finding.quote === undefined || finding.quote === true);
    check(finding.location === undefined || text(finding.location, MAX_LOCATION));
    check(finding.theme === undefined || text(finding.theme, MAX_THEME));
    if (finding.support !== undefined) {
      check(version >= 4);
      const passage = validateSupport(finding.support, abstract, project.example);
      if (finding.quote) check(passage.includes(finding.text));
      linkedResults.add(finding.recordId);
    }
  }
  check(Array.isArray(project.studies) && project.studies.length <= MAX_ENTRIES);
  const studied = new Set<string>();
  const fields = version >= 5
    ? ["methods", "population", "outcome", "status", "conclusion"] as const
    : ["methods", "population", "outcome"] as const;
  const studyKeys = ["recordId", ...fields, "support"];
  if (version >= 5) studyKeys.push("extraOutcomes");
  for (const study of project.studies) {
    shape(study, studyKeys);
    const abstract = recordAbstract(project, study.recordId);
    check(!studied.has(study.recordId));
    studied.add(study.recordId);
    const values = fields.map(key => study[key]);
    check(values.some(value => value !== undefined));
    check(values.every(value => value === undefined || text(value, MAX_STUDY_FIELD)));
    check(study.status === undefined || study.status === "planned" || study.status === "reported");
    if (study.status === "planned") check(study.conclusion === undefined && !linkedResults.has(study.recordId));
    if (study.extraOutcomes !== undefined) {
      check(study.outcome && Array.isArray(study.extraOutcomes));
      check(study.extraOutcomes.length > 0 && study.extraOutcomes.length < MAX_OUTCOMES);
      const outcomes = new Set([termKey(study.outcome)]);
      for (const item of study.extraOutcomes) {
        shape(item, ["text", "support"]);
        check(text(item.text, MAX_STUDY_FIELD));
        const key = termKey(item.text);
        check(!outcomes.has(key));
        outcomes.add(key);
        if (item.support !== undefined) validateSupport(item.support, abstract, project.example);
      }
    }
    if (study.support !== undefined) {
      check(version >= 4);
      shape(study.support, [...fields]);
      check(Object.keys(study.support).length);
      for (const key of fields) {
        if (!Object.hasOwn(study.support, key)) continue;
        const span = study.support[key];
        check(study[key] && span);
        validateSupport(span, abstract, project.example);
      }
    }
  }
  check(findingsFit(project.findings, project.studies));
}

function validate(project: ProjectInput): ReviewProject {
  shape(project, ["kind", "version", "matchPolicy", "example", "sources", "exclusions", "choices", "assignments", "findings", "studies"]);
  check(project.kind === "bibmeded" && typeof project.example === "boolean");
  if (![1, 2, 3, 4, PROJECT_VERSION].includes(project.version) || project.matchPolicy !== "exact-v1") {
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
      characters += validateRecord(row, project.version);
      check(characters <= source.size);
      check(row.format === source.format);
    }
  }
  check(parsed > 0 && bytes > 0);
  let current: ReviewProject;
  if (project.version === 3 || project.version === 4 || project.version === PROJECT_VERSION) {
    current = { ...project, version: PROJECT_VERSION };
    validateResearch(current, project.version);
  } else {
    check(project.findings === undefined && project.studies === undefined);
    current = { ...project, version: PROJECT_VERSION, findings: [], studies: [] };
  }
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
    resolveProject(current);
  } catch {
    throw new Error("The project contains inconsistent review decisions. Choose an intact copy.");
  }
  return current;
}

export function projectBlob(project: ReviewProject) {
  validate(project);
  const blob = new Blob([JSON.stringify(project)], { type: "application/json" });
  if (blob.size > MAX_PROJECT_BYTES) throw new Error(tooLarge);
  return blob;
}

export async function readProject(file: File): Promise<ReviewProject> {
  if (file.size > MAX_PROJECT_BYTES) throw new Error(tooLarge);
  let candidate: ProjectInput;
  try {
    const input = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    candidate = JSON.parse(input);
  } catch {
    throw new Error(invalid);
  }
  return validate(candidate);
}
