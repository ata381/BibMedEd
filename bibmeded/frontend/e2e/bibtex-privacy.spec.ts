import { expect, test } from "@playwright/test";
import { referencesCsv } from "../src/lib/local-analysis";
import { referencesBibtex, referencesRis } from "../src/lib/reference-export";
import { parseReferences } from "../src/lib/references";

const pasted = "@article{private,title={Private title},abstract={Private assessment}}";
const next = "@misc{next,title={Next public study}}";

test("pasted entries in BibTeX notes stay in notes and out of the bibliography", () => {
  for (const note of [
    "NoTe={Reading list\n  " + pasted + "\n}",
    'note="See this:\n' + pasted + '\n"',
    'note="Reading list" # {\n\t' + pasted + "\n}",
  ]) {
    const text = ["@article{a,title={Public study},", note + ",abstract={Public abstract}}", next].join("\n");
    const { records, skipped, warnings } = parseReferences(text, "bibtex");
    expect(skipped).toBe(0);
    expect(warnings).toEqual([]);
    expect(records.map(r => r.title)).toEqual(["Public study", "Next public study"]);
    expect(records[0].abstract).toBe("Public abstract");
    expect(records[0].notes?.[0]).toContain("Private assessment");
    for (const output of [referencesCsv(records), referencesRis(records), referencesBibtex(records)]) {
      expect(output).not.toContain("Private");
    }
  }
});

test("unsupported annotations cannot promote pasted text to a public abstract", () => {
  for (const field of ["annote", "ANNOTATION", "notes"]) {
    const text = ["@misc{a,title={Study}," + field + "={Local", pasted, "}}", next].join("\n");
    const { records, warnings } = parseReferences(text, "bibtex");
    expect(records.map(r => r.title)).toEqual(["Study", "Next public study"]);
    expect(JSON.stringify({ records, warnings })).not.toContain("Private");
    expect(warnings.join(" ")).toMatch(/annotation fields were omitted/);
  }
});

test("recovery preserves ordinary references but fails closed inside an unterminated note", () => {
  const { records, warnings } = parseReferences([
    "@misc{bad,title={Unclosed", next,
    "@misc{a,title={Study},note={Reading list", pasted,
  ].join("\n"), "bibtex");
  expect(records.map(r => r.title)).toEqual(["Next public study"]);
  expect(warnings.join(" ")).toMatch(/malformed BibTeX note/);
  expect(JSON.stringify({ records, warnings })).not.toContain("Private");
});
