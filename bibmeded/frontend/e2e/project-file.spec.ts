import { expect, test } from "@playwright/test";
import { readFiles } from "../src/app/import/files";
import { evidenceCsv, evidenceRows, searchText, studyOutcomes } from "../src/lib/evidence";
import { MAX_PROJECT_BYTES, projectBlob, readProject, recordAbstract } from "../src/lib/project-file";
import {
  emptyProject, findingsFit, MAX_FINDING, MAX_FINDINGS, MAX_INPUT_BYTES, MAX_LOCATION,
  MAX_STUDY_FIELD, MAX_SUPPORT_LENGTH, MAX_THEME, PROJECT_VERSION, type EvidenceSpan, type ReviewProject,
} from "../src/lib/project-types";
import { decideReview, resolveProject } from "../src/lib/review-project";
import { referencesCsv } from "../src/lib/local-analysis";
import { referencesBibtex, referencesRis } from "../src/lib/reference-export";
import v1 from "./fixtures/project-v1.json";

async function collection(): Promise<ReviewProject> {
  const sources = await readFiles([], [
    new File(["TY  - JOUR\nTI  - Şehir\nDO  - 10.1000/a\nTC  - 0\nER  -\nTY  - JOUR\nER  -"], "papers.ris"),
    new File(["TY  - JOUR\nTI  - Rich copy\nDO  - 10.1000/a\nPM  - 003\nER  -"], "papers.ris"),
    new File(["@misc{p, title={No ID}}\n@misc{q, title={No ID}}"], "extra.bib"),
    new File([""], "empty.bib"),
  ]);
  return { ...emptyProject(), sources, exclusions: [{ groupId: "3.2", reason: "Wrong population" }] };
}

function file(data: unknown) {
  return new File([JSON.stringify(data)], "review.bibmeded");
}

test("a Sprint 1 review keeps its decisions when new database exports are appended and reopened", async () => {
  const project = await readProject(file(v1));
  expect(project).toEqual({ ...v1, version: PROJECT_VERSION, findings: [], studies: [] });
  project.sources = await readFiles(project.sources, [
    new File(["PMID- 123\nTI  - Clinical feedback\nCN  - Training Group\nAID - 10.1000/a [doi]\n"], "study.nbib"),
    new File(["Title,Cited by,DOI\nSimulation,0,10.1000/c\n"], "study.csv"),
    new File(["PT J\nAF Lee, Min\nCA Training Group\nTI Feedback\nPM 123\nER\nEF\n"], "study.txt"),
  ]);
  const reopened = await readProject(new File([projectBlob(project)], "combined.bibmeded"));
  expect(reopened).toEqual(project);
  expect(reopened.sources.map(s => s.format)).toEqual(["ris", "bibtex", "pubmed", "scopus", "wos"]);
  const { groups, conflicts } = resolveProject(reopened);
  expect(conflicts).toEqual([]);
  expect(groups.map(g => g.id)).toEqual(["1.1", "1.2", "2.2", "4.1"]);
  expect(groups[0].preferredId).toBe("2.1");
  expect(groups[0].members.map(m => m.id)).toEqual(["1.1", "2.1", "3.1", "5.1"]);
  expect(groups[0].members.map(m => m.record.literalAuthors)).toEqual([undefined, [0], [0], [1]]);
  expect(groups[0].record.pmid).toBe("123");
  expect(groups[3]).toMatchObject({ batchId: 2, record: { title: "Simulation", citations: 0 } });
  await expect(readProject(file({ ...project, version: 1 }))).rejects.toThrow("Invalid project");
});

test("a v2 project retains order, original metadata, empty sources and stable exclusions", async () => {
  const project = await collection();
  const legacy = { ...project, version: 2, findings: undefined, studies: undefined };
  const restored = await readProject(file(legacy));
  expect(restored).toEqual(project);
  expect(restored.sources[0].records[0].citations).toBe(0);
  expect(restored.sources[1].records[0].citations).toBeNull();
  restored.sources = await readFiles(restored.sources, [
    new File(["@misc{a,title={Existing},pmid=3}\n@misc{b,title={New}}"], "extra.bib"),
  ]);
  const { groups } = resolveProject(restored);
  expect(groups.map(g => g.id)).toEqual(["1.1", "3.1", "3.2", "5.2"]);
  expect(groups.filter(g => g.batchId === 2).map(g => g.record.title)).toEqual(["New"]);
  expect(restored.exclusions).toEqual(project.exclusions);
  expect(restored.sources[0].records[0].pmid).toBeNull();
});

test("malformed DOI surrogates cannot be opened or saved, including legacy imports", async () => {
  const project = await collection();
  const row = project.sources[0].records[0];
  row.doi = "10.1000/🩺";
  expect(await readProject(new File([projectBlob(project)], "unicode.bibmeded"))).toEqual(project);
  for (const suffix of ["\uD800", "a\uDFFFb"]) {
    row.doi = "10.1000/" + suffix;
    await expect(readProject(file({ ...project, version: 2, findings: undefined, studies: undefined }))).rejects.toThrow("Invalid project");
    await expect(readProject(file(project))).rejects.toThrow("Invalid project");
    expect(() => projectBlob(project)).toThrow("Invalid project");
  }
});

test("rejects malformed, oversized and incompatible projects without quoting private input", async () => {
  const project = await collection();
  const privateValue = "private-note-0001";
  for (const data of [null, {}, 3, { ...project, version: PROJECT_VERSION + 1 }, { ...project, version: "2" }, { ...project, matchPolicy: "future" },
    { ...project, unknown: privateValue }, { ...project, exclusions: [{ groupId: "1.1", reason: 7 }] },
    { ...project, exclusions: [...project.exclusions, ...project.exclusions] },
    { ...project, exclusions: [{ groupId: "7.9" }] },
    { ...project, choices: [{ groupId: "1.1", preferredId: "3.1" }] },
    { ...project, assignments: [{ recordId: "3.1", targetGroupId: "1.1" }] },
  ]) await expect(readProject(file(data))).rejects.toThrow(/project/i);
  for (const patch of [{ size: 1 }, { id: 2 }, { batchId: 2 }, { skipped: -1 }, { skipped: 10000 },
    { name: null }, { format: "bibtex" }, { warnings: [null] }]) {
    const bad = structuredClone(project);
    Object.assign(bad.sources[0], patch);
    await expect(readProject(file(bad))).rejects.toThrow("Invalid project");
  }
  for (const patch of [{ title: "" }, { doi: "bad" }, { citations: -1 }, { year: 2030.1 },
    { keywords: Array(501).fill("a") }, { authors: [privateValue.repeat(50)] }, { abstract: 4 }]) {
    const bad = structuredClone(project);
    Object.assign(bad.sources[0].records[0], patch);
    await expect(readProject(file(bad))).rejects.toThrow("Invalid project");
  }
  await expect(readProject(new File([privateValue], "bad"))).rejects.toThrow("Invalid project");
  await expect(readProject(new File([new Uint8Array([0xff])], "bad"))).rejects.toThrow("Invalid project");
  await expect(readProject({ size: MAX_PROJECT_BYTES + 1 } as File)).rejects.toThrow(/110 MiB/);
});

test("v3 keeps imported notes and manual research but cannot contain approved suggestions", async () => {
  const project = await collection();
  const row = project.sources[0].records[0];
  row.abstract = "Survey of residents";
  row.notes = ["Private"];
  const finding = { id: "a1", recordId: "1.1", text: "Recruitment" };
  const study = { recordId: "1.1", methods: "Survey" };
  const legacy = { ...project, version: 3, findings: [finding], studies: [study] };
  expect(await readProject(file(legacy))).toEqual({ ...legacy, version: PROJECT_VERSION });
  const span = { start: 0, end: 6, origin: "browser" };
  for (const bad of [
    { findings: [{ ...finding, support: span }] }, { studies: [{ ...study, support: { methods: span } }] },
    { findings: null }, { studies: undefined },
  ]) await expect(readProject(file({ ...legacy, ...bad }))).rejects.toThrow("Invalid project");
});

test("v4 upgrades without losing approvals or permitting fields introduced in v5", async () => {
  const project = await collection();
  project.sources[0].records[0].abstract = "Sleep. Less fatigue.";
  project.studies = [{
    recordId: "1.1", outcome: "Sleep",
    support: { outcome: { start: 0, end: 5, origin: "server" } },
  }];
  project.findings = [{
    id: "f", recordId: "1.1", text: "Less fatigue.",
    support: { start: 7, end: 20, origin: "browser" },
  }];
  const legacy = { ...project, version: 4 };
  const restored = await readProject(file(legacy));
  expect(restored).toEqual(project);
  expect(restored.version).toBe(5);
  for (const patch of [{ status: "reported" }, { conclusion: "Less fatigue." }, { extraOutcomes: [{ text: "Mood" }] }]) {
    const studies = [{ ...project.studies[0], ...patch }];
    await expect(readProject(file({ ...legacy, studies }))).rejects.toThrow("Invalid project");
  }
});

test("independent outcomes, status and conclusion retain their copy, search terms and CSV passages", async () => {
  const project = await collection();
  const abstract = "Skills at week 2. Recall at week 6. Similar scores.";
  project.sources[0].records[0].abstract = abstract;
  project.sources[0].size += abstract.length;
  const result: EvidenceSpan = { start: 36, end: abstract.length, origin: "server" };
  project.studies = [{
    recordId: "1.1", status: "reported", outcome: "Skills at week 2.",
    extraOutcomes: [
      { text: "Delayed recall", support: { start: 18, end: 35, origin: "browser", edited: true } },
      { text: "Self-confidence" },
    ],
    conclusion: "Comparable scores",
    support: {
      status: result, outcome: { start: 0, end: 17, origin: "server" }, conclusion: { ...result, edited: true },
    },
  }];
  const preferred = decideReview(project, { type: "prefer", groupId: "1.1", preferredId: "2.1" });
  const restored = await readProject(new File([projectBlob(preferred)], "outcomes.bibmeded"));
  expect(restored).toEqual(preferred);
  const [study] = restored.studies;
  expect(studyOutcomes(study).map(o => o.text)).toEqual(["Skills at week 2.", "Delayed recall", "Self-confidence"]);
  const rows = evidenceRows(resolveProject(restored).groups, restored.findings, restored.studies);
  for (const term of ["delayed recall", "self-confidence", "comparable scores", "results reported"]) {
    expect(searchText(rows[0])).toContain(term);
  }
  const csv = evidenceCsv(rows);
  expect(csv).toContain("Source copies,Study status,Authors' conclusion,Supporting passages\r\n");
  expect(csv).toContain("[1.1] Outcome 1 · Skills at week 2. | [1.1] Outcome 2 · Delayed recall | [1.1] Outcome 3 · Self-confidence");
  expect(csv).toContain("[1.1] Results reported");
  expect(csv).toContain("[1.1] Comparable scores");
  expect(csv).toContain("[1.1] status · Reviewed AI · Server · Abstract “Similar scores.”");
  expect(csv).toContain("[1.1] conclusion · Reviewed AI · Server · Edited · Abstract “Similar scores.”");
  expect(csv).toContain("[1.1] Outcome 1 · Reviewed AI · Server · Abstract “Skills at week 2.”");
  delete study.support;
  expect(evidenceCsv(rows)).toContain("[1.1] Outcome 2 · Reviewed AI · Browser · Edited · Abstract “Recall at week 6.”");
});

test("v5 rejects invalid or duplicate outcomes, unsupported fields and results for a planned copy", async () => {
  const project = await collection();
  project.sources[0].records[0].abstract = "We will measure stress.";
  const support = { start: 0, end: 7, origin: "browser" };
  const study = { recordId: "1.1", outcome: "Stress" };
  const extra = { text: "Communication" };
  for (const patch of [
    { status: "unknown" }, { status: null }, { status: "planned", conclusion: "Better results" },
    { conclusion: " " }, { conclusion: "x".repeat(MAX_STUDY_FIELD + 1) },
    { support: { status: support } }, { support: { conclusion: support } },
    { outcome: undefined, extraOutcomes: [extra] },
    ...[[], null, {}, [null], [extra, extra], [{ text: " sTress " }], [{ text: "" }], [{ text: "x".repeat(MAX_STUDY_FIELD + 1) }],
      [extra, { text: "BP" }, { text: "Recall" }], [{ ...extra, unapproved: true }], [{ ...extra, support: null }],
      [{ ...extra, support: { ...support, end: 100 } }]].map(extraOutcomes => ({ extraOutcomes })),
  ]) await expect(readProject(file({ ...project, studies: [{ ...study, ...patch }] }))).rejects.toThrow("Invalid project");
  const studies = [{ ...study, status: "planned", support: { status: support } }];
  const note = { id: "n", recordId: "1.1", text: "Review this protocol later" };
  await expect(readProject(file({ ...project, studies, findings: [note] }))).resolves.toMatchObject({ studies, findings: [note] });
  await expect(readProject(file({ ...project, studies, findings: [{ ...note, support }] }))).rejects.toThrow("Invalid project");
});

test("approved values keep their exact abstract spans after changing the preferred copy and reopening", async () => {
  const project = await collection();
  const abstract = "🩺 24 residents took a skills test.";
  project.sources[0].records[0].abstract = abstract;
  const span: EvidenceSpan = { start: 3, end: 15, origin: "browser" };
  project.studies = [{
    recordId: "1.1", population: "24 residents", methods: "Skills assessment", outcome: "Manual entry",
    support: { population: span, methods: { start: 23, end: 34, origin: "server", edited: true } },
  }];
  project.findings = [{
    id: "a1", recordId: "1.1", text: "Residents took a test",
    support: { start: 0, end: abstract.length, origin: "browser", edited: true },
  }];
  const preferred = decideReview(project, { type: "prefer", groupId: "1.1", preferredId: "2.1" });
  const reopened = await readProject(new File([projectBlob(preferred)], "approved.bibmeded"));
  expect(reopened).toEqual(preferred);
  const [{ recordId, support }] = reopened.studies;
  const source = recordAbstract(reopened, recordId);
  expect(source.slice(support!.population!.start, support!.population!.end)).toBe("24 residents");
  expect(source.slice(support!.methods!.start, support!.methods!.end)).toBe("skills test");
  expect(resolveProject(reopened).groups[0].record.abstract).toBeNull();
  const split = decideReview(reopened, { type: "assign", recordId: "2.1", targetGroupId: "2.1" });
  expect(await readProject(new File([projectBlob(split)], "split.bibmeded"))).toEqual(split);
});

test("linked direct quotes must occur verbatim inside their exact passage, even after edits", async () => {
  const project = await collection();
  const passage = "Self-reported confidence rose.";
  const other = "Clinical performance improved.";
  const source = project.sources[0];
  source.records[0].abstract = passage + " " + other;
  source.size += source.records[0].abstract.length;
  const support: EvidenceSpan = { start: 0, end: passage.length, origin: "server", edited: true };
  project.findings = [
    { id: "linked", recordId: "1.1", text: "confidence rose", quote: true, support },
    { id: "manual", recordId: "1.1", text: "From the full paper", quote: true, location: "p. 7" },
  ];
  expect(await readProject(new File([projectBlob(project)], "quotes.bibmeded"))).toEqual(project);
  for (const text of [other, "Confidence rose", "confidence increased"]) {
    project.findings[0].text = text;
    await expect(readProject(file(project))).rejects.toThrow("Invalid project");
    expect(() => projectBlob(project)).toThrow("Invalid project");
  }
});

test("only well-formed spans over the cited copy can support a present field", async () => {
  const project = await collection();
  const abstract = "🩺 " + "x".repeat(MAX_SUPPORT_LENGTH + 1);
  project.sources[0].records[0].abstract = abstract;
  project.sources[0].size += abstract.length;
  const span: EvidenceSpan = { start: 3, end: 3 + MAX_SUPPORT_LENGTH, origin: "server" };
  const finding = { id: "a1", recordId: "1.1", text: "Finding", support: span };
  const study = { recordId: "1.1", methods: "Survey" };
  const demo = { ...finding, support: { ...span, origin: "example" } };
  await expect(readProject(file({ ...project, example: true, findings: [demo] }))).resolves.toMatchObject({ findings: [demo] });
  await expect(readProject(file({ ...project, findings: [finding] }))).resolves.toMatchObject({ findings: [finding] });
  for (const support of [
    null, [], {}, { ...span, start: -1 }, { ...span, start: 3.5 }, { ...span, end: 3 }, { ...span, end: 2 },
    { ...span, end: abstract.length + 1 }, { ...span, end: abstract.length }, { ...span, start: 2, end: 3 },
    { ...span, start: 1, end: 3 }, { ...span, origin: "example" }, { ...span, origin: "other" },
    { ...span, edited: false }, { ...span, edited: "true" }, { ...span, pending: true },
  ]) {
    await expect(readProject(file({ ...project, findings: [{ ...finding, support }] }))).rejects.toThrow("Invalid project");
    await expect(readProject(file({ ...project, studies: [{ ...study, support: { methods: support } }] }))).rejects.toThrow("Invalid project");
  }
  for (const support of [null, [], {}, { population: span }, { findings: span }, { methods: span, extra: span }]) {
    await expect(readProject(file({ ...project, studies: [{ ...study, support }] }))).rejects.toThrow("Invalid project");
  }
  expect(() => projectBlob({ ...project, findings: [{ ...finding, recordId: "2.1" }] })).toThrow("Invalid project");
});

test("imported notes, findings and study details follow their exact source through duplicate review", async () => {
  const sources = await readFiles([], [
    new File(["TY  - JOUR\nTI  - Study\nDO  - 10.1000/a\nN1  - Private summary\nER  -"], "study.ris"),
    new File(["@misc{p,title={Copy},doi={10.1000/a},note={Private observation}}"], "study.bib"),
  ]);
  const original: ReviewProject = {
    ...emptyProject(), sources,
    findings: [
      { id: "a1", recordId: "2.1", text: "Early effect", location: "p. 14", theme: "Learning", quote: true },
      { id: "a2", recordId: "2.1", text: "Compare with delayed feedback" },
    ],
    studies: [{ recordId: "2.1", methods: "Survey", population: "Students", outcome: "Confidence" }],
  };
  const preferred = decideReview(original, { type: "prefer", groupId: "1.1", preferredId: "2.1" });
  const split = decideReview(preferred, { type: "assign", recordId: "2.1", targetGroupId: "2.1" });
  const restored = await readProject(new File([projectBlob(split)], "review.bibmeded"));
  expect(restored).toEqual(split);
  expect(restored.findings).toEqual(original.findings);
  expect(restored.studies).toEqual(original.studies);
  const papers = resolveProject(restored).groups.map(g => g.record);
  expect(papers.map(r => r.notes)).toEqual([["Private summary"], ["Private observation"]]);
  for (const download of [referencesCsv, referencesRis, referencesBibtex]) {
    expect(download(papers)).not.toContain("Private");
  }
  const joined = decideReview(restored, { type: "undo", recordId: "2.1" });
  expect(resolveProject(joined).groups).toHaveLength(1);
  expect(joined.studies).toEqual(original.studies);
  expect(joined.findings).toEqual(original.findings);
});

test("invalid private data, dangling sources and duplicate IDs cannot enter a project", async () => {
  const project = await collection();
  const finding = { id: "f1", recordId: "1.1", text: "First result" };
  const study = { recordId: "1.1", outcome: "Delayed recall" };
  for (const patch of [
    { id: "" }, { id: "a".repeat(65) }, { id: "?" }, { recordId: "1.2" }, { recordId: "9.1" },
    { text: "\0" }, { text: " " }, { text: "x".repeat(MAX_FINDING + 1) }, { theme: "x".repeat(MAX_THEME + 1) },
    { location: "x".repeat(MAX_LOCATION + 1) }, { quote: false }, { quote: "true" }, { alien: 0 },
  ]) await expect(readProject(file({ ...project, findings: [{ ...finding, ...patch }] }))).rejects.toThrow("Invalid project");
  for (const studies of [
    null, [null], [study, study], [{ recordId: "1.1" }], [{ ...study, recordId: "4.1" }], [{ ...study, methods: 3 }],
    [{ ...study, unknown: "bad" }], [{ ...study, population: " " }], [{ ...study, outcome: "x".repeat(MAX_STUDY_FIELD + 1) }],
  ]) await expect(readProject(file({ ...project, studies }))).rejects.toThrow("Invalid project");
  for (const findings of [null, undefined, [finding, finding], [null]]) {
    await expect(readProject(file({ ...project, findings }))).rejects.toThrow("Invalid project");
  }
  for (const notes of ["bad", [null], ["\0"], [" "], ["a".repeat(100_001)], Array(501).fill("a")]) {
    const bad = structuredClone(project);
    Object.assign(bad.sources[0].records[0], { notes });
    await expect(readProject(file(bad))).rejects.toThrow("Invalid project");
  }
  for (const version of [1, 2]) {
    await expect(readProject(file({ ...project, version, findings: [finding] }))).rejects.toThrow("Invalid project");
    const bad = structuredClone(project);
    bad.sources[0].records[0].notes = ["test"];
    await expect(readProject(file({ ...bad, version, findings: undefined, studies: undefined }))).rejects.toThrow("Invalid project");
  }
});

test("findings and study details share one bounded allowance including source locations and themes", async () => {
  const project = await collection();
  const item = { id: "a", recordId: "1.1", text: "x" };
  expect(findingsFit(Array(MAX_FINDINGS + 1).fill(item))).toBe(false);
  project.findings = Array.from({ length: 500 }, (_, i) =>
    ({ ...item, id: String(i), text: "x".repeat(MAX_FINDING) }));
  expect(findingsFit(project.findings)).toBe(true);
  project.findings[0].text = project.findings[0].text.slice(3);
  project.findings[0].location = "1";
  project.findings[0].theme = "A";
  project.studies.push({ recordId: "1.1", methods: "x" });
  expect(findingsFit(project.findings, project.studies)).toBe(true);
  expect(projectBlob(project).size).toBeLessThan(MAX_PROJECT_BYTES);
  project.findings[0].text = project.findings[0].text.slice(11);
  project.studies[0] = { recordId: "1.1", outcome: "a", extraOutcomes: [{ text: "b" }, { text: "c" }], conclusion: "d", status: "reported" };
  expect(findingsFit(project.findings, project.studies)).toBe(true);
  project.studies[0].population = "x";
  expect(findingsFit(project.findings, project.studies)).toBe(false);
  expect(() => projectBlob(project)).toThrow("Invalid project");
  await expect(readProject(file(project))).rejects.toThrow("Invalid project");
});

test("unknown source formats and invalid group-author positions cannot enter a review", async () => {
  const project = await collection();
  for (const format of ["csv", "constructor", "__proto__", ["wos"]]) {
    const bad = structuredClone(project);
    Object.assign(bad.sources[3], { format });
    await expect(readProject(file(bad))).rejects.toThrow("Invalid project");
  }
  for (const format of ["pubmed", "wos", "scopus"] as const) {
    const source = project.sources[0];
    source.format = source.records[0].format = format;
    source.records[0].authors = ["Lee, Min", "Training Group"];
    for (const indices of [[-1], [1.5], [2], [1, 1], [1, 0], ...(format === "scopus" ? [[1]] : [])]) {
      source.records[0].literalAuthors = indices;
      await expect(readProject(file(project))).rejects.toThrow("Invalid project");
    }
  }
});

test("projects preserve indexed descriptors and reject invalid keyword positions", async () => {
  const sources = await readFiles([], [new File(["PMID- 12\nTI  - Study\nOT  - Practice\nMH  - Students, Medical"], "papers.nbib")]);
  const project = { ...emptyProject(), sources };
  const saved = await readProject(new File([projectBlob(project)], "study.bibmeded"));
  const row = saved.sources[0].records[0];
  expect(row.keywords).toEqual(["Practice", "Students, Medical"]);
  expect(row.indexedKeywords).toEqual([1]);
  for (const invalid of [[-1], [1, 0], [1, 1], [2], [0.2]]) {
    row.indexedKeywords = invalid;
    await expect(readProject(file(saved))).rejects.toThrow("Invalid project");
  }
});

test("50 files, 10,000 entries and 10 MiB can be saved and reopened together", async () => {
  test.setTimeout(60_000);
  const ris = "TY  - JOUR\nTI  - Paper\nER  -\n";
  const files = Array.from({ length: 49 }, () => new File([ris.repeat(200)], "same.ris"));
  const head = "TY  - JOUR\nER  -\n";
  const target = MAX_INPUT_BYTES - 9800 * ris.length;
  const entry = "TY  - JOUR\nTI  - Paper\nAB  - ";
  const end = "\nER  -\n";
  const length = Math.floor((target - head.length) / 199) - entry.length - end.length;
  const tail = head + (entry + "\u0001".repeat(length) + end).repeat(199);
  files.push(new File([tail.padEnd(target)], "large.ris"));
  const project = { ...emptyProject(), sources: await readFiles([], files) };
  const blob = projectBlob(project);
  expect(blob.size).toBeGreaterThan(MAX_INPUT_BYTES);
  const restored = await readProject(new File([blob], "review.bibmeded"));
  expect(restored.sources.length).toBe(50);
  expect(resolveProject(restored).groups).toHaveLength(9999);
  expect(restored.sources.at(-1)?.skipped).toBe(1);
  await expect(readFiles(restored.sources, [new File([""], "more.ris")])).rejects.toThrow(/50 files/);
  const full = await readFiles([], [new File([" ".repeat(MAX_INPUT_BYTES - ris.length), ris], "full.ris")]);
  await expect(readFiles(full, [new File([ris], "more.ris")])).rejects.toThrow(/10 MiB/);
  const many = await readFiles([], [new File([ris.repeat(10000)], "ten.ris")]);
  await expect(readFiles(many, [new File([head], "bad.ris")])).rejects.toThrow(/10,000/);
});
