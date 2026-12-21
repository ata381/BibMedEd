import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";

function ris(name: string, ...records: string[]) {
  const text = records.map(fields => "TY  - JOUR\n" + fields + "\nER  -\n").join("");
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}

async function setup(page: Page) {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  return page.getByRole("region", { name: "Duplicate review" });
}

async function checkPanel(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(audit.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([]);
}

test("change preferred metadata, separate, reopen and undo without silently changing exclusions", async ({ page }) => {
  const panel = await setup(page);
  await page.getByLabel("Reference files", { exact: true }).setInputFiles([
    ris("library.ris", "TI  - Short version\nDO  - 10.1000/paper\nPY  - 2017"),
    ris("library.ris", "TI  - Longer version\nDO  - https://doi.org/10.1000/PAPER\nPY  - 2018\nAB  - Full abstract\nTC  - 0"),
  ]);
  await page.getByRole("button", { name: "Exclude Short version" }).click();
  await page.getByLabel(/Exclusion reason/).fill("Wrong population");
  await panel.getByRole("button", { name: "Review matches" }).press("Enter");
  await expect(panel.getByRole("heading", { name: "Comparison 1 of 1" })).toBeFocused();
  await expect(panel.getByText("File 1 · library.ris · Entry 1")).toBeVisible();
  await expect(panel.getByText("File 2 · library.ris · Entry 1")).toBeVisible();
  await expect(panel.getByText(/Matched by DOI/)).toBeVisible();
  await expect(panel.getByText(/2018 · 0 citations/)).toBeVisible();
  await panel.locator("summary").click();
  await expect(panel.getByText("Full abstract")).toBeVisible();
  await checkPanel(page);
  await panel.getByRole("button", { name: /Use this copy/ }).click();
  await expect(page.getByRole("button", { name: "Restore Longer version" })).toBeVisible();
  const split = panel.getByRole("button", { name: /Keep separate/ });
  await split.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Excluded");
  await page.keyboard.press("Escape");
  await expect(split).toBeFocused();
  await split.press("Enter");
  await dialog.getByRole("button", { name: "Separate copy" }).click();
  await expect(page.getByText("0 in analysis · 2 excluded")).toBeVisible();
  await page.getByRole("button", { name: "Restore Longer version" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Download project" }).click(),
  ]);
  const buffer = await readFile(await download.path());
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "resume.bibmeded", mimeType: "application/json", buffer,
  });
  await panel.getByRole("button", { name: "Review matches" }).click();
  await expect(page.getByLabel(/Exclusion reason/)).toHaveValue("Wrong population");
  await panel.getByRole("button", { name: /Undo separation/ }).click();
  await expect(dialog).toContainText("Excluded");
  await expect(dialog).toContainText("In analysis");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("1 in analysis · 1 excluded")).toBeVisible();
  await panel.getByRole("button", { name: /Undo separation/ }).click();
  await dialog.getByRole("button", { name: "Undo separation" }).click();
  await expect(page.getByText("0 in analysis · 1 excluded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Restore Short version" })).toBeVisible();
});

test("a DOI and PMID pointing at different papers require an explicit reversible decision", async ({ page }) => {
  const panel = await setup(page);
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(ris("bridge.ris",
    "TI  - DOI paper\nDO  - 10.1000/doi",
    "TI  - PMID paper\nPMID  - 123",
    "TI  - Unclear paper\nDO  - 10.1000/doi\nPMID  - 123",
  ));
  const analyze = page.getByRole("button", { name: "Analyze in browser" });
  await expect(analyze).toBeDisabled();
  await expect(page.getByRole("button", { name: "Export 2 references" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Download project" })).toBeEnabled();
  await panel.getByRole("button", { name: "Review matches" }).click();
  const apply = panel.getByRole("button", { name: "Apply decision" });
  await expect(apply).toBeDisabled();
  await expect(panel.getByRole("radio")).toHaveCount(3);
  await checkPanel(page);
  await panel.getByRole("radio", { name: /Match with PMID paper/ }).press("Space");
  await apply.click();
  await expect(analyze).toBeEnabled();
  await expect(page.getByText("2 in analysis · 0 excluded")).toBeVisible();
  await panel.getByRole("button", { name: /Use this copy/ }).click();
  await expect(page.getByRole("button", { name: "Exclude DOI paper" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Exclude Unclear paper" })).toBeVisible();
  await panel.getByRole("button", { name: /Restore first copy/ }).click();
  await expect(page.getByRole("button", { name: "Exclude PMID paper" })).toBeVisible();
  await panel.getByRole("button", { name: /Undo match/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Undo match" }).click();
  await expect(analyze).toBeDisabled();
  await panel.getByRole("radio", { name: "Keep separate" }).check();
  await apply.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Separate copy" }).click();
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await expect(analyze).toBeEnabled();
});

test("a later copy can depend on a split, and failed undo leaves both papers intact", async ({ page }) => {
  const panel = await setup(page);
  const files = page.getByLabel("Reference files", { exact: true });
  await files.setInputFiles(ris("first.ris",
    "TI  - Paper A\nDO  - 10.1000/common",
    "TI  - Paper B\nDO  - 10.1000/common",
  ));
  await panel.getByRole("button", { name: "Review matches" }).click();
  await panel.getByRole("button", { name: /Keep separate/ }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Separate copy" }).click();
  await files.setInputFiles(ris("update.ris", "TI  - Later paper\nDO  - 10.1000/common"));
  await panel.getByRole("button", { name: "Next conflict" }).click();
  await panel.getByRole("radio", { name: /Match with Paper B/ }).check();
  await panel.getByRole("button", { name: "Apply decision" }).click();
  await panel.getByRole("button", { name: "Previous match" }).click();
  await panel.getByRole("button", { name: /Undo separation/ }).click();
  await dialog.getByRole("button", { name: "Undo separation" }).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(page.getByText("2 in analysis · 0 excluded")).toBeVisible();
  await panel.getByRole("button", { name: "Next match" }).click();
  await panel.getByRole("button", { name: /Undo match/ }).click();
  await dialog.getByRole("button", { name: "Undo match" }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(panel.getByRole("radio", { name: /Match with Paper B/ })).toBeVisible();
});
