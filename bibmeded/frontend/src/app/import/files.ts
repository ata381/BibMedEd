import { parseReferences, type ReferenceFormat } from "@/lib/references";
import { MAX_ENTRIES, MAX_FILES, MAX_INPUT_BYTES, type ProjectSource } from "@/lib/project-types";

const formats = new Map<string, ReferenceFormat>([
  [".nbib", "pubmed"], [".csv", "scopus"], [".txt", "wos"],
  [".ris", "ris"], [".bib", "bibtex"], [".bibtex", "bibtex"],
]);
export const acceptedFiles = [...formats.keys()].join(",");

export async function readFiles(previous: ProjectSource[], files: File[]) {
  if (previous.length + files.length > MAX_FILES) throw new Error("Choose up to 50 files at a time.");
  const bytes = [...previous, ...files].reduce((n, file) => n + file.size, 0);
  if (bytes > MAX_INPUT_BYTES) throw new Error("Choose a smaller batch. The combined size limit is 10 MiB.");
  const batch = [...previous];
  const batchId = (previous.at(-1)?.batchId ?? 0) + 1;
  let entries = previous.reduce((n, file) => n + file.records.length + file.skipped, 0);
  for (const file of files) {
    const format = formats.get(file.name.slice(file.name.lastIndexOf(".")).toLowerCase());
    if (!format) throw new Error("Choose PubMed (.nbib), Scopus (.csv), Web of Science (.txt), RIS (.ris) or BibTeX (.bib or .bibtex) files.");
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

export const sampleStudies = [
  {
    author: "Lee", year: 2023, title: "Feedback in clinical skills training",
    participants: "Medical students", outcome: "Confidence", timing: "Immediately after feedback",
    finding: "32 of 40 felt more confident.",
    before: "Medical students rated their confidence immediately after a simulation with instructor feedback.",
    passage: "Of 40 students, 32 reported greater confidence.",
    after: "Clinical performance was not assessed.",
  },
  {
    author: "Patel and Lee", year: 2024, title: "Peer learning in simulation",
    participants: "Residents", outcome: "Clinical skills", timing: "Four weeks later",
    finding: "Both groups had similar scores.",
    before: "Residents completed a skills assessment four weeks after peer practice in simulation. They rated confidence immediately after practice.",
    passage: "Skills scores were similar between groups.",
    after: "The authors found no clear advantage of peer practice for skills.",
  },
] as const;

// Parse the bundled text synchronously so a file opened immediately after
// choosing the example cannot race a series of asynchronous File reads.
export function exampleSources(): ProjectSource[] {
  const [feedback, peers] = sampleStudies;
  const pubmed = [
    "PMID- 9999999999", "TI  - " + feedback.title, "FAU - Lee, May",
    "DP  - 2023", "JT  - Education Quarterly", "PT  - Journal Article", "OT  - Feedback", "OT  - Simulation",
    "AB  - " + [feedback.before, feedback.passage, feedback.after].join(" "),
    "MH  - *Education, Medical/methods", "AID - 10.1000/example-review [doi]",
  ].join("\n");
  const scopus = [
    "Title,Authors,Year,Source title,Author Keywords,Abstract,DOI,Document Type",
    `"${peers.title}","Patel, Dev; Lee, May",2024,Education Quarterly,Simulation,"${peers.before} ${peers.passage} ${peers.after}",,Article`,
    '"Clinical skills training and feedback","Lee, May",2023,Education Quarterly,Simulation; Feedback,Medical students rated their confidence right after instructor feedback.,10.1000/example-review,Article',
  ].join("\n");
  const wos = [
    "PT J", "TI Teaching with cases", "AF Ortiz, Ana", "PY 2024", "SO Teaching Review",
    "DE Case studies; Feedback", "ID Education, Medical", "DT Article", "TC 3",
    "AB Tutors described the feedback they provided to medical students during case discussions.", "ER", "EF",
  ].join("\n");
  const examples = [
    { name: "example.nbib", format: "pubmed", text: pubmed },
    { name: "example.csv", format: "scopus", text: scopus },
    { name: "example.txt", format: "wos", text: wos },
  ] as const;
  return examples.map(({ name, format, text }, index) => ({
    id: index + 1, batchId: 1, name, format, size: new TextEncoder().encode(text).length,
    ...parseReferences(text, format),
  }));
}
