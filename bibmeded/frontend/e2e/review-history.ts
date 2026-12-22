import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

// Run the same round trip against both Next.js and the static, nested Pages site.
export async function checkReviewHistory(page: Page, isMobile: boolean) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const protectedFromUnload = () => page.evaluate(() =>
    !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  await page.goto("./");
  const home = page.url();
  if (isMobile) await button("Open navigation").click();
  await page.getByRole("link", { name: "Import references", exact: true }).first().click();
  await page.getByLabel("Reference files", { exact: true }).setInputFiles({
    name: "history.ris", mimeType: "text/plain", buffer: Buffer.from("TY  - JOUR\nTI  - Study A\nER  -"),
  });
  await button("Add finding for Study A").click();
  await page.getByLabel("Note or finding").fill("Private finding");
  await button("Save finding").click();
  await button("Evidence matrix").click();
  await button("Edit study for Study A").click();
  await page.getByRole("textbox", { name: "Methods", exact: true }).fill("Private method");
  await button("Save study").click();
  await expect(page.getByRole("table")).toContainText("Private method");
  await page.goBack();
  await expect(page).toHaveURL(home);
  await expect.poll(protectedFromUnload).toBe(true);
  await page.goForward();
  await expect(page.getByRole("table")).toContainText("Private method");
  await expect(page.getByRole("table")).toContainText("Private finding");
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, history.state]));
  expect(stored).not.toMatch(/Private (finding|method)/);
  const [file] = await Promise.all([page.waitForEvent("download"), button("Download project").click()]);
  const review = JSON.parse(await readFile(await file.path(), "utf8"));
  expect(review.findings[0]).toMatchObject({ recordId: "1.1", text: "Private finding" });
  expect(review.studies[0]).toMatchObject({ recordId: "1.1", methods: "Private method" });
  await expect.poll(protectedFromUnload).toBe(true);
  await button("I saved the file").click();
  await expect.poll(protectedFromUnload).toBe(false);
  await button("Edit study for Study A").click();
  await page.getByRole("textbox", { name: "Methods", exact: true }).fill("Updated method");
  await button("Save study").click();
  await expect.poll(protectedFromUnload).toBe(true);
}
