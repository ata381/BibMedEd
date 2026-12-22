import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";
import { PROJECT_VERSION } from "../src/lib/project-types";

function file(name: string, text: string) {
  return { name, mimeType: "text/plain", buffer: Buffer.from(text) };
}
const library = [
  file("results.RIS", "TY  - JOUR\nTI  - Rural placements\nAU  - Adair, Kim\nDO  - 10.1000/demo\nPY  - 2021\nER  -\nTY  - JOUR\nPY  - 2020\nER  -"),
  file("library.bibtex", "@article{a,title={Duplicate title},doi={10.1000/DEMO},author={{Study Group}}}\n@article{b,title={Feedback},author={Lee, Jan},year={2025},citations={4}}"),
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
  await page.getByLabel("Reference files", { exact: true }).setInputFiles([
    file("results.RIS", "TY  - JOUR\nTI  - Study\nN1  - Private margin note\nER  -"),
    file("library.bibtex", "@article{a,title={Second},author={{Study Group}},note={Private annotation}}\n@article{b,title={Third}}"),
  ]);
  await page.getByRole("button", { name: "Create server project" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Create server project" }).click();
  await page.getByLabel("Project name").fill("My review");
  await page.getByRole("alertdialog").evaluate(dialog => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(["@misc{p,title={Unconfirmed}}"], "extra.bib"));
    dialog.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
  });
  await expect(page.getByRole("alertdialog")).toContainText("all 3 parsed records");
  expect(posts).toHaveLength(0);
  await page.getByRole("button", { name: "Send and save" }).click();
  await expect(page).toHaveURL(/projects\/1\/results/);
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toMatch(/results\.RIS|library\.bibtex|literalAuthors|notes|Private margin note|Private annotation/);
  expect(JSON.parse(posts[0])).toMatchObject({
    name: "My review", records: [{ format: "ris" }, { format: "bibtex" }, { format: "bibtex" }],
  });
});

test("filtered screening keeps keyboard focus and the header fits a narrow tablet", async ({ page }) => {
  await installMockApi(page);
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/import");
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(library);
  const filter = page.getByLabel("Show references");
  await filter.selectOption("included");
  await page.getByRole("button", { name: /Exclude Rural/ }).press("Enter");
  const last = page.getByRole("button", { name: /Exclude Feedback/ });
  await expect(last).toBeFocused();
  await last.press("Enter");
  await expect(filter).toBeFocused();
  await checkLayout(page);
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
  const topics = page.getByRole("region", { name: "Shared topics" });
  await topics.getByLabel("Compare papers by topic").selectOption("Simulation");
  await expect(topics.getByRole("article")).toHaveCount(2);
  await expect(topics).toContainText("Medical students rated their confidence");
  await expect(topics).toContainText("Residents completed a skills assessment");
  await expect(topics).not.toContainText("Teaching with cases");
  await topics.getByLabel("Compare papers by topic").selectOption("Feedback");
  await expect(topics).toContainText("Teaching with cases");
  await expect(topics).not.toContainText("Residents completed a skills assessment");
  await topics.getByLabel("Compare papers by topic").selectOption("Education, Medical");
  await expect(topics).toContainText("MeSH descriptor");
  await expect(topics).toContainText("Keywords Plus");
  await checkLayout(page);
});

test("medical database exports retain their provenance through matching, reopening and analysis", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/import");
  const picker = page.getByLabel("Reference files", { exact: true });
  await expect(picker).toHaveAttribute("accept", /\.nbib,\.csv,\.txt/);
  await picker.setInputFiles(file("other.csv", "Title,Year\nTraining,2020"));
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Scopus CSV");
  await picker.setInputFiles(file("notes.txt", "Notes about feedback"));
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Plain Text File");
  await picker.setInputFiles([
    file("pub.NBIB", "PMID- 98765\nTI  - Medical simulation\nMH  - *Clinical Competence/education\nAID - 10.1000/a [doi]\n"),
    file("cross.CSV", 'Title,Source title,Cited by,DOI,Author Keywords\nClinical simulation,MedEd,0,10.1000/A,Clinical competence'),
    file("records.TXT", "PT J\nTI Clerkships\nDE Clinical competence\nER\nPT J\nTI Surgical training\nDE Clinical competence\nER\nEF"),
  ]);
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await page.getByRole("button", { name: "Review matches" }).click();
  const panel = page.getByRole("region", { name: "Duplicate review" });
  await expect(panel).toContainText("PubMed · File 1");
  await expect(panel).toContainText("Scopus · File 2");
  await expect(panel).toContainText("Matched by DOI");
  await panel.getByRole("button", { name: /Use this copy/ }).click();
  await page.getByRole("button", { name: "Exclude Surgical training" }).click();
  const [project] = await Promise.all([page.waitForEvent("download"), page.getByText("Download project", { exact: true }).click()]);
  const buffer = await readFile(await project.path());
  expect(JSON.parse(buffer.toString()).version).toBe(PROJECT_VERSION);
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({ name: "study.bibmeded", mimeType: "application/json", buffer });
  await expect(page.getByText("2 in analysis · 1 excluded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByLabel("Compare papers by topic").selectOption("Clinical competence");
  const papers = page.getByRole("region", { name: "Shared topics" });
  await expect(papers).toContainText("Clinical simulation");
  await expect(papers).toContainText("PMID 98765");
  await expect(papers).toContainText("Web of Science");
  await expect(papers).not.toContainText("Surgical training");
  const [report] = await Promise.all([page.waitForEvent("download"), page.getByText("Download HTML report").click()]);
  const html = await readFile(await report.path(), "utf8");
  for (const source of ["pub.NBIB · PubMed", "cross.CSV · Scopus", "records.TXT · Web of Science"]) expect(html).toContain(source);
  expect(html).toContain("1 preferred copy, 0 copies kept separate and 0 confirmed matches");
});

test("topic filtering covers low-frequency terms and paginates exact matches only", async ({ page }) => {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  const terms = Array.from({ length: 60 }, (_, i) => "Term " + i).join("; ");
  const records = Array.from({ length: 8 }, (_, i) =>
    ["PT J", "TI Study " + i, "DE " + (i === 7 ? "Term 590" : terms), "ER"].join("\n"));
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(file("medical.txt", records.join("\n")));
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByLabel("Filter 60 shared topics").fill("term 59");
  const topics = page.getByRole("region", { name: "Shared topics" });
  await topics.getByLabel("Compare papers by topic").selectOption("Term 59");
  await expect(topics.getByRole("article")).toHaveCount(6);
  await topics.getByRole("button", { name: "Next papers" }).click();
  await expect(topics.getByRole("article")).toHaveCount(1);
  await expect(topics).toContainText("Study 6");
  await expect(topics).not.toContainText("Study 7");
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
  await expect(page.getByRole("button", { name: "Export 0 references" })).toBeDisabled();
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

test("the preferred copy reaches analysis and clean downloads without private decisions", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/import");
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(library);
  await page.getByRole("button", { name: "Review matches" }).click();
  await page.getByRole("button", { name: /Use this copy/ }).click();
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
  await page.getByRole("button", { name: /Exclude Feedback/ }).click();
  await page.getByLabel(/Exclusion reason/).fill("Reviewer comment");
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByRole("button", { name: "Export 1 reference" }).click();
  await checkLayout(page);
  for (const format of ["RIS", "BibTeX", "CSV", "HTML report"]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Download " + format }).click(),
    ]);
    const content = await readFile(await download.path(), "utf8");
    if (format === "HTML report") expect(content).toContain("1 preferred");
    else expect(content).toContain("Duplicate title");
    expect(content).not.toMatch(/Rural placements|Feedback|Reviewer comment/);
  }
});

test("a reopened example stays isolated from real imports", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/import");
  await page.getByRole("button", { name: "Try an example" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("button", { name: "Download project" }).click(),
  ]);
  const buffer = await readFile(await download.path());
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "sample.bibmeded", mimeType: "application/json", buffer,
  });
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await expect(page.getByText(/These references are synthetic/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add files" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
});
