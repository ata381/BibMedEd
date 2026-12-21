import { expect, test } from "@playwright/test";
import { installMockApi } from "./mock-api";

test("saved file imports preserve source labels without implying a database search", async ({ page }) => {
  const { writeRequests } = await installMockApi(page);
  await page.route("**/api/projects/1/search/latest", (route) => route.fulfill({
    json: { query_id: 1, status: "completed", database: "import", query_string: "", result_count: 2 },
  }));
  await page.route("**/api/projects/1/publications?*", (route) => route.fulfill({
    json: {
      total: 2, matching_count: 2, reviewed_count: 0, excluded_count: 0,
      items: ["ris", "bibtex"].map((source, i) => ({
        id: i + 1, title: "Imported work " + i, source_database: source, publication_type: null,
        authors: [], excluded: false, reviewed: false, citation_count: null,
      })),
    },
  }));
  await page.route("**/api/projects/1/export/prisma/counts", (route) => route.fulfill({
    json: { identified: 2, duplicates: 0, other_removed: 0, included: 2, incomplete: false, capped: false },
  }));
  await page.goto("/projects/1/results");
  await expect(page.getByText("RIS import", { exact: true })).toBeVisible();
  await expect(page.getByText("BibTeX import", { exact: true })).toBeVisible();
  await expect(page.getByText("Article", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "PRISMA screening counts" })).toContainText("across all project sources");

  await page.goto("/projects/1/search");
  await expect(page.getByText(/This project started with a file import/)).toBeVisible();
  await expect(page.getByLabel("Topic A")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Execute Search" })).toBeDisabled();
  await page.goto("/projects/1/export");
  await page.getByRole("tab", { name: "Reporting" }).click();
  await expect(page.getByText(/add the original database names/)).toBeVisible();
  expect(writeRequests).toEqual([]);
});
