import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { installMockApi } from "./mock-api";

const first = "Eight students recalled all steps.";
const second = "Five tutors joined the workshop.";
const file = {
  name: "private-name.ris", mimeType: "text/plain", buffer: Buffer.from([
    "TY  - JOUR", "TI  - Study one", "DO  - 10.1000/a", "N1  - Private assessment", "ER  -",
    "TY  - JOUR", "TI  - Copy of one", "DO  - 10.1000/a", "AB  - " + first, "ER  -",
    "TY  - JOUR", "TI  - Study two", "AB  - " + second, "ER  -",
    "TY  - JOUR", "TI  - Missing abstract", "ER  -",
  ].join("\n")),
};

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), button(page, name).click()]);
  return readFile(await file.path(), "utf8");
}

async function start(page: Page, sample = false) {
  await installMockApi(page, { readOnly: true });
  await page.goto("/import");
  if (sample) await button(page, "Try an example").click();
  else await page.getByLabel("Reference files", { exact: true }).setInputFiles(file);
  await button(page, "Evidence matrix").click();
  await button(page, "AI extraction").click();
}

test("edit, reject and approve independently, then persist only the approved evidence", async ({ page }) => {
  await start(page, true);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("prewritten suggestions");
  await button(page, "Review example").click();
  await expect(dialog.locator("mark")).toHaveText("rated their confidence");
  await button(page, "Approve").click();
  await button(page, "Reject").click();
  await dialog.getByLabel("Suggested outcome").fill("Self-reported confidence after simulation");
  await button(page, "Approve edit").click();
  await expect(dialog.locator("mark")).toHaveText("Of 40 students, 32 reported greater confidence.");
  await button(page, "Approve").click();
  await dialog.getByLabel("Choose paper to review").selectOption({ index: 0 });
  await dialog.getByLabel("Suggested methods").fill("A changed value needs a new decision");
  await expect(button(page, "Save approved (2)")).toBeEnabled();
  await button(page, "Save approved (2)").click();
  await button(page, "Save approved only").click();
  await expect(dialog).toHaveCount(0);
  const raw = await download(page, "Download project");
  const project = JSON.parse(raw);
  expect(project.studies).toEqual([{
    recordId: "1.1", outcome: "Self-reported confidence after simulation",
    support: { outcome: expect.objectContaining({ origin: "example", edited: true }) },
  }]);
  expect(project.findings).toHaveLength(1);
  expect(project.findings[0]).toMatchObject({ location: "Abstract", recordId: "1.1", support: { origin: "example" } });
  expect(raw).not.toContain("A changed value needs a new decision");
  await page.reload();
  await page.getByLabel("Project file", { exact: true }).setInputFiles({
    name: "review.bibmeded", mimeType: "application/json", buffer: Buffer.from(raw),
  });
  await button(page, "Evidence matrix").click();
  const csv = await download(page, "Export evidence CSV");
  expect(csv).toContain("Example · Edited");
  expect(csv).toContain("Of 40 students, 32 reported greater confidence.");
  expect(csv).not.toContain("Self-reported confidence rating");
  await button(page, "AI extraction").click();
  await button(page, "Review example").click();
  await expect(dialog.getByRole("button", { name: /Outcome/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /Finding/ })).toHaveCount(0);
});

test("review two measures, study status and the conclusion independently of results", async ({ page }) => {
  await start(page, true);
  const dialog = page.getByRole("dialog");
  await button(page, "Review example").click();
  await dialog.getByLabel("Choose paper to review").selectOption({ index: 1 });
  await expect(dialog.getByLabel("Suggested study status")).toHaveValue("Results reported");
  await button(page, "Approve").click();
  for (const label of [/Outcome 1/, /Outcome 2/, /Authors’ conclusion/]) {
    await dialog.getByRole("button", { name: label }).click();
    await button(page, "Approve").click();
  }
  await button(page, "Save approved (4)").click();
  await button(page, "Save approved only").click();
  const project = JSON.parse(await download(page, "Download project"));
  expect(project.studies[0]).toMatchObject({
    status: "reported", outcome: "Performance four weeks after peer practice",
    extraOutcomes: [{ text: "Confidence immediately after practice", support: { origin: "example" } }],
    conclusion: expect.stringContaining("no clear advantage"),
  });
  expect(project.findings).toEqual([]);
  await expect(page.getByRole("table")).toContainText("Results reported");
  const csv = await download(page, "Export evidence CSV");
  expect(csv).toContain("no clear advantage");
  expect(csv).toContain("Outcome 2");
});

test("canceling a staged approval leaves the project untouched and returns keyboard focus", async ({ page }) => {
  await start(page, true);
  await button(page, "Review example").click();
  await button(page, "Approve").click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toContainText("Discard this review?");
  await button(page, "Continue review").click();
  await expect(button(page, "Save approved (1)")).toBeEnabled();
  await page.keyboard.press("Escape");
  await button(page, "Discard review").click();
  await expect(button(page, "AI extraction")).toBeFocused();
  expect(JSON.parse(await download(page, "Download project"))).toMatchObject({ studies: [], findings: [] });
});

test("an unavailable model leaves manual editing available and never sends text", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "LanguageModel", { value: undefined }));
  const posted: string[] = [];
  page.on("request", r => { if (r.method() === "POST") posted.push(r.url()); });
  await start(page);
  await expect(page.getByRole("dialog")).toContainText("On-device AI is unavailable");
  await expect(button(page, "Extract on device")).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /Missing abstract/ })).toBeDisabled();
  await button(page, "Cancel").click();
  await page.getByRole("button", { name: /Edit study for Study two/ }).click();
  await page.getByLabel("Methods", { exact: true }).fill("Manual method");
  await button(page, "Save study").click();
  await expect(page.getByRole("table")).toContainText("Manual method");
  expect(posted).toEqual([]);
});

test("download consent, selection and source checks protect private notes and alternate copies", async ({ page }) => {
  const calls: string[] = [];
  await page.exposeFunction("recordPrompt", (p: string) => calls.push(p));
  await page.addInitScript(() => {
    Object.defineProperty(window, "LanguageModel", { value: {
      availability: async () => "downloadable",
      create: async () => ({
        prompt: async (p: string) => {
          await (window as unknown as { recordPrompt(p: string): Promise<void> }).recordPrompt(p);
          return JSON.stringify({ suggestions: [
            { field: "methods", value: "Fictional method", passage: "A randomized study" },
            { field: "finding", value: "Eight students recalled all steps.", passage: "Eight students recalled all steps." },
          ] });
        }, destroy() {},
      }),
    } });
  });
  await start(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Alternate source 1.2");
  await dialog.getByRole("checkbox", { name: /Study two/ }).uncheck();
  await expect(button(page, "Extract on device")).toBeDisabled();
  expect(calls).toEqual([]);
  await dialog.getByRole("checkbox", { name: /Allow the browser/ }).check();
  await button(page, "Extract on device").click();
  await expect(dialog.locator("mark")).toHaveText(first);
  expect(calls).toEqual([JSON.stringify({ abstract: first })]);
  await expect(dialog).toContainText("1 skipped");
  await button(page, "Approve").click();
  await button(page, "Save approved (1)").click();
  const project = JSON.parse(await download(page, "Download project"));
  expect(project.studies).toEqual([]);
  expect(project.findings[0]).toMatchObject({ recordId: "1.2", support: { origin: "browser" } });
  const csv = await download(page, "Export evidence CSV");
  expect(csv).toContain(first);
  expect(csv).not.toMatch(/Fictional method|Private assessment|private-name/);
});

test("a timed-out browser check allows retry and a later timeout keeps the first paper", async ({ page }) => {
  await page.addInitScript(() => {
    let checks = 0;
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = ms => timeout(ms === 8_000 || ms === 90_000 ? 150 : ms);
    Object.defineProperty(window, "LanguageModel", { value: {
      availability: async () => {
        checks++;
        if (checks === 1 || checks === 4) {
          await new Promise<void>(resolve => window.addEventListener("late-check", () => resolve(), { once: true }));
          return "unavailable";
        }
        return "available";
      },
      create: async () => ({
        prompt: async (p: string) => JSON.stringify({
          suggestions: [{ field: "population", value: "Eight students", passage: JSON.parse(p).abstract }],
        }),
        destroy() {},
      }),
    } });
  });
  await start(page);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("browser model check timed out");
  await expect(button(page, "Extract on device")).toBeDisabled();
  await button(page, "Check again").click();
  await expect(button(page, "Extract on device")).toBeEnabled();
  await page.evaluate(() => { window.dispatchEvent(new Event("late-check")); });
  await button(page, "Extract on device").click();
  await dialog.getByText(/Extraction notes/).click();
  await expect(dialog).toContainText("Paper 02 · Extraction timed out.");
  await page.evaluate(() => { window.dispatchEvent(new Event("late-check")); });
  await expect(dialog.locator("mark")).toHaveText(first);
  await button(page, "Approve").click();
  await button(page, "Save approved (1)").click();
  const project = JSON.parse(await download(page, "Download project"));
  expect(project.studies).toEqual([expect.objectContaining({ recordId: "1.2", population: "Eight students" })]);
});

test("stopping an extraction keeps completed papers and ignores a late response", async ({ page }) => {
  await page.addInitScript(() => {
    let calls = 0;
    Object.defineProperty(window, "LanguageModel", { value: {
      availability: async () => "available",
      create: async () => ({
        prompt: async (p: string) => {
          if (++calls === 2) await new Promise<void>(resolve => { window.addEventListener("finish", () => resolve()); });
          return JSON.stringify({ suggestions: [{ field: "population", value: calls === 1 ? "Eight students" : "Five tutors", passage: JSON.parse(p).abstract }] });
        }, destroy() {},
      }),
    } });
  });
  await start(page);
  await button(page, "Extract on device").click();
  await expect(page.getByRole("dialog")).toContainText("Paper 2 of 2");
  await button(page, "Stop extraction").click();
  await page.evaluate(() => { window.dispatchEvent(new Event("finish")); });
  await expect(page.getByRole("dialog").locator("mark")).toHaveText(first);
  await button(page, "Approve").click();
  await button(page, "Save approved (1)").click();
  const project = JSON.parse(await download(page, "Download project"));
  expect(project.studies).toHaveLength(1);
  expect(project.studies[0].population).toBe("Eight students");
});

test("a failed request and a retry with no evidence do not populate the table", async ({ page }) => {
  await page.addInitScript(() => {
    let failed = false;
    Object.defineProperty(window, "LanguageModel", { value: {
      availability: async () => "available",
      create: async () => ({
        prompt() {
          if (!failed) { failed = true; throw new Error("sensitive provider text"); }
          return '{"suggestions":[]}';
        }, destroy() {},
      }),
    } });
  });
  await start(page);
  await button(page, "Extract on device").click();
  const alert = page.getByRole("dialog").getByRole("alert");
  await expect(alert).toContainText("Extraction failed");
  await expect(alert).not.toContainText("sensitive provider text");
  await button(page, "Extract on device").click();
  await expect(alert).toContainText("No suggestions with supporting passages");
  await button(page, "Cancel").click();
  expect(JSON.parse(await download(page, "Download project"))).toMatchObject({ studies: [], findings: [] });
});

test("the server option needs fresh consent and only processes selected included abstracts", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_AI_EXTRACTION !== "true", "Build with the optional server extraction flag");
  await installMockApi(page);
  const requests: unknown[] = [];
  await page.route("**/api/extractions", route => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) return route.fulfill({ status: 403, body: "Private error data" });
    return route.fulfill({ json: {
      recordId: "1.2", suggestions: [{ field: "population", value: "Eight students", passage: first }],
    } });
  });
  await page.goto("/import");
  await page.getByLabel("Reference files", { exact: true }).setInputFiles(file);
  await page.getByRole("button", { name: /Exclude Study two/ }).click();
  await button(page, "Evidence matrix").click();
  await button(page, "AI extraction").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).not.toContainText("Study two");
  await dialog.getByLabel("Process abstracts").selectOption("server");
  await expect(dialog).toContainText("Only the abstract goes to the model on that server.");
  const consent = dialog.getByRole("checkbox", { name: /Allow the selected abstracts/ });
  await consent.check();
  await button(page, "Clear selection").click();
  await button(page, "Select available").click();
  await expect(consent).not.toBeChecked();
  await expect(button(page, "Send and extract")).toBeDisabled();
  expect(requests).toEqual([]);
  await consent.check();
  await button(page, "Send and extract").click();
  await expect(dialog.getByRole("alert")).toContainText("do not have access");
  await expect(dialog.getByRole("alert")).not.toContainText("Private error data");
  await button(page, "Send and extract").click();
  await expect(dialog.locator("mark")).toHaveText(first);
  await button(page, "Approve").click();
  await button(page, "Save approved (1)").click();
  expect(requests).toEqual(Array(2).fill({ recordId: "1.2", abstract: first }));
  const project = JSON.parse(await download(page, "Download project"));
  expect(project.studies[0]).toMatchObject({ recordId: "1.2", support: { population: { origin: "server" } } });
});
