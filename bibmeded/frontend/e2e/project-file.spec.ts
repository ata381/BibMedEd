import { expect, test } from "@playwright/test";
import { readFiles } from "../src/app/import/files";
import { MAX_PROJECT_BYTES, projectBlob, readProject } from "../src/lib/project-file";
import { emptyProject, MAX_INPUT_BYTES, type ReviewProject } from "../src/lib/project-types";
import { resolveProject } from "../src/lib/review-project";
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
  expect(project).toEqual({ ...v1, version: 2 });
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
  const restored = await readProject(new File([projectBlob(project)], "review.bibmeded"));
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

test("rejects malformed, oversized and incompatible projects without quoting private input", async () => {
  const project = await collection();
  const privateValue = "private-note-0001";
  for (const data of [null, {}, 3, { ...project, version: 3 }, { ...project, version: "2" }, { ...project, matchPolicy: "future" },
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
  await expect(readProject({ size: MAX_PROJECT_BYTES + 1 } as File)).rejects.toThrow(/88 MiB/);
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
