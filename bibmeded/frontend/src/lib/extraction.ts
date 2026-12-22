import { MAX_SUGGESTIONS } from "./ai-provider";
import { columns, statusLabels, studyOutcomes, termKey, type EvidenceRow } from "./evidence";
import {
  findingsFit, MAX_FINDING, MAX_OUTCOMES, MAX_STUDY_FIELD, MAX_SUPPORT_LENGTH, type EvidenceSpan,
  type ReviewProject, type StudyDetails,
} from "./project-types";
import { resolveProject, type ReviewMember } from "./review-project";

export type Field = typeof columns[number] | "finding" | "conclusion" | "planned" | "reported";
export type Origin = EvidenceSpan["origin"];
export const fieldNames = {
  methods: "Methods", population: "Population", outcome: "Outcome", finding: "Finding",
  conclusion: "Authors’ conclusion", planned: "Study status", reported: "Study status",
};
export function isStatus(field: Field): field is "planned" | "reported" {
  return field === "planned" || field === "reported";
}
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
      !Array.isArray(data.suggestions) || data.suggestions.length > MAX_SUGGESTIONS) {
    throw new Error("Invalid extraction response.");
  }
  const abstract = source.record.abstract ?? "";
  const candidates: Suggestion[] = [];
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
    if (start < 0 || (origin !== "example" && !passage.includes(value.trim()))) {
      invalid++;
      continue;
    }
    const original = isStatus(key) ? statusLabels[key]
      : origin !== "example" && (key === "finding" || key === "conclusion") ? passage.trim() : value.trim();
    candidates.push({ field: key, original, draft: original, source,
      support: { start, end: start + passage.length, origin }, decision: "pending" });
  }
  // A protocol warning must take precedence even when the provider puts results first.
  const planned = candidates.some(i => i.field === "planned") || row.studies.some(s => s.status === "planned");
  const reported = candidates.some(i => i.field === "reported") ||
    row.studies.some(s => s.status === "reported" || s.conclusion) || row.findings.some(f => f.support);
  const recorded = row.studies.flatMap(s => studyOutcomes(s).map(o => ({ ...o, recordId: s.recordId })));
  const items: Suggestion[] = [];
  for (const item of candidates) {
    const { field: key, original, support } = item;
    const matches = items.filter(i => i.field === key);
    const repeated = matches.some(i => termKey(i.original) === termKey(original));
    const repeatable = key === "outcome" || key === "finding";
    if ((planned && (key === "finding" || key === "conclusion" || (reported && isStatus(key)))) ||
        (!repeatable && matches.length) || (key === "finding" && matches.length >= 3)) {
      invalid++;
      continue;
    }
    const alreadySaved = isStatus(key) ? row.studies.some(s => s.status)
      : key === "outcome" ? matches.length + recorded.length >= MAX_OUTCOMES || recorded.some(o =>
          termKey(o.text) === termKey(original) || (o.recordId === source.id && o.support?.edited &&
            o.support.start === support.start && o.support.end === support.end &&
            (origin === "example" || abstract.slice(support.start, support.end).trim() === original)))
      : key === "finding" ? row.findings.some(f => termKey(f.text) === termKey(original))
      : row.studies.some(s => s[key]);
    if (repeated || alreadySaved) {
      existing++;
      continue;
    }
    items.push(item);
  }
  const order: Field[] = ["planned", "reported", ...columns, "conclusion", "finding"];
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
    (["methods", "population", "status", "conclusion"] as const)
      .filter(k => s[k]).map(k => groupFor.get(s.recordId) + ":" + k)));
  const planned = new Set(project.studies.filter(s => s.status === "planned").map(s => groupFor.get(s.recordId)));
  const reported = new Set(project.findings.filter(f => f.support).map(f => groupFor.get(f.recordId)));
  const outcomes = new Map<string, string[]>();
  for (const study of project.studies) {
    const group = groupFor.get(study.recordId);
    if (group) {
      const saved = outcomes.get(group) ?? [];
      saved.push(...studyOutcomes(study).map(o => termKey(o.text)));
      outcomes.set(group, saved);
    }
  }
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
    if (field === "planned") {
      if (reported.has(group) || filled.has(group + ":conclusion")) throw new Error("Check the study status against existing results.");
      planned.add(group);
    }
    if (field === "finding" || field === "conclusion") {
      if (planned.has(group)) throw new Error("A planned study cannot have extracted results. Check the study status.");
      reported.add(group);
    }
    if (field === "finding") {
      const key = group + ":" + termKey(text);
      if (known.has(key)) throw new Error("This finding already exists. Edit or reject the duplicate.");
      known.add(key);
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
      findings.push({ id, recordId, text, location: "Abstract", support });
    } else {
      const prior: StudyDetails = studies.get(recordId) ?? { recordId };
      if (field === "outcome") {
        const saved = outcomes.get(group) ?? [];
        if (saved.length >= MAX_OUTCOMES || saved.includes(termKey(text))) {
          throw new Error("Keep up to three distinct outcomes per paper. Edit or reject the duplicate.");
        }
        outcomes.set(group, [...saved, termKey(text)]);
        if (prior.outcome) {
          studies.set(recordId, { ...prior, extraOutcomes: [...prior.extraOutcomes ?? [], { text, support }] });
        } else {
          studies.set(recordId, { ...prior, outcome: text, support: { ...prior.support, outcome: support } });
        }
      } else {
        const property = isStatus(field) ? "status" : field;
        if (isStatus(field) && text !== statusLabels[field]) throw new Error("Review the study status again.");
        const key = group + ":" + property;
        if (filled.has(key)) throw new Error("This field already has an entry. Reopen extraction to review the current values.");
        filled.add(key);
        studies.set(recordId, { ...prior, [property]: isStatus(field) ? field : text,
          support: { ...prior.support, [property]: support } });
      }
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
  const timing = "They rated confidence immediately after practice.";
  const comparison = "Skills scores were similar between groups.";
  const conclusion = "The authors found no clear advantage of peer practice for skills.";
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
  } else if (abstract === second || abstract === [second, timing, comparison, conclusion].join(" ")) {
    samples.push(
      ["methods", "Skills assessment", "completed a skills assessment"],
      ["population", "Residents", "Residents"],
      ["outcome", "Performance four weeks after peer practice", second],
    );
    if (abstract.includes(timing)) samples.push(
      ["reported", comparison, comparison],
      ["outcome", "Confidence immediately after practice", timing],
      ["finding", comparison, comparison],
      ["conclusion", conclusion, conclusion],
    );
  } else if (abstract === third) {
    samples.push(["population", "Tutors", "Tutors described the feedback they provided"]);
  }
  return { suggestions: samples.map(([field, value, passage]) => ({ field, value, passage })) };
}
