import { columns, termKey, type EvidenceRow } from "./evidence";
import {
  findingsFit, MAX_FINDING, MAX_STUDY_FIELD, MAX_SUPPORT_LENGTH, type EvidenceSpan,
  type ReviewProject, type StudyDetails,
} from "./project-types";
import { resolveProject, type ReviewMember } from "./review-project";

export type Field = typeof columns[number] | "finding";
export type Origin = EvidenceSpan["origin"];
export const fieldNames = { methods: "Methods", population: "Population", outcome: "Outcome", finding: "Finding" };
export type Candidate = { row: EvidenceRow; source: ReviewMember };
export type Suggestion = {
  source: ReviewMember;
  field: Field;
  original: string;
  draft: string;
  support: EvidenceSpan;
  decision: "pending" | "approved" | "rejected";
};

export function candidate(row: EvidenceRow): Candidate | null {
  const members = row.group.members;
  const source = members.find(m => m.id === row.group.preferredId && m.record.abstract?.trim())
    ?? members.find(m => m.record.abstract?.trim());
  return source ? { row, source } : null;
}

export function validDraft(field: Field, text: string) {
  return !!text.trim() && !text.includes("\0") && text.length <= (field === "finding" ? MAX_FINDING : MAX_STUDY_FIELD);
}

// Model output is untrusted. Resolve the quote locally against this copy, never
// accept offsets, approval flags, IDs or arbitrary properties from a provider.
export function checkSuggestions({ row, source }: Candidate, origin: Origin, data: unknown) {
  if (!data || typeof data !== "object" || !("suggestions" in data) ||
      !Array.isArray(data.suggestions) || data.suggestions.length > 6) {
    throw new Error("Invalid extraction response.");
  }
  const abstract = source.record.abstract ?? "";
  const items: Suggestion[] = [];
  let existing = 0;
  let invalid = 0;
  for (const raw of data.suggestions) {
    const { field, passage, value } = raw ?? {};
    if (typeof field !== "string" || !Object.hasOwn(fieldNames, field) ||
        typeof value !== "string" || !validDraft(field as Field, value) ||
        typeof passage !== "string" || !passage.trim() || passage.length > MAX_SUPPORT_LENGTH ||
        /[\uD800-\uDFFF]/u.test(passage)) {
      invalid++;
      continue;
    }
    const start = abstract.indexOf(passage);
    const key = field as Field;
    if (start < 0 || (key === "finding" ? items.filter(i => i.field === key).length >= 3
      : items.some(i => i.field === key))) {
      invalid++;
      continue;
    }
    if (key === "finding" ? row.findings.some(f => termKey(f.text) === termKey(value)) ||
      items.some(i => i.field === key && termKey(i.original) === termKey(value))
      : row.studies.some(s => s[key])) {
      existing++;
      continue;
    }
    items.push({ field: key, original: value.trim(), draft: value.trim(), source,
      support: { start, end: start + passage.length, origin }, decision: "pending" });
  }
  const order: Field[] = [...columns, "finding"];
  items.sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field));
  return { items, existing, invalid };
}

// A single immutable update keeps failed checks from committing a partial batch.
export function applyApproved(project: ReviewProject, items: Suggestion[]) {
  const findings = project.findings.slice();
  const studies = new Map(project.studies.map(s => [s.recordId, s]));
  const { groups, conflicts } = resolveProject(project);
  if (conflicts.length) throw new Error("Resolve duplicate copies before saving evidence.");
  const excluded = new Set(project.exclusions.map(e => e.groupId));
  const groupFor = new Map(groups.filter(g => !excluded.has(g.id))
    .flatMap(g => g.members.map(m => [m.id, g.id] as const)));
  const known = new Set(findings.map(f => groupFor.get(f.recordId) + ":" + termKey(f.text)));
  const filled = new Set(project.studies.flatMap(s =>
    columns.filter(k => s[k]).map(k => groupFor.get(s.recordId) + ":" + k)));
  let count = 0;
  for (const item of items) {
    if (item.decision !== "approved") continue;
    const { field, source, original } = item;
    const text = item.draft.trim();
    const recordId = source.id;
    const support: EvidenceSpan = { ...item.support };
    if (text !== original) support.edited = true;
    const record = project.sources[source.sourceId - 1]?.records[source.ordinal - 1];
    const group = groupFor.get(recordId);
    if (!group || record !== source.record || recordId !== source.sourceId + "." + source.ordinal || !validDraft(field, text)) {
      throw new Error("The paper or entry changed. Reopen extraction to start again.");
    }
    if (field === "finding") {
      const key = group + ":" + termKey(text);
      if (known.has(key)) throw new Error("This finding already exists. Edit or reject the duplicate.");
      known.add(key);
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
      findings.push({ id, recordId, text, location: "Abstract", support });
    } else {
      const prior: StudyDetails = studies.get(recordId) ?? { recordId };
      const key = group + ":" + field;
      if (filled.has(key)) throw new Error("This field already has an entry. Reopen extraction to review the current values.");
      filled.add(key);
      studies.set(recordId, { ...prior, [field]: text, support: { ...prior.support, [field]: support } });
    }
    count++;
  }
  const details = Array.from(studies.values());
  if (!count) throw new Error("Approve at least one entry first.");
  if (!findingsFit(findings, details)) throw new Error("Project limit reached. Save fewer entries or shorten your edits.");
  return { ...project, studies: details, findings };
}

// These are teaching examples. They only apply to the bundled synthetic text.
export function exampleResponse(abstract: string) {
  const first = "Medical students rated their confidence immediately after a simulation with instructor feedback.";
  const result = "Of 40 students, 32 reported greater confidence.";
  const second = "Residents completed a skills assessment four weeks after peer practice in simulation.";
  const alternate = "Medical students rated their confidence right after instructor feedback.";
  const third = "Tutors described the feedback they provided to medical students during case discussions.";
  const samples = [];
  if (abstract === first || abstract === first + " " + result + " Clinical performance was not assessed." || abstract === alternate) {
    samples.push(
      ["methods", "Self-reported confidence rating", "rated their confidence"],
      ["population", "Medical students", "Medical students"],
      ["outcome", "Confidence immediately after feedback", abstract === alternate ? alternate : first],
    );
    if (abstract.includes(result)) samples.push(["finding", "32 of 40 students reported greater confidence.", result]);
  } else if (abstract === second) {
    samples.push(
      ["methods", "Skills assessment", "completed a skills assessment"],
      ["population", "Residents", "Residents"],
      ["outcome", "Performance four weeks after peer practice", second],
    );
  } else if (abstract === third) {
    samples.push(["population", "Tutors", "Tutors described the feedback they provided"]);
  }
  return { suggestions: samples.map(([field, value, passage]) => ({ field, value, passage })) };
}
