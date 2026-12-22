import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const title = "Rural placements and retention";
const finding = "Eight graduates stayed in the region.";
const personalFile = {
  name: "placements.ris", mimeType: "text/plain",
  buffer: Buffer.from(`TY  - JOUR\nTI  - ${title}\nAB  - ${finding}\nER  -\n`),
};

async function openImport(page: Page) {
  const { writeRequests } = await installMockApi(page);
  await page.goto("/import");
  return writeRequests;
}

test("the sample matrix reveals both source passages without starting a review", async ({ page }) => {
  const writes = await openImport(page);
  await expect(page.getByRole("heading", { name: "Sample evidence matrix" })).toBeVisible();
  for (const [citation, passage] of [
    ["Lee, 2023", "Of 40 students, 32 reported greater confidence."],
    ["Patel and Lee, 2024", "Skills scores were similar between groups."],
  ]) {
    const toggle = button(page, "View passage from " + citation);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText(passage)).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText(passage)).toBeHidden();
  }
  await expect(button(page, "Download project")).toHaveCount(0);
  await expect(button(page, "Choose files")).toBeEnabled();
  await expect(button(page, "Try an example")).toBeEnabled();
  expect(writes).toEqual([]);
});

test("practice rejects dropped references and can be left directly from analysis", async ({ page }) => {
  const writes = await openImport(page);
  await button(page, "Try an example").click();
  await page.getByRole("heading", { name: "Clinical teaching methods" }).evaluate((heading, text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], "placements.ris"));
    heading.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  }, personalFile.buffer.toString());
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Leave example");
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  await button(page, "Analyze in browser").click();
  await expect(page.getByRole("heading", { name: "Reference analysis" })).toBeVisible();
  await button(page, "Leave example").click();
  await expect(button(page, "Choose files")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("discarding practice clears decisions before a personal import and reopening skips guidance", async ({ page }) => {
  const writes = await openImport(page);
  await button(page, "Try an example").click();
  await button(page, "Exclude Feedback in clinical skills training").click();
  await button(page, "Leave example").click();
  const dialog = page.getByRole("alertdialog", { name: "Leave this example?" });
  await dialog.getByRole("button", { name: "Keep practicing" }).click();
  await expect(button(page, "Restore Feedback in clinical skills training")).toBeVisible();
  await button(page, "Leave example").click();
  await dialog.getByRole("button", { name: "Discard example" }).click();
  await expect(button(page, "Choose files")).toBeVisible();
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(personalFile);
  await expect(button(page, "Start with paper 01")).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, "Download project").click()]);
  const buffer = await readFile(await file.path());
  expect(JSON.parse(buffer.toString())).toMatchObject({
    example: false, sources: [{ name: personalFile.name, records: [{ title, abstract: finding }] }],
    exclusions: [], choices: [], assignments: [], findings: [], studies: [],
  });
  await button(page, "I saved the file").click();
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "placements.bibmeded", mimeType: "application/json", buffer,
  });
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(button(page, "Start with paper 01")).toHaveCount(0);
  await expect(button(page, "See in matrix")).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("the fictional draft needs approval and links the saved edit to the source sentence", async ({ page }) => {
  const writes = await openImport(page);
  await button(page, "Try an example").click();
  await button(page, "Start with paper 01").click();
  const editor = page.getByRole("dialog");
  const passage = "Of 40 students, 32 reported greater confidence.";
  await expect(editor.locator("mark")).toHaveText(passage);
  await expect(editor.getByLabel("Note or finding")).toHaveValue("32 of 40 felt more confident.");
  await button(page, "Cancel").click();
  await expect(button(page, "See in matrix")).toHaveCount(0);
  await button(page, "Start with paper 01").click();
  const edited = "32 of 40 students reported greater confidence.";
  await editor.getByLabel("Note or finding").fill(edited);
  await button(page, "Save finding").click();
  await button(page, "See in matrix").click();
  const cell = page.getByRole("cell").filter({ hasText: edited });
  await expect(cell).toBeFocused();
  await expect(cell.getByText(edited)).toBeInViewport();
  await cell.getByText("View passage", { exact: false }).click();
  await expect(cell.getByText(passage)).toBeVisible();
  await expect(cell).toContainText("Example · Edited");
  await button(page, "Leave example").click();
  await button(page, "Discard example").click();
  await expect(button(page, "Choose files")).toBeVisible();
  expect(writes).toEqual([]);
});

test("the first personal finding appears in the evidence matrix without a server write", async ({ page }) => {
  const writes = await openImport(page);
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(personalFile);
  await button(page, "Start with paper 01").click();
  const editor = page.getByRole("dialog");
  await expect(editor).toContainText(title);
  await expect(editor.getByLabel("Note or finding")).toHaveValue("");
  await expect(editor.locator("mark")).toHaveCount(0);
  await editor.getByLabel("Note or finding").fill("Eight graduates stayed locally.");
  await editor.getByRole("button", { name: "Save finding" }).click();
  await button(page, "See in matrix").click();
  const matrix = page.getByRole("table", { name: "Evidence matrix" });
  await expect(matrix.getByRole("rowheader")).toHaveCount(1);
  await expect(matrix.getByRole("rowheader")).toContainText(title);
  await expect(matrix).toContainText("Eight graduates stayed locally.");
  await expect(matrix.getByRole("cell").filter({ hasText: "Eight graduates stayed locally." })).toBeFocused();
  expect(writes).toEqual([]);
});

test("the download prompt keeps a manual finding and its location for a fresh tab", async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
  const writes = await openImport(page);
  const note = "Eight graduates stayed locally.";
  const location = "p. 7, Table 2";
  await page.getByLabel("Reference files", { exact: true }).setInputFiles({
    ...personalFile,
    buffer: Buffer.from(personalFile.buffer.toString() + "TY  - JOUR\nTI  - Tutor feedback\nER  -\nTY  - JOUR\nTI  - Peer learning\nER  -\n"),
  });
  await button(page, "Start with paper 01").click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Note or finding").fill(note);
  await editor.getByLabel("Page or section").fill(location);
  await button(page, "Save finding").click();
  await button(page, "See in matrix").click();
  const cell = page.getByRole("cell").filter({ hasText: note });
  await expect(cell).toBeFocused();
  await expect(cell.getByText(note)).toBeInViewport();
  await expect(cell.getByText(/View passage/)).toHaveCount(0);
  if (!isMobile) await expect(button(page, "Download project")).toBeInViewport({ ratio: 1 });

  const [file] = await Promise.all([page.waitForEvent("download"), button(page, "Download to keep changes").click()]);
  expect(file.suggestedFilename()).toBe("review.bibmeded");
  const fresh = await page.context().newPage();
  const freshWrites = await openImport(fresh);
  await fresh.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "bibmeded-evidence.csv", mimeType: "text/csv", buffer: Buffer.from("Paper,Findings"),
  });
  await expect(fresh.getByRole("main").getByRole("alert")).toContainText(".bibmeded file from Download project");
  const [picker] = await Promise.all([fresh.waitForEvent("filechooser"), button(fresh, "Open project").click()]);
  await picker.setFiles({ name: file.suggestedFilename(), mimeType: "application/json", buffer: await readFile(await file.path()) });
  await button(fresh, "Evidence matrix").click();
  const row = fresh.getByRole("row").filter({ hasText: title });
  await expect(row.getByText(note, { exact: true })).toBeVisible();
  await expect(row.getByText(location, { exact: true })).toBeVisible();
  await expect(row.getByText(/View passage/)).toHaveCount(0);
  expect([...writes, ...freshWrites]).toEqual([]);
});
