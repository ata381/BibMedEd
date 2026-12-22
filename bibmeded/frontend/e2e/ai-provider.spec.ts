import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { browserAvailability, extractInBrowser } from "../src/lib/ai-provider";

const abstract = "Twenty residents completed the assessment.";
const candidates = { suggestions: [{ field: "population", value: "20 residents", passage: "Twenty residents" }] };
const originalFetch = globalThis.fetch;

function installModel(model: object) {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { LanguageModel: model } });
}

test.afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  globalThis.fetch = originalFetch;
});

test("availability is passive and downloading needs explicit permission", async () => {
  const { signal } = new AbortController();
  expect(await browserAvailability()).toBe("unavailable");
  installModel({ availability() { throw new Error("blocked"); }, create() {} });
  expect(await browserAvailability()).toBe("unavailable");
  let sessions = 0;
  installModel({
    availability: () => "downloadable",
    create() {
      sessions++;
      return { prompt: () => JSON.stringify(candidates), destroy() {} };
    },
  });
  expect(await browserAvailability()).toBe("downloadable");
  await expect(extractInBrowser(abstract, signal)).rejects.toThrow("download");
  expect(sessions).toBe(0);
  expect(await extractInBrowser(abstract, signal, true)).toEqual(candidates);
  expect(sessions).toBe(1);
});

test("abort stops a pending availability check and disposes a session created too late", async () => {
  const reason = new DOMException("Deadline", "TimeoutError");
  const blocked = new AbortController();
  let releaseCheck!: (state: string) => void;
  let created = 0;
  installModel({
    availability: () => new Promise(resolve => { releaseCheck = resolve; }),
    create() { created++; },
  });
  const first = extractInBrowser(abstract, blocked.signal);
  blocked.abort(reason);
  await expect(first).rejects.toBe(reason);
  releaseCheck("available");

  const pending = new AbortController();
  const destroyed: string[] = [];
  let releaseSession!: (session: object) => void;
  installModel({
    availability: () => "available",
    create: () => new Promise(resolve => {
      created++;
      releaseSession = resolve;
      pending.abort(reason);
    }),
  });
  await expect(extractInBrowser(abstract, pending.signal)).rejects.toBe(reason);
  releaseSession({ destroy() { destroyed.push("released"); } });
  await Promise.resolve();
  expect(destroyed).toEqual(["released"]);
  expect(created).toBe(1);
});

test("local extraction isolates each abstract and releases every session including cancellation", async () => {
  const controller = new AbortController();
  const { signal } = controller;
  const prompts: string[] = [];
  let released = 0;
  let sessions = 0;
  installModel({
    availability: () => "available",
    create(options: { signal: AbortSignal }) {
      expect(options.signal).toBe(signal);
      sessions++;
      return {
        prompt(input: string, opts: { signal: AbortSignal; responseConstraint: object }) {
          expect(opts.signal).toBe(signal);
          expect(opts.responseConstraint).toMatchObject({ required: ["suggestions"] });
          prompts.push(JSON.parse(input).abstract);
          if (sessions === 2) return "malformed private response";
          if (sessions === 3) controller.abort();
          return JSON.stringify(candidates);
        },
        destroy() { released++; },
      };
    },
  });
  expect(await extractInBrowser(abstract, signal)).toEqual(candidates);
  await expect(extractInBrowser("Other text", signal)).rejects.toThrow("invalid");
  await expect(extractInBrowser("Cancel", signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(extractInBrowser("Already cancelled", signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(prompts).toEqual([abstract, "Other text", "Cancel"]);
  expect(released).toBe(3);
});

// Each build freezes its own public flags. Restore the worker's module and
// environment after loading each variant so other specifications are unaffected.
function serverAdapter(flag: string, demo = "") {
  const load = createRequire(__filename);
  const id = load.resolve("../src/lib/ai-provider.ts");
  const cached = load.cache[id];
  const env = process.env;
  try {
    process.env = { ...env, NEXT_PUBLIC_AI_EXTRACTION: flag, NEXT_PUBLIC_PAGES_DEMO_PATH: demo };
    delete load.cache[id];
    return load(id) as typeof import("../src/lib/ai-provider");
  } finally {
    process.env = env;
    load.cache[id] = cached;
  }
}

test("server extraction requires an enabled non-Pages build and sends only the selected source", async () => {
  const { signal } = new AbortController();
  const requests: { url: unknown; options?: RequestInit }[] = [];
  const response = { recordId: "1.1", ...candidates };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return Response.json(response);
  };
  for (const disabled of [serverAdapter(""), serverAdapter("true", "/demo")]) {
    await expect(disabled.extractOnServer("1.1", abstract, signal)).rejects.toThrow("disabled");
  }
  const { extractOnServer } = serverAdapter("true");
  await expect(extractOnServer("1.1", "", signal)).rejects.toThrow("abstract");
  await expect(extractOnServer("1.1", "x".repeat(100_001), signal)).rejects.toThrow("abstract");
  await expect(extractOnServer("outside", abstract, signal)).rejects.toThrow("source");
  expect(requests).toHaveLength(0);
  expect(await extractOnServer("1.1", abstract, signal)).toEqual(response);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    url: "/api/extractions",
    options: { method: "POST", mode: "same-origin", redirect: "error", cache: "no-store" },
  });
  expect(requests[0].options?.signal).toBe(signal);
  expect(JSON.parse(String(requests[0].options?.body))).toEqual({ recordId: "1.1", abstract });
});

test("server extraction rejects mismatches, bad payloads and private error bodies", async () => {
  const { extractOnServer } = serverAdapter("true");
  const { signal } = new AbortController();
  for (const response of [
    Response.json({ recordId: "2.1", ...candidates }),
    Response.json({ recordId: "1.1", suggestions: {} }),
    Response.json({ recordId: "1.1", ...candidates, excess: "x".repeat(131072) }),
    new Response("private response"),
  ]) {
    globalThis.fetch = async () => response;
    await expect(extractOnServer("1.1", abstract, signal)).rejects.toThrow("invalid");
  }
  for (const [status, message] of [
    [401, "do not have access"], [403, "do not have access"], [404, "unavailable on this server"],
    [422, "model’s length limit"], [429, "limit was reached"], [504, "timed out"],
  ] as const) {
    globalThis.fetch = async () => new Response("private response", { status });
    const request = extractOnServer("1.1", abstract, signal);
    await expect(request).rejects.toThrow(message);
    await expect(request).rejects.not.toThrow("private response");
  }
});
