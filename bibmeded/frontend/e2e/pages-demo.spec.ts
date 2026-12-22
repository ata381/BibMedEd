import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { checkReviewHistory } from "./review-history";

test.skip(!process.env.PLAYWRIGHT_PAGES_DEMO, "Requires the static Pages build and no backend.");

test("the Pages demo keeps private evidence across Back and Forward", async ({ page, isMobile }) => {
  const missingSegments: string[] = [];
  page.on("response", response => {
    const path = new URL(response.url()).pathname;
    if (path.includes("/__next.") && response.status() >= 400) missingSegments.push(path);
  });
  await checkReviewHistory(page, isMobile);
  expect(missingSegments).toEqual([]);
});

test("the synthetic approval walkthrough works offline and never contacts an AI service", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", r => { if (!["GET", "HEAD"].includes(r.method())) sent.push(r.url()); });
  await page.goto("import/");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Try an example").click();
  await button("Evidence matrix").click();
  await page.context().setOffline(true);
  await button("AI extraction").click();
  await expect(page.getByRole("dialog")).toContainText("prewritten suggestions");
  await button("Review example").click();
  await expect(page.getByRole("dialog").locator("mark")).toHaveText("rated their confidence");
  await button("Approve").click();
  await button("Save approved (1)").click();
  await button("Save approved only").click();
  await expect(page.getByRole("table")).toContainText("Self-reported confidence rating");
  expect(sent).toEqual([]);
});

test("the Pages sample runs without a backend and downloads the reporting files", async ({ page, baseURL }) => {
  if (!baseURL) throw new Error("Set PLAYWRIGHT_BASE_URL to the static demo URL.");
  test.setTimeout(45_000);
  const unexpectedRequests: string[] = [];
  const origin = new URL(baseURL).origin;
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== origin || !["GET", "HEAD"].includes(request.method())) {
      unexpectedRequests.push(`${request.method()} ${request.url()}`);
    }
  });

  await page.goto("projects/1/search/");
  await expect(page.getByText("Read-only demo")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Raw query" })).toHaveValue(/medical education/i, { timeout: 12_000 });
  await expect(page.getByRole("button", { name: "Execute Search" })).toBeDisabled();

  await page.goto("projects/1/results/");
  await expect(page.getByRole("heading", { name: "PRISMA flow" })).toBeVisible();
  await expect(page.getByText("Wrong population", { exact: false }).first()).toBeVisible();
  const counts = page.getByRole("region", { name: "PRISMA screening counts" });
  await expect(counts).toContainText("13");
  await expect(counts).toContainText("11");
  await page.getByRole("combobox", { name: "Decision" }).selectOption("in_analysis");
  await expect(page.getByRole("article")).toHaveCount(11);
  await page.getByRole("combobox", { name: "Decision" }).selectOption("excluded");
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.locator("article summary").click();
  await expect(page.locator("article details p")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("article")).toHaveCount(12);
  await page.getByRole("button", { name: "View analysis" }).click();
  await expect(page).toHaveURL(/\/demo\/projects\/1\/dashboard\/$/);
  await page.getByRole("tab", { name: "Authors" }).click();
  await expect(page.getByRole("heading", { name: "Top Authors" })).toBeVisible();

  await page.goto("projects/1/export/");
  const [bundle] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download bundle" }).click(),
  ]);
  expect(bundle.suggestedFilename()).toBe("sample-bundle.zip");

  await page.getByRole("tab", { name: "Reporting" }).click();
  const diagram = page.getByRole("img", { name: /PRISMA 2020 flow diagram/ });
  await diagram.scrollIntoViewIfNeeded();
  await expect.poll(() => diagram.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  for (const [label, filename, heading] of [
    ["Download BIBLIO checklist", "sample-biblio.md", "# BIBLIO reporting worksheet"],
    ["Download PRISMA-S search appendix", "sample-prisma-s.txt", "PRISMA-S search appendix"],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: label }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(filename);
    expect(await readFile(await download.path(), "utf8")).toContain(heading);
  }
  expect(unexpectedRequests).toEqual([]);
});

test("the Pages import analyzes and downloads local references without a backend", async ({ page, baseURL }) => {
  if (!baseURL) throw new Error("Set PLAYWRIGHT_BASE_URL to the static demo URL.");
  const origin = new URL(baseURL).origin;
  const unexpected: string[] = [];
  const filename = "privateLibrary418.ris";
  const title = "ClinicalEducation637";
  const author = "Researcher925";
  page.on("request", (request) => {
    const url = new URL(request.url());
    const payload = [url.href, JSON.stringify(request.headers()), request.postData()].join("\n");
    // Next probes visible same-origin navigation links with HEAD on desktop.
    if (url.origin !== origin || !["GET", "HEAD"].includes(request.method()) || url.pathname.includes("/api/") ||
        [filename, title, author].some((value) => payload.includes(value))) {
      unexpected.push(`${request.method()} ${url.href}`);
    }
  });

  await page.goto("import/");
  const report = page.getByRole("link", { name: "PRISMA demo" });
  await expect(report).toHaveAttribute("target", "_blank");
  await expect(report).toHaveAttribute("href", /\/projects\/1\/results\/?$/);
  await expect(page.getByRole("heading", { name: "Sample evidence matrix" })).toBeVisible();
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Choose files" }).click(),
  ]);
  await page.context().setOffline(true);
  await picker.setFiles({
    name: filename,
    mimeType: "application/x-research-info-systems",
    buffer: Buffer.from(`TY  - JOUR\nTI  - ${title}\nAU  - ${author}\nPY  - 2024\nER  -\n`),
  });
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByRole("button", { name: /Create server project/i })).toHaveCount(0);
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await expect(page.getByRole("heading", { name: "Reference analysis" })).toBeVisible();

  for (const [label, expectedText] of [["Download CSV", title], ["Download HTML report", filename]]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: label }).click(),
    ]);
    expect(download.url()).toMatch(/^blob:/);
    const content = await readFile(await download.path(), "utf8");
    expect(content).toContain(expectedText);
    expect(content).toContain(author);
  }
  expect(unexpected).toEqual([]);
});

test("medical education papers connect through shared keywords offline", async ({ page, context }) => {
  await page.goto("import/");
  await page.getByRole("button", { name: "Choose files" }).waitFor();
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.getByText("3 in analysis · 0 excluded")).toBeVisible();
  await page.getByRole("button", { name: "Import details" }).click();
  await expect(page.getByText(/example.nbib · PubMed/)).toBeVisible();
  await expect(page.getByText(/example.csv · Scopus/)).toBeVisible();
  await expect(page.getByText(/example.txt · Web of Science/)).toBeVisible();
  await page.getByRole("button", { name: "Analyze in browser" }).click();
  await page.getByLabel("Compare papers by topic").selectOption("Simulation");
  await expect(page.getByRole("region", { name: "Shared topics" }).getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Create server project" })).toHaveCount(0);
});

test("a portable review resumes offline in a fresh browser context", async ({ browser, page, baseURL }) => {
  if (!baseURL) throw new Error("Set PLAYWRIGHT_BASE_URL to the static demo URL.");
  const second = await browser.newPage({ viewport: page.viewportSize() });
  const unexpected: string[] = [];
  const origin = new URL(baseURL).origin;
  const review = "PrivateJournal841";
  const file = (text: string) => ({ name: "private321.ris", mimeType: "text/plain", buffer: Buffer.from(text) });
  const first = file("TY  - JOUR\nTI  - PriorPaper148\nDO  - 10.1234/abc\nER  -\nTY  - JOUR\nTI  - " + review + "\nER  -");
  try {
    for (const tab of [page, second]) {
      tab.on("request", r => {
        const url = new URL(r.url());
        const payload = decodeURIComponent(url.href) + JSON.stringify(r.headers()) + (r.postData() ?? "");
        if (url.origin !== origin || !["GET", "HEAD"].includes(r.method()) || url.pathname.includes("/api/") ||
            [review, first.name, "PriorPaper148", "resume677", "LaterPaper562"].some(s => payload.includes(s))) {
          unexpected.push(r.method() + " " + url.pathname);
        }
      });
      await tab.goto(new URL("import/", baseURL).href);
      const chooser = tab.waitForEvent("filechooser");
      await tab.getByRole("button", { name: tab === page ? "Choose files" : "Open project" }).click();
      await chooser;
      await tab.context().setOffline(true);
    }
    await page.getByLabel("Reference files", { exact: true }).setInputFiles(first);
    await page.getByRole("button", { name: "Exclude PriorPaper148" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"), page.getByRole("button", { name: "Download project" }).click(),
    ]);
    expect(download.url()).toMatch(/^blob:/);
    const buffer = await readFile(await download.path());
    await second.getByLabel("Project file", { exact: true }).setInputFiles({
      name: "resume677.bibmeded", mimeType: "application/json", buffer,
    });
    await expect(second.getByText("1 in analysis · 1 excluded")).toBeVisible();
    await second.getByLabel("Reference files", { exact: true }).setInputFiles(file(
      "TY  - JOUR\nTI  - Copy\nDO  - 10.1234/ABC\nER  -\nTY  - JOUR\nTI  - LaterPaper562\nER  -"
    ));
    await expect(second.getByText("2 in analysis · 1 excluded")).toBeVisible();
    await expect(second.getByRole("button", { name: "Restore PriorPaper148" })).toBeVisible();
    await second.getByLabel("Show references").selectOption("new");
    await expect(second.getByRole("heading", { name: "LaterPaper562" })).toBeVisible();
    await expect(second.getByRole("heading", { name: review })).toHaveCount(0);
    await second.getByRole("button", { name: "Export 2 references" }).click();
    for (const format of ["RIS", "BibTeX"]) {
      const [clean] = await Promise.all([
        second.waitForEvent("download"), second.getByRole("button", { name: "Download " + format }).click(),
      ]);
      expect(clean.url()).toMatch(/^blob:/);
      const content = await readFile(await clean.path(), "utf8");
      expect(content).toContain(review);
      expect(content).toContain("LaterPaper562");
      expect(content).not.toMatch(/PriorPaper148|private321|Copy/);
    }
    await second.getByRole("button", { name: "Analyze in browser" }).click();
    const [csv] = await Promise.all([
      second.waitForEvent("download"), second.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    const saved = await readFile(await csv.path(), "utf8");
    expect(saved).toContain(review);
    expect(saved).toContain("LaterPaper562");
    expect(saved).not.toContain("PriorPaper148");
    expect(unexpected).toEqual([]);
  } finally {
    await second.close();
  }
});
