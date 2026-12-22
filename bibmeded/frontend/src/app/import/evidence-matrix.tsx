import { useState } from "react";
import { Button, Icon } from "@/components/ui";
import { columns, evidenceCsv, hasPassages, statusLabels, studyOutcomes, type EvidenceRow } from "@/lib/evidence";
import { normalizeDoi, normalizePmid } from "@/lib/references";
import { AddFinding, Findings, SourcePassage, studyFlags, type Edit } from "./research-notes";
import { download } from "./download";

export function Citation({ row, example }: { row: EvidenceRow; example: boolean }) {
  const { authors, journal, year, doi, pmid } = row.group.record;
  const linkClass = "min-h-6 min-w-6 max-w-full leading-6 text-primary underline";
  return (
    <div className="mt-1 text-sm font-normal text-on-surface-muted [overflow-wrap:anywhere]">
      <p>{authors.length ? authors.join(" · ") : "Authors unavailable"}{journal && <> · <i>{journal}</i></>} · {year ?? "Undated"}</p>
      {(doi || pmid) && <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {doi && (example || normalizeDoi(doi) !== doi ? <span>DOI {doi}</span> :
          <a className={linkClass} href={"https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/")} target="_blank" rel="noreferrer">DOI {doi}</a>)}
        {pmid && (example || normalizePmid(pmid) !== pmid ? <span>PMID {pmid}</span> :
          <a className={linkClass} href={"https://pubmed.ncbi.nlm.nih.gov/" + pmid + "/"} target="_blank" rel="noreferrer">PMID {pmid}</a>)}
      </p>}
    </div>
  );
}

export function EvidenceMatrix({ rows, matches, edit, example, blocked, toolbar }: {
  rows: EvidenceRow[];
  matches: EvidenceRow[];
  edit: Edit;
  example: boolean;
  blocked: boolean;
  toolbar?: React.ReactNode;
}) {
  const [message, setMessage] = useState("");
  function exportRows() {
    try {
      download("bibmeded-evidence.csv", "text/csv", evidenceCsv(matches));
      setMessage("Evidence download started for " + matches.length + (matches.length === 1 ? " paper." : " papers."));
    } catch {
      setMessage("Unable to prepare the CSV. Your entries are still in this tab. Try a smaller selection.");
    }
  }

  return (
    <>
      <div className="my-3 flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0 flex-[1_1_21rem] text-sm text-on-surface-muted">
          CSV includes {matches.length} matching {matches.length === 1 ? "paper" : "papers"}{matches.some(hasPassages) && " and linked passages"}. Imported notes stay in the project.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          <Button variant="outline" leadingIcon="download" disabled={blocked || !matches.length} onClick={exportRows}>Export evidence CSV</Button>
        </div>
      </div>
      {message && <p role="status" className="mb-3 text-sm text-primary">{message}</p>}
      {rows.some(row => row.findings.length && !row.studies.length) && (
        <p className="mb-3 text-sm text-on-surface-muted">
          A dash means nothing is recorded yet. Choose <strong>Edit study</strong> under the paper title to add methods, population and outcomes.
        </p>
      )}
      {rows.length > 0 && <table className="evidence-table w-full table-fixed text-left text-sm [overflow-wrap:anywhere]" aria-label="Evidence matrix">
        <thead className="bg-surface-sunken text-on-surface-muted">
          <tr>{["Paper", "Methods", "Population", "Outcome", "Findings"].map((label, i) =>
            <th key={label} scope="col" className="px-3 py-3 font-semibold" style={{ width: ["24%", "16%", "16%", "16%", "28%"][i] }}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const { group, studies } = row;
            const sourceIds = new Set([group.preferredId, ...studies.map(s => s.recordId)]);
            const statuses = studies.filter(s => s.status);
            const flags = studyFlags(row);
            const planned = flags.planned && !flags.reported;
            const showSource = (id: string) => studies.length > 1 || id !== group.preferredId;
            return (
              <tr key={group.id} className="rule-b align-top">
                <th scope="row" className="p-3 font-normal">
                  <span className="eyebrow text-primary">Paper {row.number}</span>
                  <h3 className="mt-1 text-xl leading-tight">{group.record.title}</h3>
                  <Citation row={row} example={example} />
                  {statuses.length ? statuses.map(s => (
                    <div className="mt-2 text-xs" key={s.recordId}>
                      <span className={"inline-block rounded-md bg-surface-sunken px-2 py-1 font-semibold " +
                        (s.status === "planned" ? "text-warning" : "text-primary")}>{statusLabels[s.status!]}</span>
                      {showSource(s.recordId) && <span className="ml-1 text-on-surface-muted">Source {s.recordId}</span>}
                      <SourcePassage row={row} id={s.recordId} span={s.support?.status} field="status" />
                    </div>
                  )) : <p className="mt-2 text-xs text-on-surface-muted">Study status unknown</p>}
                  {flags.planned && flags.reported && <p className="mt-2 text-xs font-semibold text-warning">
                    These copies disagree about study status. Check the original sources.
                  </p>}
                  {Array.from(sourceIds, id => (
                    <button key={id} onClick={() => edit({ row, kind: "study", sourceId: id })}
                      className="mt-1 flex items-center gap-1 text-left font-semibold text-primary hover:underline">
                      <Icon name="fileText" size={16}/> Edit study<span className="sr-only"> for {group.record.title}</span>
                      {group.members.length > 1 && <span> · {id}</span>}
                    </button>
                  ))}
                  {group.record.abstract && <details>
                    <summary className="py-2 text-primary">Abstract</summary>{group.record.abstract}
                  </details>}
                </th>
                {columns.map(key => <td key={key} className="p-3">
                  <span className="mb-1 block font-semibold capitalize lg:hidden">{key}</span>
                  {studies.some(s => s[key]) ? studies.map(s => s[key] && (
                    <div className="mb-2" key={s.recordId}>
                      {showSource(s.recordId) && <span className="block text-xs text-on-surface-muted">Source {s.recordId}</span>}
                      {key === "outcome" ? studyOutcomes(s).map((outcome, i) => (
                        <div key={i} className="mb-2">
                          {s.extraOutcomes && <p className="text-xs font-semibold text-on-surface-muted">Outcome {i + 1}</p>}
                          <p className="whitespace-pre-wrap">{outcome.text}</p>
                          <SourcePassage row={row} id={s.recordId} span={outcome.support} field={"outcome " + (i + 1)} />
                        </div>
                      )) : <>
                        <p className="whitespace-pre-wrap">{s[key]}</p>
                        <SourcePassage row={row} id={s.recordId} span={s.support?.[key]} field={key} />
                      </>}
                    </div>
                  )) : <span className="text-on-surface-subtle">—<span className="sr-only"> Not recorded</span></span>}
                </td>)}
                <td className="p-3" tabIndex={-1} data-has-finding={row.findings.length || undefined}>
                  <span className="block font-semibold lg:hidden">{planned ? "Notes" : "Findings"}</span>
                  {planned && <p className="mb-2 text-sm text-on-surface-muted">Protocol only. No results reported.</p>}
                  {studies.map(s => s.conclusion && (
                    <div key={s.recordId} className="mb-3 rounded-md bg-surface-sunken p-3">
                      <p className="mb-1 text-xs font-semibold text-on-surface-muted">
                        Authors’ conclusion{showSource(s.recordId) && " · Source " + s.recordId}
                      </p>
                      <p className="whitespace-pre-wrap">{s.conclusion}</p>
                      <SourcePassage row={row} id={s.recordId} span={s.support?.conclusion} field="conclusion" />
                    </div>
                  ))}
                  <Findings row={row} edit={edit} />
                  <AddFinding row={row} edit={edit} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>}
    </>
  );
}
