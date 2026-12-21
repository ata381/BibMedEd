import { parseReferences } from "@/lib/references";
import { MAX_ENTRIES, MAX_FILES, MAX_INPUT_BYTES, type ProjectSource } from "@/lib/project-types";

export async function readFiles(previous: ProjectSource[], files: File[]) {
  if (previous.length + files.length > MAX_FILES) throw new Error("Choose up to 50 files at a time.");
  const bytes = [...previous, ...files].reduce((n, file) => n + file.size, 0);
  if (bytes > MAX_INPUT_BYTES) throw new Error("Choose a smaller batch. The combined size limit is 10 MiB.");
  const batch = [...previous];
  const batchId = (previous.at(-1)?.batchId ?? 0) + 1;
  let entries = previous.reduce((n, file) => n + file.records.length + file.skipped, 0);
  for (const file of files) {
    const format = /\.ris$/i.test(file.name) ? "ris" : /\.bib(tex)?$/i.test(file.name) ? "bibtex" : null;
    if (!format) throw new Error("Choose RIS (.ris) or BibTeX (.bib or .bibtex) files only.");
    let input: string;
    try {
      input = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      throw new Error("Could not read the file. Check that it is available and saved as UTF-8 text.");
    }
    const result = parseReferences(input, format);
    entries += result.records.length + result.skipped;
    if (entries > MAX_ENTRIES) throw new RangeError("Import up to 10,000 entries at a time.");
    batch.push({ id: batch.length + 1, batchId, format, name: file.name, size: file.size, ...result });
  }
  return batch;
}

export function exampleFiles() {
  const ris = [
    "TY  - JOUR", "TI  - Feedback in clinical skills training", "AU  - Lee, May",
    "PY  - 2023", "JO  - Education Quarterly", "KW  - Feedback", "KW  - Simulation", "DO  - 10.1000/example-review", "ER  -",
    "TY  - JOUR", "TI  - Peer learning in simulation", "AU  - Patel, Dev", "AU  - Lee, May",
    "PY  - 2024", "JO  - Education Quarterly", "KW  - Simulation", "ER  -",
  ].join("\n");
  const bib = [
    "@article{demo, title={Teaching with cases}, author={Ortiz, Ana}, year={2024}, journal={Teaching Review}, keywords={Case studies}, citations={3}}",
    "@article{copy, title={Clinical skills training and feedback}, doi={10.1000/example-review}, author={Lee, May}, year={2023}, journal={Education Quarterly}, abstract={Learners received feedback after simulation.}}",
  ].join("\n");
  return [new File([ris], "synthetic.ris"), new File([bib], "synthetic.bib")];
}
