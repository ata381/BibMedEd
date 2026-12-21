import { expect, test } from "@playwright/test";
import { installMockApi, sampleQueryString } from "./mock-api";

for (const range of [
  { name: "no dates", start: null, end: null, query: "(nursing)", filters: {} },
  {
    name: "only a start date",
    start: "2016-05-01",
    end: null,
    query: '(nursing) AND ("2016/05/01"[PDAT] : "3000/12/31"[PDAT])',
    filters: { year_start: "2016" },
  },
  {
    name: "only an end date",
    start: null,
    end: "2019-08-31",
    query: '(nursing) AND ("1000/01/01"[PDAT] : "2019/08/31"[PDAT])',
    filters: { year_end: "2019" },
  },
]) {
  test(`PubMed preview and request agree with ${range.name}`, async ({ page }) => {
    await installMockApi(page);
    await page.route("**/api/projects/1/search/latest", (route) => route.fulfill({ status: 404 }));
    await page.route("**/api/projects/1", (route) => route.fulfill({
      json: { id: 1, date_range_start: range.start, date_range_end: range.end },
    }));
    await page.goto("/projects/1/search");
    await expect(page.getByLabel("Start year")).toHaveValue(range.start?.slice(0, 4) ?? "");
    await expect(page.getByLabel("End year")).toHaveValue(range.end?.slice(0, 4) ?? "");
    await page.getByLabel("Topic A").fill("nursing");
    await expect(page.getByText(range.query, { exact: true })).toBeVisible();
    const request = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/projects/1/search"));
    await page.getByRole("button", { name: "Execute Search" }).click();
    expect((await request).postDataJSON()).toEqual({
      source: "pubmed", query_string: range.query, max_results: 2000, ...range.filters,
    });
  });
}

test("dates alone and whitespace cannot run a search in either mode", async ({ page }) => {
  const { writeRequests } = await installMockApi(page);
  await page.goto("/projects/1/search");
  const run = page.getByRole("button", { name: "Execute Search" });
  await page.getByLabel("Topic A").fill("  ");
  await page.getByLabel("Topic B").fill("  ");
  await expect(run).toBeDisabled();
  await page.getByRole("button", { name: "Advanced Query (Raw)" }).click();
  const raw = page.getByRole("textbox", { name: "Raw query" });
  await expect(raw).toHaveValue("");
  await raw.fill("  \n ");
  await expect(run).toBeDisabled();
  expect(writeRequests).toEqual([]);
});

test("a new project starts without the previous sample strategy or date limits", async ({ page }) => {
  await installMockApi(page, { sampleSearch: true });
  const project = { id: 2, name: "Nursing", date_range_start: null, date_range_end: null };
  await page.route("**/api/projects", (route) => route.request().method() === "POST"
    ? route.fulfill({ status: 201, json: project }) : route.fallback());
  await page.route("**/api/projects/2", (route) => route.fulfill({ json: project }));
  await page.route("**/api/projects/2/search/latest", (route) => route.fulfill({ status: 404 }));
  await page.goto("/projects/1/search");
  await expect(page.getByRole("textbox", { name: "Raw query" })).toHaveValue(sampleQueryString);
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "Projects", exact: true }).click();
  await page.getByRole("link", { name: "New project" }).first().click();
  await page.getByLabel("Project name").fill(project.name);
  await page.getByRole("button", { name: "Continue to search" }).click();
  await expect(page).toHaveURL(/\/projects\/2\/search$/);
  await expect(page.getByLabel("Topic A")).toHaveValue("");
  await expect(page.getByLabel("Start year")).toHaveValue("");
  await expect(page.getByLabel("End year")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Execute Search" })).toBeDisabled();
});
