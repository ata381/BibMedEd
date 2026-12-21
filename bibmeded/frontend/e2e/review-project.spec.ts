import { expect, test } from "@playwright/test";
import { projectBlob, readProject } from "../src/lib/project-file";
import { deduplicateReferences, type ReferenceRecord } from "../src/lib/references";
import { emptyProject, type ReviewProject } from "../src/lib/project-types";
import { decideReview, resolveProject } from "../src/lib/review-project";

const doi = "10.1234/first";

function row(title: string, extra: Partial<ReferenceRecord> = {}): ReferenceRecord {
  return {
    format: "ris", title, authors: [], year: null, journal: null, doi: null, pmid: null,
    abstract: null, keywords: [], type: "JOUR", citations: null, ...extra,
  };
}

function append(project: ReviewProject, records: ReferenceRecord[]): ReviewProject {
  const id = project.sources.length + 1;
  return { ...project, sources: [...project.sources, {
    id, batchId: id, name: "same-name.ris", size: 100, format: "ris", records, skipped: 0, warnings: [],
  }] };
}

function split(project: ReviewProject, recordId: string) {
  return decideReview(project, { type: "assign", recordId, targetGroupId: recordId });
}

test("immutable source order, alias evidence, stable anchors and preferred metadata survive another batch", () => {
  const rows = [
    row("First", { doi }), row("Detailed", { doi, pmid: "101", citations: 0 }),
    row("Third", { pmid: "101" }), row("Same title"), row("Same title"),
  ];
  const initial = append(emptyProject(), rows);
  initial.exclusions.push({ groupId: "1.1", reason: "Wrong population" });
  const before = structuredClone(initial);
  const view = resolveProject(initial);
  expect(view.groups.map(g => g.record)).toEqual(deduplicateReferences(rows));
  expect(view.groups.map(g => g.id)).toEqual(["1.1", "1.4", "1.5"]);
  expect(view.groups[0].members.map(m => m.matchedBy)).toEqual([[], ["doi"], ["pmid"]]);
  expect(view.conflicts).toEqual([]);

  const chosen = decideReview(initial, { type: "prefer", groupId: "1.1", preferredId: "1.2" });
  const updated = append(structuredClone(chosen), [row("Later", { pmid: "101" }), row("New")]);
  const result = resolveProject(updated);
  expect(result.groups.filter(g => g.batchId === 2).map(g => g.id)).toEqual(["2.2"]);
  expect(result.groups[0]).toMatchObject({ id: "1.1", preferredId: "1.2", record: rows[1] });
  expect(result.groups[0].members[3]).toMatchObject({ id: "2.1", sourceId: 2, ordinal: 1 });
  expect(updated.exclusions).toEqual(initial.exclusions);
  expect(initial).toEqual(before);
});

test("separating a preferred copy recomputes identifiers and requires reconciliation to discard a decision", () => {
  const initial = append(emptyProject(), [row("First", { doi }), row("Copy", { doi, pmid: "99" })]);
  initial.exclusions.push({ groupId: "1.1", reason: "Out of scope" });
  const chosen = decideReview(initial, { type: "prefer", groupId: "1.1", preferredId: "1.2" });
  const separated = split(chosen, "1.2");
  expect(separated.choices).toEqual([]);
  expect(separated.exclusions[1]).toEqual({ groupId: "1.2", reason: "Out of scope" });
  expect(resolveProject(separated).groups.map(g => g.record)).toEqual(initial.sources[0].records);
  const edited = { ...separated, exclusions: [separated.exclusions[0]] };
  expect(() => decideReview(edited, { type: "undo", recordId: "1.2" })).toThrow(/Confirm/);
  const restored = decideReview(edited, { type: "undo", recordId: "1.2", confirmReconcile: true });
  expect(restored).toEqual(initial);
  expect(resolveProject(restored).groups[0].record.pmid).toBe("99");
});

test("a bridge never joins established papers or transfers their conflicting identifiers", () => {
  const rows = [row("A", { doi }), row("B", { pmid: "123" }), row("Bridge", { doi, pmid: "123" })];
  const initial = append(emptyProject(), rows);
  initial.exclusions.push({ groupId: "1.1" });
  const view = resolveProject(initial);
  expect(view.groups.map(g => g.record)).toEqual(rows.slice(0, 2));
  expect(view.conflicts[0]).toMatchObject({
    reason: "bridge", candidateGroupIds: ["1.1", "1.2"], member: { matchedBy: ["doi", "pmid"] },
  });
  const action = { type: "assign", recordId: "1.3", targetGroupId: "1.2" } as const;
  expect(() => decideReview(initial, action)).toThrow(/Confirm/);
  const resolved = decideReview(initial, { ...action, confirmReconcile: true });
  const chosen = decideReview(resolved, { type: "prefer", groupId: "1.2", preferredId: "1.3" });
  const after = resolveProject(append(chosen, [row("B again", { pmid: "123" })]));
  expect(after.conflicts).toEqual([]);
  expect(after.groups[1].record).toMatchObject({ title: "Bridge", pmid: "123", doi: null });
  const ambiguous = resolveProject(append(chosen, [row("A or B?", { doi })]));
  expect(ambiguous.conflicts[0].candidateGroupIds).toEqual(["1.1", "1.2"]);
  expect(ambiguous.groups[1].record.doi).toBeNull();
  expect(chosen.exclusions).toEqual(initial.exclusions);
  expect(decideReview(chosen, { type: "undo", recordId: "1.3", confirmReconcile: true })).toEqual(initial);
});

test("undoing a match to the original group also resets the preferred copy", () => {
  const initial = append(emptyProject(), [row("A", { doi }), row("B", { pmid: "1" }), row("C", { doi, pmid: "1" })]);
  const matched = decideReview(initial, { type: "assign", recordId: "1.3", targetGroupId: "1.1" });
  const chosen = decideReview(matched, { type: "prefer", groupId: "1.1", preferredId: "1.3" });
  expect(resolveProject(chosen).groups[0].record.title).toBe("C");
  const undone = decideReview(chosen, { type: "undo", recordId: "1.3" });
  expect(undone).toEqual(initial);
  expect(resolveProject(undone).groups[0].preferredId).toBe("1.1");
});

test("a split suspends a pending preference until the copy is confirmed", () => {
  const initial = append(emptyProject(), [row("A", { doi }), row("B", { doi, pmid: "1" }), row("C", { pmid: "1" })]);
  const chosen = decideReview(initial, { type: "prefer", groupId: "1.1", preferredId: "1.3" });
  const separated = split(chosen, "1.2");
  const view = resolveProject(separated);
  expect(view.conflicts[0].member.id).toBe("1.3");
  expect(separated.choices).toEqual(chosen.choices);
  expect(view.groups[0]).toMatchObject({ preferredId: "1.1", record: { title: "A", pmid: null } });
  const kept = decideReview(separated, { type: "assign", recordId: "1.3", targetGroupId: "1.1" });
  expect(resolveProject(kept).groups[0]).toMatchObject({ preferredId: "1.3", record: { title: "C", pmid: "1" } });
  const moved = decideReview(separated, { type: "assign", recordId: "1.3", targetGroupId: "1.2" });
  expect(moved.choices).toEqual([]);
});

test("incompatible aliases remain visible, including later indirect matches", () => {
  const initial = append(emptyProject(), [
    row("A", { doi, pmid: "1" }), row("Conflicting", { doi, pmid: "2" }), row("Indirect", { pmid: "2" }),
  ]);
  const view = resolveProject(initial);
  expect(view.groups.map(g => g.record)).toEqual(deduplicateReferences(initial.sources[0].records));
  expect(view.conflicts.map(c => c.reason)).toEqual(["mismatch", "mismatch"]);
  const separated = split(initial, "1.2");
  expect(resolveProject(separated).conflicts[0].candidateGroupIds).toEqual(["1.1", "1.2"]);
  const fixed = decideReview(separated, { type: "assign", recordId: "1.3", targetGroupId: "1.2" });
  expect(resolveProject(fixed).conflicts).toEqual([]);
  expect(() => decideReview(fixed, { type: "undo", recordId: "1.2" })).toThrow(/dependent/);
});

test("appended copies of separated papers require a deliberate assignment, including after reload", () => {
  const initial = append(emptyProject(), [row("A", { doi }), row("B", { doi }), row("C", { doi })]);
  const separated = split(initial, "1.2");
  expect(resolveProject(separated).conflicts).toEqual([]);
  const later = append(separated, [row("Next", { doi })]);
  expect(resolveProject(later).conflicts[0]).toMatchObject({
    reason: "split", candidateGroupIds: ["1.1", "1.2"], member: { id: "2.1" },
  });
  for (const id of ["1.1", "1.2", "2.1"]) {
    const chosen = decideReview(later, { type: "assign", recordId: "2.1", targetGroupId: id });
    const view = resolveProject(structuredClone(chosen));
    expect(view.conflicts).toEqual([]);
    expect(view.groups.find(g => g.members.some(m => m.id === "2.1"))?.id).toBe(id);
    expect(decideReview(chosen, { type: "undo", recordId: "2.1" })).toEqual(later);
  }
});

test("pending matches cannot supply identifiers to their own candidates", () => {
  const papers = [row("A", { doi }), row("B", { doi, pmid: "1" })];
  const separated = split(append(emptyProject(), papers), "1.2");
  const pending = append(separated, [row("C", { pmid: "1" })]);
  const view = resolveProject(pending);
  expect(view.conflicts[0].candidateGroupIds).toEqual(["1.1", "1.2"]);
  expect(view.groups.map(g => g.record)).toEqual(papers);
  const toB = decideReview(pending, { type: "assign", recordId: "2.1", targetGroupId: "1.2" });
  expect(resolveProject(toB).groups.map(g => g.record)).toEqual(papers);
  const toA = decideReview(pending, { type: "assign", recordId: "2.1", targetGroupId: "1.1" });
  expect(resolveProject(toA).groups[0].record.pmid).toBe("1");
});

for (const { field, shared, kept, moved } of [
  { field: "PMID", shared: { doi }, kept: { pmid: "1" }, moved: { pmid: "2" } },
  { field: "DOI", shared: { pmid: "1" }, kept: { doi }, moved: { doi: "10.1234/second" } },
]) {
  test(`an unresolved copy's ${field} cannot backfill a candidate through a later copy`, () => {
    const papers = [row("A", shared), row("B", { ...shared, ...kept })];
    const separated = split(append(emptyProject(), papers), "1.2");
    const pending = append(separated, [row("C", { ...shared, ...moved }), row("D", moved)]);
    const view = resolveProject(pending);
    expect(view.conflicts[0].member.id).toBe("2.1");
    expect(view.groups.map(g => g.record)).toEqual(papers);
    const keptByA = decideReview(pending, { type: "assign", recordId: "2.1", targetGroupId: "1.1" });
    expect(resolveProject(keptByA).groups[0].record).toEqual({ ...papers[0], ...moved });
    const keptByB = decideReview(pending, { type: "assign", recordId: "2.1", targetGroupId: "1.2" });
    const result = resolveProject(keptByB);
    expect(result.conflicts[0].member.id).toBe("2.2");
    expect(result.groups.map(g => g.record)).toEqual(papers);
  });

  test(`reopening preserves a moved copy's conflicting ${field} as evidence for later matches`, async () => {
    const papers = [row("A", shared), row("B", { ...shared, ...kept })];
    const separated = split(append(emptyProject(), papers), "1.2");
    separated.exclusions.push({ groupId: "1.1", reason: "Wrong population" });
    const assigned = decideReview(append(separated, [row("C", { ...shared, ...moved })]), {
      type: "assign", recordId: "2.1", targetGroupId: "1.2", confirmReconcile: true,
    });
    const restored = await readProject(new File([projectBlob(assigned)], "review.bibmeded"));
    const appended = append(restored, [row("D", moved)]);
    const pending = await readProject(new File([projectBlob(appended)], "review.bibmeded"));
    const view = resolveProject(pending);
    expect(view.conflicts).toMatchObject([{
      reason: "split", member: { id: "3.1" }, candidateGroupIds: ["1.1", "1.2"],
    }]);
    expect(view.groups.map(g => g.record)).toEqual(papers);
    const reviewed = decideReview(pending, {
      type: "assign", recordId: "3.1", targetGroupId: "1.2", confirmReconcile: true,
    });
    const result = resolveProject(reviewed);
    expect(result.conflicts).toEqual([]);
    expect(result.groups.map(g => g.record)).toEqual(papers);
    expect(result.groups[1].members.map(m => m.id)).toEqual(["1.2", "2.1", "3.1"]);
    expect(reviewed.exclusions).toEqual(separated.exclusions);
  });
}

test("reject dangling, duplicate and contradictory decisions or assignments to unrelated papers", () => {
  const initial = append(emptyProject(), [
    row("A", { doi }), row("B", { doi }), row("Unrelated"), row("Later", { doi }),
  ]);
  const exclusion = { groupId: "1.1" };
  const preference = { ...exclusion, preferredId: "1.2" };
  const assignment = { recordId: "1.2", targetGroupId: "1.2" };
  const invalid: Partial<ReviewProject>[] = [
    { exclusions: [exclusion, exclusion] }, { exclusions: [{ groupId: "1.2" }] },
    { choices: [preference, preference] }, { choices: [{ ...exclusion, preferredId: "1.3" }] },
    { choices: [preference], assignments: [assignment] }, { assignments: [assignment, assignment] },
    { assignments: [{ recordId: "1.1", targetGroupId: "1.1" }] },
    { assignments: [{ recordId: "2.1", targetGroupId: "1.1" }] },
    { assignments: [{ recordId: "1.2", targetGroupId: "1.3" }] },
    { assignments: [assignment, { recordId: "1.4", targetGroupId: "1.3" }] },
  ];
  for (const patch of invalid) expect(() => resolveProject({ ...initial, ...patch })).toThrow();
});

test("ten thousand copies do not materialize every candidate pair", () => {
  const batch = Array.from({ length: 5000 }, () => row("Same", { doi }));
  const initial = append(append(emptyProject(), batch), batch);
  expect(resolveProject(initial).groups[0].members).toHaveLength(10_000);
  initial.assignments = batch.slice(1).map((_, i) => ({ recordId: `1.${i + 2}`, targetGroupId: `1.${i + 2}` }));
  const { groups, conflicts } = resolveProject(initial);
  expect(groups).toHaveLength(5000);
  expect(conflicts).toHaveLength(5000);
  expect(conflicts[4999].candidateGroupIds).toHaveLength(5000);
});
