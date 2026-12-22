import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { readFiles } from "../src/app/import/files";
import { emptyProject } from "../src/lib/project-types";
import { installMockApi } from "./mock-api";

const passage = "Self-reported confidence rose.";
const doi = "10.1000/🩺/" + "a".repeat(90);

async function review() {
  const project = emptyProject();
  project.sources = await readFiles([], [new File([
    ["TY  - JOUR", "TI  - Feedback study", "AB  - " + passage, "DO  - " + doi, "PM  - 12345678", "ER  -"].join("\n"),
  ], "papers.ris")]);
  project.findings.push({
    id: "approved", recordId: "1.1", text: "confidence rose", quote: true,
    support: { start: 0, end: passage.length, origin: "browser" },
  });
  return project;
}

async function open(page: Page, project: unknown) {
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "work.bibmeded", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
  });
}

test.beforeEach(async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  await open(page, await review());
  await expect(page.getByRole("button", { name: /^Edit finding/ })).toBeVisible();
});

for (const issue of ["malformed legacy DOI", "mismatched linked quote"]) {
  test(issue + " is rejected before replacement and the current review stays downloadable", async ({ page }) => {
    const candidate = await review();
    candidate.sources[0].records[0].title = "Rejected study";
    if (issue === "malformed legacy DOI") {
      candidate.sources[0].records[0].doi = "10.1000/\uD800";
      await open(page, { ...candidate, version: 2, findings: undefined, studies: undefined });
    } else {
      candidate.findings[0].text = "Clinical performance improved.";
      await open(page, candidate);
    }
    await expect(page.getByRole("alert").filter({ hasText: "Invalid project data" })).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Feedback study" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download project" }).click();
    expect(JSON.parse(await readFile(await (await download).path(), "utf8"))).toEqual(await review());
  });
}

test("Escape protects a draft finding and Cancel only discards it after confirmation", async ({ page }) => {
  const trigger = page.getByRole("button", { name: /^Add finding/ });
  await trigger.click();
  const editor = page.getByRole("dialog");
  const note = editor.getByLabel("Note or finding");
  await note.fill("A new observation");
  await page.keyboard.press("Escape");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(note).toBeFocused();
  await expect(note).toHaveValue("A new observation");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await confirm.getByRole("button", { name: "Discard changes" }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(note).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("unlinking alone counts as an edit and restoring the checkbox clears the draft", async ({ page }) => {
  const trigger = page.getByRole("button", { name: /^Edit finding/ });
  await trigger.click();
  const editor = page.getByRole("dialog");
  const unlink = editor.getByLabel("Unlink passage for finding");
  await unlink.check();
  const cancel = editor.getByRole("button", { name: "Cancel" });
  await cancel.click();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(cancel).toBeFocused();
  await expect(unlink).toBeChecked();
  await unlink.uncheck();
  await cancel.click();
  await expect(trigger).toBeFocused();
});

test("a study draft survives Escape and can still be saved", async ({ page }) => {
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const trigger = page.getByRole("button", { name: /^Edit study/ });
  await trigger.click();
  const editor = page.getByRole("dialog");
  const population = editor.getByRole("textbox", { name: "Population", exact: true });
  await population.fill("Eight trainees");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(population).toBeFocused();
  await expect(population).toHaveValue("Eight trainees");
  await editor.getByRole("button", { name: "Save study" }).click();
  await expect(trigger).toBeFocused();
  await expect(page.getByRole("table", { name: "Evidence matrix" })).toContainText("Eight trainees");
});

test("wrapped DOI and PMID links have separate 24px targets across matrix widths and themes", async ({ page }) => {
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const matrix = page.getByRole("table", { name: "Evidence matrix" });
  const doiLink = matrix.getByRole("link", { name: /^DOI / });
  const pmidLink = matrix.getByRole("link", { name: /^PMID / });
  await expect(doiLink).toHaveAttribute("href", "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/"));
  await expect(pmidLink).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/12345678/");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    for (const width of [375, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const link of [doiLink, pmidLink]) {
        const bounds = await link.boundingBox();
        expect(bounds!.width).toBeGreaterThanOrEqual(24);
        expect(bounds!.height).toBeGreaterThanOrEqual(24);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      }
    }
  }
});
