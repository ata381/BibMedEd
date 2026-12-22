import { expect, test } from "@playwright/test";
import { exampleSources, readFiles } from "../src/app/import/files";
import { evidenceCsv, evidenceRows, passageText } from "../src/lib/evidence";
import { applyApproved, candidate, checkSuggestions, exampleResponse, type Suggestion } from "../src/lib/extraction";
import { projectBlob, readProject } from "../src/lib/project-file";
import {
  emptyProject, MAX_FINDING, MAX_FINDING_CHARACTERS, MAX_STUDY_FIELD, MAX_SUPPORT_LENGTH, type ReviewProject,
} from "../src/lib/project-types";
import { decideReview, resolveProject } from "../src/lib/review-project";

const abstract = "🩺 24 residents completed a survey. Confidence improved. Skills did not improve. Effort increased. Anxiety declined.";
const methods = { field: "methods", value: "survey", passage: "completed a survey" };
const population = { field: "population", value: "24 residents", passage: "24 residents" };
const finding = { field: "finding", value: "Confidence improved.", passage: "Confidence improved." };
const secondFinding = { field: "finding", value: "Skills did not improve.", passage: "Skills did not improve." };

// The preferred record has a private note but only the other copy has an abstract.
async function review(): Promise<ReviewProject> {
  const sources = await readFiles([], [
    new File(["TY  - JOUR\nTI  - Study\nDO  - 10.1000/a\nN1  - Private note\nER  -"], "original.ris"),
    new File(["TY  - JOUR\nTI  - Copy\nDO  - 10.1000/a\nAB  - " + abstract + "\nER  -"], "copy.ris"),
  ]);
  return { ...emptyProject(), sources };
}

function rows(project: ReviewProject) {
  return evidenceRows(resolveProject(project).groups, project.findings, project.studies);
}

function approve(item: Suggestion, draft = item.draft): Suggestion {
  return { ...item, draft, decision: "approved" };
}

test("the preferred abstract wins and example suggestions only match the bundled text", async () => {
  const project = { ...emptyProject(), example: true, sources: exampleSources() };
  const first = candidate(rows(project)[0])!;
  expect(first.source.id).toBe("1.1");
  const text = first.source.record.abstract!;
  const result = checkSuggestions(first, "example", exampleResponse(text));
  expect(result.items.map(item => item.field)).toEqual(["methods", "population", "outcome", "finding"]);
  expect(result.items.every(item => item.decision === "pending" && item.support.origin === "example")).toBe(true);
  expect(exampleResponse(text + " Different paper.").suggestions).toEqual([]);
  const preferred = decideReview(project, { type: "prefer", groupId: "1.1", preferredId: "2.2" });
  const alternate = candidate(rows(preferred)[0])!;
  expect(alternate.source.id).toBe("2.2");
  expect(checkSuggestions(alternate, "example", exampleResponse(text)).invalid).toBeGreaterThan(0);
});

test("provider IDs, offsets, approval flags and metadata cannot override local evidence", async () => {
  const paper = candidate(rows(await review())[0])!;
  expect(paper.source.id).toBe("2.1");
  const response = { suggestions: [{
    ...population, value: " 24 residents ", decision: "approved", id: "injected", recordId: "1.1",
    support: { start: 0, end: 1, origin: "example", edited: true }, source: {}, draft: "injected",
  }] };
  expect(checkSuggestions(paper, "server", response)).toEqual({
    existing: 0, invalid: 0,
    items: [{
      source: paper.source, field: "population", draft: population.value, original: population.value,
      support: { start: 3, end: 15, origin: "server" }, decision: "pending",
    }],
  });
});

test("untrusted responses require valid fields, bounded values and verbatim abstract passages", async () => {
  const paper = candidate(rows(await review())[0])!;
  for (const data of [null, 1, "bad", {}, { suggestions: {} }, { suggestions: Array(11).fill(finding) }]) {
    expect(() => checkSuggestions(paper, "server", data)).toThrow(/invalid extraction/i);
  }
  expect(checkSuggestions(paper, "browser", { suggestions: [] })).toEqual({ items: [], existing: 0, invalid: 0 });
  for (const invalid of [
    null, {}, { ...methods, field: "__proto__" }, { ...methods, field: "constructor" }, { ...methods, field: "author" },
    { ...methods, passage: null }, { ...methods, passage: "Private note" }, { ...methods, passage: "Completed a survey" },
    { ...population, value: "240 residents" },
    { ...methods, passage: " " }, { ...methods, passage: abstract[0] }, { ...methods, passage: abstract[1] },
    { ...methods, passage: "x".repeat(MAX_SUPPORT_LENGTH + 1) },
    { ...methods, value: false }, { ...methods, value: " " }, { ...methods, value: "x\0" },
    { ...methods, value: "x".repeat(MAX_STUDY_FIELD + 1) }, { ...finding, value: "x".repeat(MAX_FINDING + 1) },
  ]) {
    const result = checkSuggestions(paper, "browser", { suggestions: [invalid, population] });
    expect(result.invalid).toBe(1);
    expect(result.items.map(i => i.field)).toEqual(["population"]);
  }
});

test("existing values on any copy win and repeated suggestions do not create extra entries", async () => {
  const project = await review();
  project.studies = [{ recordId: "1.1", methods: "Original method" }];
  project.findings = [{ recordId: "1.1", id: "old", text: "CONFIDENCE   improved." }];
  const paper = candidate(rows(project)[0])!;
  const other = secondFinding;
  const result = checkSuggestions(paper, "server", {
    suggestions: [methods, finding, population, population, other, { ...other, value: "Skills" }],
  });
  expect(result.existing).toBe(3);
  expect(result.invalid).toBe(1);
  expect(result.items.map(i => i.original)).toEqual([population.value, other.value]);
  const edited = approve(result.items[1], "  Confidence improved. ");
  expect(() => applyApproved(project, [edited])).toThrow(/already exists/i);
  const split = decideReview(project, { type: "assign", recordId: "2.1", targetGroupId: "2.1" });
  const separate = checkSuggestions(candidate(rows(split)[1])!, "server", { suggestions: [finding] });
  expect(applyApproved(split, [approve(separate.items[0])]).findings).toHaveLength(2);
  const many = [finding.value, other.value, "Effort increased.", "Anxiety declined."].map(value => ({ field: "finding", value, passage: value }));
  expect(checkSuggestions(paper, "server", { suggestions: many }).items).toHaveLength(3);
});

test("protocol markers suppress results in either order and conflicting labels cannot slip through", async () => {
  const project = await review();
  const paper = candidate(rows(project)[0])!;
  const planned = { ...methods, field: "planned" };
  const reported = { ...finding, field: "reported" };
  const conclusion = { ...secondFinding, field: "conclusion" };
  for (const origin of ["browser", "server"] as const) {
    const proposals = (suggestions: unknown[]) => checkSuggestions(paper, origin, { suggestions }).items;
    for (const group of [[conclusion, finding, planned], [planned, finding, conclusion]]) {
      expect(proposals(group).map(i => i.field)).toEqual(["planned"]);
      expect(proposals([...group, reported])).toHaveLength(0);
    }
    const status = approve(proposals([planned])[0]);
    const result = approve(proposals([finding])[0]);
    expect(() => applyApproved(project, [status, result])).toThrow();
    expect(() => applyApproved(project, [result, status])).toThrow();
    const saved = applyApproved(project, [status]);
    expect(saved.studies[0].status).toBe("planned");
    expect(checkSuggestions(candidate(rows(saved)[0])!, origin, { suggestions: [reported, finding, conclusion] }).items).toHaveLength(0);
    expect(() => applyApproved(saved, [result])).toThrow();
  }
});

test("separate source links survive a second extraction, editing, export and reload", async () => {
  const project = await review();
  const measures = ["Confidence", "Skills", "Effort", "Anxiety"].map(value => ({ field: "outcome", value, passage: value }));
  const suggestions = [...measures, { ...finding, field: "reported" },
    { ...secondFinding, field: "conclusion", value: "improve" }, finding];
  const initial = checkSuggestions(candidate(rows(project)[0])!, "browser", { suggestions });
  const [status, first, second, third, conclusion, result] = initial.items;
  expect(initial.items.map(i => i.field)).toEqual(["reported", "outcome", "outcome", "outcome", "conclusion", "finding"]);
  expect(initial.items.every(i => i.decision === "pending")).toBe(true);
  expect(conclusion.draft).toBe(secondFinding.passage);
  const partial = applyApproved(project, [approve(first, "Perceived confidence"), second, third, approve(status)]);
  const remainder = checkSuggestions(candidate(rows(partial)[0])!, "browser", { suggestions });
  expect(remainder.items.map(i => i.original)).toEqual(["Skills", "Effort", secondFinding.passage, finding.passage]);
  expect(() => applyApproved(partial, [approve(second), approve(third, " Skills ")])).toThrow(/distinct/);
  const saved = applyApproved(partial, [approve(second), approve(third), approve(conclusion), approve(result)]);
  const reopened = await readProject(new File([projectBlob(saved)], "saved.bibmeded"));
  expect(reopened).toEqual(saved);
  const csv = evidenceCsv(rows(reopened));
  for (const expected of ["Results reported", "Perceived confidence", "Skills", "Effort", "Outcome 3", secondFinding.passage, finding.passage]) {
    expect(csv).toContain(expected);
  }
  expect(csv).not.toContain("Anxiety");
});

test("a second measure in the same source passage can be reviewed on a later pass", async () => {
  const project = await review();
  const suggestions = ["Confidence", "Skills"].map(value => ({
    field: "outcome", value, passage: "Confidence improved. Skills did not improve.",
  }));
  const propose = (p: ReviewProject) => checkSuggestions(candidate(rows(p)[0])!, "browser", { suggestions }).items;
  const partial = applyApproved(project, [approve(propose(project)[0])]);
  expect(propose(partial).map(i => i.original)).toEqual(["Skills"]);
});

test("changed screening, intervening entries and unresolved duplicate conflicts block stale approvals", async () => {
  const project = await review();
  const { items: [method] } = checkSuggestions(candidate(rows(project)[0])!, "browser", { suggestions: [methods] });
  const approved = [approve(method)];
  const excluded = { ...project, exclusions: [{ groupId: "1.1" }] };
  expect(() => applyApproved(excluded, approved)).toThrow(/changed/i);
  const modified = { ...project, studies: [{ recordId: "1.1", methods: "Original method" }] };
  expect(() => applyApproved(modified, approved)).toThrow(/already has an entry/i);
  project.sources[0].records[0].pmid = "12";
  project.sources[1].records[0].pmid = "13";
  expect(resolveProject(project).conflicts).toHaveLength(1);
  expect(() => applyApproved(project, approved)).toThrow(/duplicate copies/i);
});

test("v5 saves only approvals and keeps the supporting text with its copy after a split", async () => {
  const project = await review();
  project.studies = [{ recordId: "2.1", outcome: "Manual outcome" }];
  const paper = candidate(rows(project)[0])!;
  const { items: [method, people, result, other] } = checkSuggestions(paper, "browser", {
    suggestions: [methods, population, finding, secondFinding],
  });
  const rejected: Suggestion = { ...other, decision: "rejected" };
  expect(() => applyApproved(project, [people, rejected])).toThrow(/approve/i);
  const approved = applyApproved(project, [approve(method), people, approve(result, " Confidence rose "), rejected]);
  expect(project.findings).toEqual([]);
  expect(project.studies).toEqual([{ recordId: "2.1", outcome: "Manual outcome" }]);
  expect(approved.studies).toEqual([{ ...project.studies[0], methods: "survey", support: { methods: method.support } }]);
  expect(approved.findings).toEqual([{
    id: expect.any(String), recordId: "2.1", location: "Abstract", text: "Confidence rose",
    support: { ...result.support, edited: true },
  }]);
  expect(result.support.edited).toBeUndefined();
  const split = decideReview(approved, { type: "assign", recordId: "2.1", targetGroupId: "2.1" });
  const reopened = await readProject(new File([projectBlob(split)], "approved.bibmeded"));
  expect(reopened).toEqual(split);
  expect(reopened.version).toBe(5);
  const [original, copy] = rows(reopened);
  expect(candidate(original)).toBeNull();
  expect(original.findings).toEqual([]);
  expect(original.studies).toEqual([]);
  expect(passageText(copy, "2.1", copy.findings[0].support!)).toBe(finding.passage);
  const csv = evidenceCsv([copy]);
  expect(csv).toContain("Confidence rose");
  expect(csv).toContain(finding.passage);
  expect(csv).not.toContain(secondFinding.value);
  expect(csv).not.toContain(population.value);
});

test("stale, invalid, duplicate or oversized approvals fail atomically", async () => {
  const project = await review();
  const { items: [method, result] } = checkSuggestions(candidate(rows(project)[0])!, "server", { suggestions: [methods, finding] });
  expect(() => applyApproved(structuredClone(project), [approve(method)])).toThrow(/changed/i);
  for (const invalid of [" ", "bad\0", "x".repeat(MAX_FINDING + 1)]) {
    expect(() => applyApproved(project, [approve(method), approve(result, invalid)])).toThrow();
  }
  expect(() => applyApproved(project, [approve(result), approve(result, " CONFIDENCE   improved. ")])).toThrow(/already exists/i);
  const saved = applyApproved(project, [approve(method), approve(result)]);
  expect(() => applyApproved(saved, [approve(method)])).toThrow(/already has an entry/i);
  expect(() => applyApproved(saved, [approve(result)])).toThrow(/already exists/i);
  expect(project.studies).toEqual([]);
  expect(project.findings).toEqual([]);
  project.findings = Array.from({ length: MAX_FINDING_CHARACTERS / MAX_FINDING }, (_, n) =>
    ({ id: String(n), recordId: "1.1", text: "x".repeat(MAX_FINDING) }));
  expect(() => applyApproved(project, [approve(method)])).toThrow(/limit/i);
  expect(project.studies).toEqual([]);
});
