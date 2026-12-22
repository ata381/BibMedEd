import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";
import { checkReviewHistory } from "./review-history";

function referenceFile(name: string, text: string) {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}

const sources = [
  referenceFile("reading.ris", [
    "TY  - JOUR", "TI  - Early coaching", "AU  - Sample, Ava", "DO  - 10.1000/coaching",
    "N1  - Private margin note", "ER  -",
    "TY  - JOUR", "TI  - Later debriefing", "AU  - Sample, Lee", "ER  -",
  ].join("\n")),
  referenceFile("library.bib", [
    "@article{copy,title={Clinical coaching},doi={10.1000/coaching},abstract={Novices recalled the steps.}}",
    "@article{other,title={Tutor training},note={Ask supervisor about eligibility}}",
  ].join("\n")),
];

async function addFinding(page: Page, title: string, text: string, location?: string) {
  await page.getByRole("button", { name: "Add finding for " + title, exact: true }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Note or finding").fill(text);
  if (location) {
    await editor.getByLabel("Page or section").fill(location);
    await editor.getByLabel("Theme").fill("Retention");
    await editor.getByRole("checkbox", { name: /Direct quote/i }).check();
  }
  await editor.getByRole("button", { name: "Save finding" }).click();
  await expect(editor).toBeHidden();
}

async function download(page: Page, name: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name, exact: true }).click(),
  ]);
  return readFile(await file.path());
}

async function reopen(page: Page) {
  const buffer = await download(page, "Download project");
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "work.bibmeded", mimeType: "application/json", buffer,
  });
  await expect(page.getByRole("searchbox", { name: "Search references" })).toBeVisible();
}

test("Back and Forward preserve private evidence and the unload warning", async ({ page, isMobile }) => {
  await checkReviewHistory(page, isMobile);
});

test("a project opened immediately after the example is validated before replacement", async ({ page }) => {
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "invalid.bibmeded", mimeType: "application/json", buffer: Buffer.from("{}"),
  });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Invalid project data");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Clinical teaching methods" })).toBeVisible();
});

test.beforeEach(async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
});

test("imported notes and an alternate abstract remain searchable after reopening", async ({ page }) => {
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(sources);
  await reopen(page);
  const search = page.getByRole("searchbox", { name: "Search references" });
  for (const [phrase, paper] of [
    ["private margin note", "Early coaching"],
    ["ask supervisor", "Tutor training"],
    ["novices recalled", "Early coaching"],
  ]) {
    await search.fill(phrase);
    await expect(page.getByRole("button", { name: /^Add finding for / })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Add finding for " + paper })).toBeVisible();
  }
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByRole("button", { name: "Review references" }).click();
  await expect(search).toHaveValue("novices recalled");
  await expect(page.getByRole("button", { name: "Add finding for Early coaching" })).toBeVisible();
});

test("one paper can have several findings and edits keep the original quote and locator", async ({ page }) => {
  const title = "Feedback in clinical skills training";
  await page.getByRole("button", { name: "Try an example" }).click();
  await addFinding(page, title, "Medical students rated their confidence", "Abstract, sentence 1");
  await addFinding(page, title, "The follow-up period was short.");
  await reopen(page);
  const search = page.getByRole("searchbox", { name: "Search references" });
  await search.fill("follow-up period");
  await expect(page.getByRole("button", { name: "Add finding for " + title })).toBeVisible();
  await search.clear();
  const edit = page.getByRole("button", { name: /^Edit finding/i });
  await expect(edit).toHaveCount(2);
  const editor = page.getByRole("dialog");
  for (const button of await edit.all()) {
    await button.click();
    const note = editor.getByLabel("Note or finding");
    if ((await note.inputValue()).startsWith("Medical students")) {
      await expect(editor.getByRole("checkbox", { name: /Direct quote/i })).toBeChecked();
      await expect(editor.getByLabel("Page or section")).toHaveValue("Abstract, sentence 1");
      await expect(editor.getByLabel("Theme")).toHaveValue("Retention");
    } else {
      await expect(note).toHaveValue("The follow-up period was short.");
      await expect(editor.getByRole("checkbox", { name: /Direct quote/i })).not.toBeChecked();
      await note.fill("Confidence was measured immediately.");
    }
    await editor.getByRole("button", { name: "Save finding" }).click();
    await expect(editor).toBeHidden();
  }
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Medical students rated their confidence");
  await expect(row).toContainText("Confidence was measured immediately.");
  await expect(row).not.toContainText("The follow-up period was short.");
});

test("the matrix keeps study details with the source and exports included evidence only", async ({ page }) => {
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(sources);
  await addFinding(page, "Early coaching", "Novices recalled the steps.", "Table 2");
  await addFinding(page, "Later debriefing", "Excluded observation");
  await page.getByRole("button", { name: "Exclude Later debriefing" }).click();
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  await page.getByRole("button", { name: "Edit study for Early coaching" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Methods").fill("Randomized comparison");
  await editor.getByLabel("Population").fill("First-year residents");
  await editor.getByLabel("Outcome").fill("Recall at one week");
  await editor.getByRole("button", { name: "Save study" }).click();
  await page.getByRole("button", { name: "Papers", exact: true }).click();
  await reopen(page);
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const study = page.getByRole("row").filter({ hasText: "Early coaching" });
  await expect(page.getByRole("row").filter({ hasText: "Later debriefing" })).toHaveCount(0);
  const csv = (await download(page, "Export evidence CSV")).toString("utf8");
  for (const detail of [
    "Early coaching", "Novices recalled the steps.", "Table 2", "Randomized comparison",
    "First-year residents", "Recall at one week",
  ]) {
    await expect(study).toContainText(detail);
    expect(csv).toContain(detail);
  }
  expect(csv).not.toMatch(/Private margin note|Ask supervisor|Later debriefing|Excluded observation/);
  await page.getByRole("button", { name: "Papers", exact: true }).click();
  await page.getByRole("button", { name: "Restore Later debriefing" }).click();
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Later debriefing" })).toContainText("Excluded observation");
});

test("protocols keep notes separate and allow three distinct timed outcomes", async ({ page }) => {
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(sources[0]);
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const row = page.getByRole("row").filter({ hasText: "Early coaching" });
  const editor = page.getByRole("dialog");
  const edit = row.getByRole("button", { name: /Edit study/ });
  const save = editor.getByRole("button", { name: "Save study" });
  const add = editor.getByRole("button", { name: "Add outcome" });
  const conclusion = editor.getByLabel("Authors’ conclusion");
  await expect(row).toContainText("Study status unknown");
  await edit.click();
  await editor.getByLabel("Study status").selectOption("planned");
  await editor.getByLabel("Outcome", { exact: true }).fill("Stress during simulation");
  await add.click();
  await editor.getByLabel("Outcome 2").fill("Communication at one week");
  await add.click();
  await expect(add).toHaveCount(0);
  await editor.getByLabel("Outcome 3").fill("communication  at one WEEK");
  await save.click();
  await expect(editor.getByRole("alert")).toContainText("distinct");
  await editor.getByLabel("Outcome 3").fill("Communication at six months");
  await conclusion.fill("Skills were unchanged.");
  await save.click();
  await expect(editor.getByRole("alert")).toContainText("clear the conclusion", { ignoreCase: true });
  await expect(conclusion).toHaveValue("Skills were unchanged.");
  await conclusion.clear();
  await save.click();
  await expect(row).toContainText("Planned study");
  await row.getByRole("button", { name: /Add note/ }).click();
  await editor.getByLabel("Note", { exact: true }).fill("Check the registry for results.");
  await editor.getByRole("button", { name: "Save note" }).click();
  await reopen(page);
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  await expect(row).toContainText("Protocol note");
  await expect(row).toContainText("Check the registry for results.");
  await expect(row).toContainText("Communication at six months");
  await expect(row).not.toContainText("Skills were unchanged.");
});

test("copy-specific findings follow the source across preference changes, separation and project reopen", async ({ page }) => {
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(sources);
  await addFinding(page, "Early coaching", "First copy only");
  await page.getByRole("button", { name: "Review matches" }).click();
  await page.getByRole("button", { name: /Use this copy/ }).click();
  await addFinding(page, "Clinical coaching", "Second copy only");
  await page.getByRole("button", { name: /Keep separate/ }).first().click();
  await page.getByRole("button", { name: "Separate copy" }).click();
  await reopen(page);
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const first = page.getByRole("row").filter({ hasText: "Early coaching" });
  const second = page.getByRole("row").filter({ hasText: "Clinical coaching" });
  await expect(first).toContainText("First copy only");
  await expect(first).not.toContainText("Second copy only");
  await expect(second).toContainText("Second copy only");
  await expect(second).not.toContainText("First copy only");
});

test("an exact keyword opens only tagged papers and returning from analysis preserves the reading context", async ({ page }) => {
  const records = ["Patient safety", "Assessments", "Feedback timing in surveys"].map((title, i) =>
    ["TY  - JOUR", "TI  - " + title, "KW  - " + (i === 2 ? "Surveys" : "Feedback timing"), "AB  - Notes on " + title, "ER  -"].join("\n"));
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(referenceFile("study.ris", records.join("\n")));
  const search = page.getByLabel("Search references");
  await search.fill("Patient safety");
  await page.getByRole("button", { name: /More details/ }).click();
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByRole("button", { name: "Review references" }).click();
  await expect(search).toHaveValue("Patient safety");
  await expect(page.getByText("Notes on Patient safety")).toBeVisible();
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByRole("button", { name: "Feedback timing", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Add finding for / })).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Feedback timing in surveys" })).toHaveCount(0);
});
