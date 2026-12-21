import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";

function file(name: string, text: string) {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}
const library = [
  file("results.RIS", "TY  - JOUR\nTI  - Rural placements\nAU  - Adair, Kim\nDO  - 10.1000/demo\nPY  - 2021\nER  -\nTY  - JOUR\nPY  - 2020\nER  -"),
  file("library.bibtex", "@article{a,title={Duplicate title},doi={10.1000/DEMO}}\n@article{b,title={Feedback},author={Lee, Jan},year={2025},citations={4}}"),
];

async function checkLayout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
}

test("mixed exports can be screened, analyzed and downloaded in a read-only workspace", async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/import");
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(library);
  await expect(page.getByText("2 in analysis · 0 excluded")).toBeVisible();
  await expect(page.getByText("Duplicate title")).toHaveCount(0);
  await expect(page.getByText(/1 parsed · 1 skipped/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await checkLayout(page);
  await page.getByLabel("Search references").fill("Adair");
  await page.getByRole("button", { name: /Exclude Rural/ }).click();
  await expect(page.getByText("1 in analysis · 1 excluded")).toBeVisible();
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await expect(page.getByText("Lee, Jan")).toBeVisible();
  await expect(page.getByText("2021")).toHaveCount(0);
  await checkLayout(page);
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByText("Download CSV").click()]);
  const rows = await readFile(await csv.path(), "utf8");
  expect(rows).toContain("Feedback");
  expect(rows).not.toContain("Rural placements");
  const [html] = await Promise.all([page.waitForEvent("download"), page.getByText("Download HTML report").click()]);
  const report = await readFile(await html.path(), "utf8");
  expect(report).toContain("Lee, Jan");
  expect(report).toContain("<dt>Excluded</dt><dd>1");
  expect(report).not.toContain("Adair");
  await page.getByRole("button", { name: "Review references" }).click();
  await page.getByLabel("Show references").selectOption("excluded");
  await page.getByRole("button", { name: /Restore Rural/ }).click();
  await expect(page.getByText("2 in analysis · 0 excluded")).toBeVisible();
  await page.getByText("Start over").click();
  await page.getByRole("button", { name: "Clear references" }).click();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
});

test("project creation needs explicit consent and sends parsed records without filenames", async ({ page }) => {
  await installMockApi(page);
  const posts: string[] = [];
  await page.route("**/api/projects/import", (route) => {
    posts.push(route.request().postData() ?? "");
    return route.fulfill({ status: 201, json: { id: 1 } });
  });
  await page.goto("/import");
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(library);
  await page.getByRole("button", { name: "Create server project" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Create server project" }).click();
  await page.getByLabel("Project name").fill("My review");
  expect(posts).toHaveLength(0);
  await page.getByRole("button", { name: "Send and save" }).click();
  await expect(page).toHaveURL(/projects\/1\/results/);
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toMatch(/results\.RIS|library\.bibtex/);
  expect(JSON.parse(posts[0])).toMatchObject({
    name: "My review", records: [{ format: "ris" }, { format: "bibtex" }, { format: "bibtex" }],
  });
});

test("invalid batches leave the previous collection intact", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/import");
  const picker = page.getByLabel("Reference files", { exact: true });
  await picker.setInputFiles(file("broken.ris", "unreadable"));
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("No readable references");
  await picker.setInputFiles(library[0]);
  await picker.setInputFiles([library[1], file("other.pdf", "text")]);
  await expect(alert).toContainText("No new files were added");
  await expect(page.getByText("1 in analysis · 0 excluded")).toBeVisible();
  await picker.setInputFiles(library[1]);
  await expect(page.getByText("2 in analysis · 0 excluded")).toBeVisible();
  await page.getByRole("button", { name: /Exclude Feedback/ }).click();
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
});

test("the built-in example keeps synthetic records separate from personal files", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/import");
  await page.getByText("Try an example").click();
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add files" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await expect(page.getByText("Counts supplied for 1 of 3")).toBeVisible();
});

test("reopening is atomic and keeps screening local on a writable installation", async ({ page }) => {
  await installMockApi(page);
  const sent: string[] = [];
  page.on("request", r => { if (r.method() === "POST") sent.push(r.url()); });
  await page.goto("/import");
  const references = page.getByLabel("Reference files", { exact: true });
  const projects = page.getByLabel("Project file", { exact: true });
  await references.setInputFiles(library);
  await page.getByRole("button", { name: /Exclude Rural/ }).click();
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Download project" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("review.bibmeded");
  const saved = await download.path();
  await page.getByRole("button", { name: "Review references" }).click();
  await page.getByRole("button", { name: /Exclude Feedback/ }).click();
  await expect(page.getByRole("button", { name: "Download project" })).toBeEnabled();
  await projects.setInputFiles(file("bad.bibmeded", "bad"));
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Invalid project");
  await expect(page.getByText("0 in analysis · 2 excluded")).toBeVisible();
  const resume = file("resume.bibmeded", await readFile(saved, "utf8"));
  await projects.setInputFiles(resume);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("0 in analysis · 2 excluded")).toBeVisible();
  await projects.setInputFiles(resume);
  await page.getByRole("button", { name: "Replace review" }).click();
  await expect(page.getByText("1 in analysis · 1 excluded")).toBeVisible();
  await page.getByRole("button", { name: /Restore Rural/ }).click();
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await references.setInputFiles(file("results.RIS", "TY  - JOUR\nTI  - New item\nER  -\n"));
  await page.getByLabel("Show references").selectOption("new");
  await expect(page.getByRole("heading", { name: "New item" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rural placements" })).toHaveCount(0);
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  expect(sent).toEqual([]);
});
