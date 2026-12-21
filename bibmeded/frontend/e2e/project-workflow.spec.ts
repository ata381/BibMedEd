import { expect, test } from "@playwright/test";
import { installMockApi } from "./mock-api";

test("a new project uses its exact PubMed dates without a previous query", async ({ page }) => {
  await installMockApi(page);
  await page.route("**/api/projects/1/search/latest", (route) => route.fulfill({ status: 404 }));
  await page.route("**/api/projects/1", (route) => route.fulfill({
    json: { id: 1, date_range_start: "2010-03-15", date_range_end: "2019-08-31" },
  }));
  await page.goto("/projects/1/search");
  const run = page.getByRole("button", { name: "Execute Search" });
  await expect(run).toBeDisabled();
  await page.getByLabel("Topic A").fill("nursing");
  await expect(page.getByText(/2010\/03\/15.*2019\/08\/31/)).toBeVisible();
  await page.getByText("OpenAlex", { exact: true }).click();
  await expect(page.getByText(/uses whole years/)).toBeVisible();
  await page.getByLabel("Start year").fill("2020");
  await expect(run).toBeDisabled();
  await page.getByLabel("Start year").fill("2010");
  await page.getByText("PubMed", { exact: true }).click();
  const request = page.waitForRequest("**/api/projects/1/search");
  await run.click();
  expect((await request).postDataJSON()).toMatchObject({
    query_string: '(nursing) AND ("2010/03/15"[PDAT] : "2019/08/31"[PDAT])', year_start: "2010", year_end: "2019",
  });
});

test("blank optional dates are omitted on creation", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/projects/new");
  await page.getByLabel("Project name").fill("Nursing");
  await page.getByLabel("Date range start").fill("2010-01-01");
  const request = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/projects"));
  await page.getByRole("button", { name: "Continue to search" }).click();
  expect((await request).postDataJSON()).toEqual({ name: "Nursing", date_range_start: "2010-01-01" });
});

test("reviewers can inspect a paper, confirm inclusion and resume the queue", async ({ page }) => {
  await installMockApi(page);
  await page.goto("/projects/1/results");
  const counts = page.getByRole("region", { name: "PRISMA screening counts" });
  await expect(counts).toContainText("4");
  const first = page.getByRole("article", { name: /Simulation-based/ });
  await expect(first.getByRole("link", { name: /DOI/ })).toHaveAttribute("href", "https://doi.org/10.0000/sample.001");
  await first.locator("summary").press("Enter");
  await expect(first.getByText("Synthetic demonstration record.")).toBeVisible();
  await first.getByRole("button", { name: /^Include / }).press("Enter");
  await expect(page.getByText("1 of 3 reviewed")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Learning analytics/ })).toBeFocused();
  await page.reload();
  await page.getByRole("button", { name: "Resume screening" }).click();
  await expect(page.getByText("2 matching records")).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect(counts).toContainText("4");
  await page.getByRole("combobox", { name: "Decision" }).selectOption("included");
  await expect(first).toBeVisible();
  await first.getByRole("button", { name: /Mark undecided/ }).click();
  await expect(page.getByText("0 of 3 reviewed")).toBeVisible();
  await expect(page.getByText("No publications match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByRole("searchbox").fill("garcia");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(first).toBeVisible();
});

test("unknown citations stay distinct from zero and a failed confirmation can be retried", async ({ page }) => {
  await installMockApi(page);
  await page.route("**/publications/2/screening", (route) => route.fulfill({ status: 503 }));
  await page.goto("/projects/1/results");
  const paper = page.getByRole("article", { name: /Learning analytics/ });
  await expect(paper.getByText("Unknown", { exact: true })).toBeVisible();
  await expect(paper.getByRole("link", { name: /PMID/ })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/123456/");
  await expect(page.getByRole("article", { name: /pilot curriculum/ }).getByText("0", { exact: true })).toBeVisible();
  const include = paper.getByRole("button", { name: /^Include / });
  await include.click();
  await expect(page.getByText(/Failed to update publication/)).toBeVisible();
  await expect(include).toBeFocused();
  await expect(page.getByText("0 of 3 reviewed")).toBeVisible();
});
