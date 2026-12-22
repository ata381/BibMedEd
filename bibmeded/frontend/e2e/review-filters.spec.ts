import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";

const feedback = "Feedback in clinical skills training";
const peers = "Peer learning in simulation";
const cases = "Teaching with cases";

test.beforeEach(async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  await page.getByRole("button", { name: "Try an example" }).click();
});

async function addFindings(page: Page) {
  for (const title of [feedback, peers]) {
    await page.getByRole("button", { name: "Add finding for " + title, exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Note or finding").fill("Compare follow-up times.");
    await dialog.getByLabel("Theme").fill("Learning outcomes");
    await dialog.getByRole("button", { name: "Save finding" }).click();
    await expect(dialog).toBeHidden();
  }
}

async function checkExport(page: Page, titles: string[]) {
  const rows = page.getByRole("table", { name: "Evidence matrix" }).getByRole("rowheader");
  await expect(rows).toHaveCount(titles.length);
  await expect(page.getByText(/^CSV includes/)).toContainText(titles.length + " matching");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export evidence CSV" }).click(),
  ]);
  const csv = await readFile(await file.path(), "utf8");
  const lines = csv.trim().split(/\r?\n/).slice(1);
  expect(lines).toHaveLength(titles.length);
  for (const title of titles) {
    await expect(rows.filter({ hasText: title })).toHaveCount(1);
    expect(lines.filter(line => line.includes(title))).toHaveLength(1);
  }
}

test("the matrix keeps With notes visible and exports only matching included papers", async ({ page }) => {
  await addFindings(page);
  const filter = page.getByLabel("Show references");
  await filter.selectOption("noted");
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  await expect(filter).toBeVisible();
  await expect(filter).toHaveValue("noted");
  await checkExport(page, [feedback, peers]);
  await filter.selectOption("all");
  await checkExport(page, [feedback, peers, cases]);

  await page.getByRole("button", { name: "Papers", exact: true }).click();
  await page.getByRole("button", { name: "Exclude " + feedback }).click();
  await filter.selectOption("excluded");
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  await expect(filter).toHaveValue("all");
  await checkExport(page, [peers, cases]);
});

test("renaming the last finding in a theme resets that filter and updates the CSV", async ({ page }) => {
  await addFindings(page);
  await page.getByRole("button", { name: "Evidence matrix" }).click();
  const theme = page.getByLabel("Filter by theme");
  await theme.selectOption("Learning outcomes");
  for (const remaining of [1, 0]) {
    await page.getByRole("button", { name: /^Edit finding/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Theme").fill("Confidence");
    await dialog.getByRole("button", { name: "Save finding" }).click();
    await expect(dialog).toBeHidden();
    await expect(theme).toHaveValue(remaining ? "Learning outcomes" : "");
    await expect(page.getByText(/^CSV includes/)).toContainText((remaining || 3) + " matching");
  }
  await checkExport(page, [feedback, peers, cases]);
  await theme.selectOption("Confidence");
  await checkExport(page, [feedback, peers]);
});

test("editing the only search hit keeps the exclusion reason focused until blur", async ({ page }) => {
  await page.getByRole("button", { name: "Exclude " + feedback }).click();
  const reason = page.getByLabel(/Exclusion reason/);
  const search = page.getByRole("searchbox", { name: "Search references" });
  await reason.fill("Wrong intervention");
  await search.fill("Wrong intervention");
  await reason.clear();
  await expect(reason).toBeFocused();
  await reason.pressSequentially("Outside date range");
  await expect(reason).toBeFocused();
  await reason.blur();
  await expect(page.getByText("No matching references.")).toBeVisible();
  await expect(search).toBeFocused();
  await search.fill("Outside date range");
  await expect(reason).toHaveValue("Outside date range");
  await reason.fill("Outside scope");
  await reason.press("Enter");
  await expect(search).toBeFocused();
  await expect(reason).toHaveCount(0);
});
