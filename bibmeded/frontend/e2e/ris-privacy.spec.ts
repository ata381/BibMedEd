import { expect, test } from "@playwright/test";
import { installMockApi } from "./mock-api";

test("folded RIS notes never reach the model or the server import", async ({ page }) => {
  await installMockApi(page);
  const prompts: string[] = [];
  const posts: string[] = [];
  await page.route("**/api/projects/import", route => {
    posts.push(route.request().postData() ?? "");
    return route.fulfill({ status: 201, json: { id: 1 } });
  });
  await page.exposeFunction("recordPrompt", (prompt: string) => prompts.push(prompt));
  await page.addInitScript(() => {
    Object.defineProperty(window, "LanguageModel", { value: {
      availability: async () => "available",
      create: async () => ({
        prompt: async (prompt: string) => {
          await (window as unknown as { recordPrompt(p: string): Promise<void> }).recordPrompt(prompt);
          return JSON.stringify({ suggestions: [] });
        },
        destroy() {},
      }),
    } });
  });
  await page.goto("/import");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const abstract = "Eight students completed the survey.";
  await page.getByLabel("Reference files", { exact: true }).setInputFiles({
    name: "review.ris", mimeType: "text/plain", buffer: Buffer.from([
      "TY  - JOUR", "TI  - Study", "N1  - Private notes", "      AB  - Private eligibility concerns",
      "      AU  - Private reviewer", "      KW  - Private assessment", "AB  - " + abstract, "ER  -",
      "TY  - JOUR", "TI  - Missing abstract", "N1  - Private notes", "", "      AB  - Private details", "ER  -",
    ].join("\n")),
  });
  await expect(page.getByText(/indented RIS tags.*review/i)).toBeVisible();
  await button("Evidence matrix").click();
  await button("AI extraction").click();
  await expect(page.getByRole("checkbox", { name: /Missing abstract/ })).toBeDisabled();
  await button("Extract on device").click();
  await expect(page.getByRole("dialog")).toContainText("No suggestions to review");
  expect(prompts).toEqual([JSON.stringify({ abstract })]);
  await button("Cancel").click();
  await button("Create server project").click();
  await page.getByLabel("Project name").fill("Test review");
  await button("Send and save").click();
  await expect(page).toHaveURL(/projects\/1\/results/);
  expect(posts).toHaveLength(1);
  expect(posts[0]).not.toMatch(/private|notes/i);
  expect(JSON.parse(posts[0]).records).toMatchObject([
    { title: "Study", abstract, authors: [], keywords: [] },
    { title: "Missing abstract", abstract: null },
  ]);
});
