import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { readFiles } from "../src/app/import/files";
import { evidenceCsv, evidenceRows } from "../src/lib/evidence";
import { applyApproved, candidate, checkSuggestions } from "../src/lib/extraction";
import { emptyProject, type ReviewProject } from "../src/lib/project-types";
import { resolveProject } from "../src/lib/review-project";
import { installMockApi } from "./mock-api";

const passage = "Eight students recalled all steps.";
const prefix = "A descriptive study. ";

async function review(): Promise<ReviewProject> {
  const project = emptyProject();
  project.sources = await readFiles([], [
    new File(["TY  - JOUR\nTI  - Recall\nDO  - 10.1000/a\nAB  - Different abstract.\nER  -"], "first.ris"),
    new File([
      "TY  - JOUR\nTI  - Recall again\nDO  - 10.1000/a\nAB  - " + prefix + passage +
      " More unlinked text.\nN1  - Private margin note\nER  -",
    ], "second.ris"),
  ]);
  const span = { start: prefix.length, end: prefix.length + passage.length, origin: "browser" as const };
  project.findings.push({ id: "approved", recordId: "2.1", text: "All steps recalled", support: span });
  project.studies.push({
    recordId: "2.1", methods: "Descriptive", population: "Students", outcome: "Recall",
    support: { methods: { start: 0, end: prefix.length - 1, origin: "server" }, population: span, outcome: span },
  });
  return project;
}

test("evidence CSV includes just the approved passages from the exact source copy", async () => {
  const project = await review();
  const { groups } = resolveProject(project);
  expect(groups[0].preferredId).toBe("1.1");
  const csv = evidenceCsv(evidenceRows(groups, project.findings, project.studies));
  expect(csv).toContain(",Supporting passages\r\n");
  expect(csv).toContain("[2.1] methods · Reviewed AI · Server · Abstract “A descriptive study.”");
  expect(csv).toContain("[2.1] Finding 1 · Reviewed AI · Browser · Abstract “" + passage + "”");
  expect(csv).not.toMatch(/Different abstract|More unlinked text|Private margin note/);
  expect(evidenceCsv(evidenceRows(groups, [], []))).not.toContain("Supporting passages");
});

test("manual corrections keep, flag or unlink each approved passage separately", async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "work.bibmeded", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(await review())),
  });
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const matrix = page.getByRole("table", { name: "Evidence matrix" });
  await matrix.locator("summary").filter({ hasText: "View passage for finding 1" }).click();
  await expect(matrix.locator("blockquote:visible")).toHaveText(passage);
  await matrix.getByRole("button", { name: /Edit study.*2\.1/ }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("textbox", { name: "Population", exact: true }).fill("Eight students");
  await editor.getByRole("textbox", { name: "Outcome", exact: true }).clear();
  await editor.getByRole("button", { name: "Save study" }).click();
  await matrix.getByRole("button", { name: /Edit finding/ }).click();
  await editor.getByLabel("Direct quote").check();
  await editor.getByRole("button", { name: "Save finding" }).click();
  await expect(editor.getByRole("alert")).toContainText("must match");
  await editor.getByLabel("Direct quote").uncheck();
  await editor.getByLabel("Unlink passage for finding").check();
  await editor.getByRole("button", { name: "Save finding" }).click();
  await expect(matrix.locator("summary").filter({ hasText: "View passage" })).toHaveCount(2);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download project" }).click();
  const result = JSON.parse(await readFile(await (await download).path(), "utf8")) as ReviewProject;
  expect(result.studies[0].support?.methods).toEqual({ start: 0, end: prefix.length - 1, origin: "server" });
  expect(result.studies[0].support?.population?.edited).toBe(true);
  expect(result.studies[0].support?.outcome).toBeUndefined();
  expect(result.findings[0].support).toBeUndefined();
});

test("clearing an outcome preserves the links of later outcomes and the authors’ conclusion", async ({ page }) => {
  const outcomes = ["Recall at baseline", "Recall at one week", "Recall at six weeks"];
  const conclusion = "Recall remained stable.";
  const abstract = outcomes.join(". ") + ". " + passage + " " + conclusion;
  const initial = emptyProject();
  initial.sources = await readFiles([], [
    new File(["TY  - JOUR\nTI  - Recall\nDO  - 10.1000/a\nER  -"], "first.ris"),
    new File(["TY  - JOUR\nTI  - Recall again\nDO  - 10.1000/a\nAB  - " + abstract + "\nER  -"], "second.ris"),
  ]);
  const paper = candidate(evidenceRows(resolveProject(initial).groups, [], [])[0])!;
  const { items } = checkSuggestions(paper, "server", { suggestions: [
    { field: "reported", value: passage, passage },
    ...outcomes.map(value => ({ field: "outcome", value, passage: value })),
    { field: "finding", value: passage, passage },
    { field: "conclusion", value: conclusion, passage: conclusion },
  ] });
  expect(items).toHaveLength(6);
  const project = applyApproved(initial, items.map(item => ({ ...item, decision: "approved" })));
  const study = project.studies[0];
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "work.bibmeded", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const matrix = page.getByRole("table", { name: "Evidence matrix" });
  await expect(matrix).toContainText("Results reported");
  await expect(matrix).toContainText("Authors’ conclusion");
  await matrix.getByRole("button", { name: /Edit study.*2\.1/ }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("textbox", { name: "Outcome", exact: true }).clear();
  await editor.getByRole("textbox", { name: "Outcome 2", exact: true }).fill("Recall at seven days");
  await editor.getByRole("checkbox", { name: "Unlink passage for outcome 3" }).check();
  await editor.getByRole("button", { name: "Save study" }).click();
  await expect(matrix).toContainText("Recall at seven days");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download project" }).click();
  const result = JSON.parse(await readFile(await (await download).path(), "utf8")) as ReviewProject;
  expect(result.studies[0]).toMatchObject({
    status: "reported", conclusion, outcome: "Recall at seven days",
    support: { outcome: { ...study.extraOutcomes![0].support, edited: true },
      status: study.support!.status, conclusion: study.support!.conclusion },
  });
  expect(result.studies[0].extraOutcomes).toEqual([{ text: "Recall at six weeks" }]);
});
