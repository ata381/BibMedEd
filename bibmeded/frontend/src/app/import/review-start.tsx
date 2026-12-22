import { useState } from "react";
import { Button, Icon } from "@/components/ui";
import { sampleStudies } from "./files";

type Props = {
  reading: boolean;
  dragging: boolean;
  chooseFiles: () => void;
  practice: () => void;
};

function SampleMatrix() {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <table aria-label="Sample evidence matrix" className="w-full table-fixed text-left text-sm leading-snug [overflow-wrap:anywhere]">
      <thead className="rule-b text-on-surface-muted">
        <tr>
          <th className="w-[30%] pb-3 pr-2 font-semibold" scope="col">Paper</th>
          <th className="w-[31%] pb-3 pr-2 font-semibold" scope="col">Outcome</th>
          <th className="pb-3 font-semibold" scope="col">Finding</th>
        </tr>
      </thead>
      {sampleStudies.map((paper, i) => {
        const open = selected === i;
        const id = "sample-passage-" + i;
        return (
          <tbody key={paper.title} className="rule-b">
            <tr className="align-top">
              <th scope="row" className="py-4 pr-2 font-semibold sm:pr-4">
                {paper.author}, {paper.year}
                <span className="mt-1 block text-xs font-normal text-on-surface-muted sm:text-sm">{paper.participants}</span>
              </th>
              <td className="py-4 pr-2 sm:pr-4">
                <span className="font-semibold">{paper.outcome}</span>
                <span className="mt-1 block text-xs text-on-surface-muted sm:text-sm">{paper.timing}</span>
              </td>
              <td className="pb-2 pt-4">
                {paper.finding}
                <button type="button" className="mt-0.5 flex min-h-9 items-center gap-1 text-left text-xs font-semibold text-primary hover:underline sm:text-sm"
                  aria-expanded={open} aria-controls={id} onClick={() => setSelected(open ? null : i)}>
                  <Icon name="chevronRight" size={14} className={open ? "rotate-90" : ""} />
                  <span>View passage<span className="sr-only"> from {paper.author}, {paper.year}</span></span>
                </button>
              </td>
            </tr>
            <tr id={id} hidden={!open}>
              <td colSpan={3} className="pb-4">
                <div className="border-l-2 border-primary pl-3">
                  <p className="mb-1 text-xs font-semibold text-on-surface-muted">{paper.title} · Abstract</p>
                  <blockquote className="font-display text-lg leading-snug">
                    {paper.before} <mark className="bg-warning-container text-on-surface">{paper.passage}</mark> {paper.after}
                  </blockquote>
                </div>
              </td>
            </tr>
          </tbody>
        );
      })}
    </table>
  );
}

export function ReviewStart({ reading, dragging, chooseFiles, practice }: Props) {
  return (
    <div className="grid min-w-0 items-start gap-5 pt-2 [overflow-wrap:anywhere] sm:gap-8 @min-[56rem]:grid-cols-[minmax(20rem,0.82fr)_minmax(0,1.35fr)] @min-[56rem]:gap-12">
      <section className="min-w-0" aria-label="Choose reference files">
        <div className={`rounded-xl border-2 border-dashed px-4 pb-2 pt-4 sm:p-7 ${dragging ? "border-primary bg-primary-container" : "border-outline bg-surface-raised"}`}>
          <h2 className="text-2xl leading-tight sm:text-3xl">Import references</h2>
          <p className="mt-2 text-sm leading-relaxed text-on-surface-muted">Choose or drop files from PubMed, Scopus, Web of Science or your reference manager.</p>
          <Button className="mt-4 max-w-full whitespace-normal! bg-primary! text-on-primary! hover:bg-primary-hover!" leadingIcon="folder"
            disabled={reading} onClick={chooseFiles}>Choose files</Button>
          <p className="mt-3 text-xs leading-relaxed text-on-surface-muted">.nbib · .csv · .txt · .ris · .bib · .bibtex</p>
          <details className="mt-1 text-sm sm:mt-3">
            <summary className="cursor-pointer py-1.5 font-semibold text-primary">How do I get reference files?</summary>
            <ul className="mt-2 space-y-3 leading-relaxed text-on-surface-muted">
              <li><strong>PubMed</strong> — Select results and choose Send to → Citation manager → Create file.</li>
              <li><strong>Scopus</strong> — Export CSV with English headings. Include Title, Source title, DOI and Cited by.</li>
              <li><strong>Web of Science</strong> — Export a Plain Text File and choose Full Record.</li>
              <li><strong>Reference managers</strong> — Export RIS or BibTeX. Include abstracts and keywords when available.</li>
              <li>Use UTF-8 files. A review can hold up to 50 files, 10 MiB and 10,000 entries in total.</li>
            </ul>
          </details>
        </div>
        <p className="mt-3 flex items-start gap-2 text-sm text-on-surface-muted sm:mt-4">
          <Icon name="shield" size={16} className="mt-0.5 shrink-0 text-primary" />
          Download your project before leaving this tab. Open the .bibmeded file here to resume.
        </p>
      </section>
      <section className="min-w-0 border-t-2 border-primary pt-4" aria-label="Fictional example">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-5">
          <h2 className="text-[1.35rem] leading-tight sm:text-3xl">Sample evidence matrix</h2>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-container px-2 py-1 text-xs font-semibold text-on-primary-container">
            <Icon name="flask" size={15} /> <span>Fictional<span className="hidden sm:inline"> data</span></span>
          </span>
        </div>
        <SampleMatrix />
        <div className="mt-4 flex flex-wrap items-center gap-3 sm:mt-5 sm:gap-4">
          <Button variant="outline" className="max-w-full whitespace-normal!" trailingIcon="arrowRight" disabled={reading} onClick={practice}>Try an example</Button>
          <p className="min-w-0 flex-[1_1_15rem] text-sm text-on-surface-muted">Practice with these two papers and a third fictional study. Your review stays separate.</p>
        </div>
      </section>
    </div>
  );
}
