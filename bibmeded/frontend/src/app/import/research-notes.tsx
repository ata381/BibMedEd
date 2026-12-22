import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, ConfirmDialog, Icon } from "@/components/ui";
import { columns, passageLabel, passageText, type EvidenceRow } from "@/lib/evidence";
import {
  findingsFit, MAX_FINDING, MAX_LOCATION, MAX_STUDY_FIELD, MAX_THEME,
  type EvidenceSpan, type Finding, type ReviewProject, type StudyDetails,
} from "@/lib/project-types";

export type EditorTarget = {
  row: EvidenceRow;
  sourceId: string;
  kind: "study" | "finding";
  finding?: Finding;
};

export type Edit = (target: EditorTarget) => void;

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}

function draftSnapshot(dialog: HTMLDialogElement) {
  return JSON.stringify([...new FormData(dialog.querySelector("form")!)]);
}

export function SourcePassage({ row, id, field, span, editable }: {
  row: EvidenceRow; id: string; field: string; span?: EvidenceSpan; editable?: boolean;
}) {
  if (!span) return null;
  const text = passageText(row, id, span);
  return (
    <div className={"text-sm [overflow-wrap:anywhere]" + (editable ? " flex flex-wrap items-center justify-between gap-x-3" : "")}>
      <details className="min-w-0 open:basis-full">
        <summary className="py-3 font-semibold text-primary">
          View passage<span className="sr-only"> for {field}, paper {row.number}, source {id}</span>
        </summary>
        <div className="mb-2 border-l-2 border-outline pl-2">
          <p className="mb-1 text-xs text-on-surface-muted">{passageLabel(span)} · Source {id} · Abstract</p>
          {text ? <blockquote className="whitespace-pre-wrap"><q>{text}</q></blockquote>
            : <p className="text-warning">Source passage unavailable.</p>}
        </div>
      </details>
      {editable && <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5 accent-primary" name={"unlink-" + field} />
        <span>Unlink passage<span className="sr-only"> for {field}</span></span>
      </label>}
    </div>
  );
}

export function ResearchEditor({ target, project, themes, onClose, onSave }: {
  target: EditorTarget;
  project: ReviewProject;
  themes: string[];
  onClose: () => void;
  onSave: (project: ReviewProject, message: string) => void;
}) {
  const { row, kind, sourceId, finding } = target;
  const source = row.byId.get(sourceId)!;
  const record = source.record;
  const prior = row.studies.find(s => s.recordId === sourceId);
  const study = kind === "study";
  const dialog = useRef<HTMLDialogElement>(null);
  const initialDraft = useRef("");
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const current = dialog.current!;
    const trigger = document.activeElement;
    initialDraft.current = draftSnapshot(current);
    current.showModal();
    current.querySelector("textarea")?.focus({ preventScroll: true });
    return () => {
      current.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  function cancel() {
    if (removing) return setRemoving(false);
    if (draftSnapshot(dialog.current!) !== initialDraft.current) return setDiscard(true);
    onClose();
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim() || undefined;
    function keepLink(field: string, span: EvidenceSpan | undefined, changed: boolean): EvidenceSpan | undefined {
      if (!span || form.has("unlink-" + field)) return;
      return changed ? { ...span, edited: true } : span;
    }
    if ([...form.values()].some(v => String(v).includes("\0"))) {
      setError("Remove the null character before saving.");
      return;
    }
    const next = { ...project };
    if (study) {
      const details: StudyDetails = { recordId: sourceId };
      for (const key of columns) {
        const input = value(key);
        if (!input) continue;
        details[key] = input;
        const link = keepLink(key, prior?.support?.[key], input !== prior?.[key]);
        if (link) (details.support ??= {})[key] = link;
      }
      if (!removing && !columns.some(k => details[k])) {
        setError("Enter a method, population or outcome.");
        return;
      }
      next.studies = project.studies.filter(s => s.recordId !== sourceId);
      if (!removing) next.studies.push(details);
    } else {
      const text = value("note");
      if (!removing && !text) {
        setError("Enter a note or finding.");
        return;
      }
      const updated: Finding = {
        recordId: sourceId, id: finding?.id ?? newId(), text: text ?? "",
        location: value("location"), theme: value("theme"), quote: form.has("quote") || undefined,
        support: keepLink("finding", finding?.support, text !== finding?.text),
      };
      if (!removing && updated.quote && updated.support &&
          !passageText(row, sourceId, updated.support)?.includes(updated.text)) {
        setError("A direct quote must match the linked passage. Check the wording or clear Direct quote.");
        return;
      }
      next.findings = removing ? project.findings.filter(f => f.id !== finding?.id)
        : finding ? project.findings.map(f => f.id === finding.id ? updated : f) : [...project.findings, updated];
    }
    if (!findingsFit(next.findings, next.studies)) {
      setError("The review can hold 10,000 findings and two million characters. Shorten or remove an entry.");
      return;
    }
    onSave(next, (study ? "Study details" : "Finding") + (removing ? " removed" : " saved") + " for paper " + row.number);
  }

  return <>
    <dialog ref={dialog} aria-labelledby="editor-heading" onCancel={event => { event.preventDefault(); cancel(); }}
      className="m-auto max-h-[92dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-xl border border-divider bg-surface-raised text-on-surface shadow-xl backdrop:bg-overlay">
      <form className="space-y-4 p-5 sm:p-7" onSubmit={submit}>
        <div>
          <div className="eyebrow text-primary">Paper {row.number} · Source {sourceId}</div>
          <h2 className="mt-1 text-2xl leading-tight" id="editor-heading">
            {study ? "Study details" : finding ? "Edit finding" : "Add finding"}
          </h2>
          <p className="mt-2 font-semibold [overflow-wrap:anywhere]">{record.title}</p>
          <p className="text-sm text-on-surface-muted [overflow-wrap:anywhere]">
            {[record.authors.join(" · "), record.year, source.sourceName].filter(Boolean).join(" · ")}
          </p>
        </div>
        {(record.abstract || record.notes?.length) ? (
          <details className="rounded-md bg-surface-sunken px-3 text-sm [overflow-wrap:anywhere]">
            <summary className="cursor-pointer py-3 font-semibold text-primary">Read source material</summary>
            {record.abstract && <p className="pb-3">{record.abstract}</p>}
            {record.notes?.map((text, i) => <p key={i} className="whitespace-pre-wrap pb-3"><strong>Imported note · </strong>{text}</p>)}
          </details>
        ) : <p className="text-sm text-on-surface-muted">No abstract supplied. Check the original paper for details.</p>}
        {(study ? prior?.support : finding?.support) && <p className="text-sm text-on-surface-muted">
          Check that each passage still supports your edits. Unlink it if the meaning changes.
        </p>}
        {study ? columns.map(key => (
          <div key={key}>
            <label className="block text-sm font-semibold">
              {key[0].toUpperCase() + key.slice(1)}
              <textarea name={key} rows={2} defaultValue={prior?.[key]} maxLength={MAX_STUDY_FIELD}
                className="field mt-1 block font-normal"
                placeholder={{ methods: "How was the study conducted?", population: "Who took part?", outcome: "What was measured and when?" }[key]} />
            </label>
            <SourcePassage row={row} id={sourceId} span={prior?.support?.[key]} field={key} editable />
          </div>
        )) : (
          <>
            <label className="block text-sm font-semibold">Note or finding
              <textarea name="note" rows={4} defaultValue={finding?.text} maxLength={MAX_FINDING}
                className="field mt-1 block font-normal" placeholder="What should you remember about this paper?" />
            </label>
            <SourcePassage row={row} id={sourceId} span={finding?.support} field="finding" editable />
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input name="quote" type="checkbox" className="size-5 accent-primary" defaultChecked={finding?.quote} />Direct quote
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="min-w-0 text-sm font-semibold">Page or section
                <input className="field mt-1 font-normal" name="location" maxLength={MAX_LOCATION} defaultValue={finding?.location} placeholder="e.g. p. 6, Table 2" />
              </label>
              <label className="min-w-0 text-sm font-semibold">Theme
                <input className="field mt-1 font-normal" name="theme" maxLength={MAX_THEME} defaultValue={finding?.theme} list="note-themes" placeholder="Optional" />
                <datalist id="note-themes">{themes.map(t => <option key={t} value={t} />)}</datalist>
              </label>
            </div>
          </>
        )}
        <p className="text-sm text-on-surface-muted">Download the project to keep your work after closing this tab.</p>
        {error && <p role="alert" className="text-danger">{error}</p>}
        {removing && <p role="alert" className="font-semibold">Remove {study ? "these study details" : "this finding"} from this project?</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!removing && (finding || (study && prior)) && (
            <Button className="mr-auto" variant="ghost" leadingIcon="trash" onClick={() => setRemoving(true)}>Remove</Button>
          )}
          <Button variant="outline" onClick={cancel}>Cancel</Button>
          <Button variant={removing ? "danger" : "primary"} type="submit">
            {removing ? "Confirm removal" : study ? "Save study" : "Save finding"}
          </Button>
        </div>
      </form>
    </dialog>
    <ConfirmDialog open={discard} tone="danger" title="Discard unsaved changes?"
      description={study ? "Your edits to the study details will be lost." : "Your edits to this finding will be lost."}
      cancelLabel="Keep editing" confirmLabel="Discard changes" onCancel={() => setDiscard(false)} onConfirm={onClose} />
  </>;
}

export function Findings({ row, edit }: { row: EvidenceRow; edit: Edit }) {
  return row.findings.map((finding, i) => (
    <div key={finding.id} className="my-2 border-l-2 border-primary pl-3 text-sm [overflow-wrap:anywhere]">
      <p className="whitespace-pre-wrap text-base">{finding.quote ? <q>{finding.text}</q> : finding.text}</p>
      <SourcePassage row={row} id={finding.recordId} span={finding.support} field={"finding " + (i + 1)} />
      <div className="flex flex-wrap items-center gap-x-3 text-on-surface-muted">
        {finding.theme && <span className="font-semibold text-primary">{finding.theme}</span>}
        {finding.location && <span>{finding.location}</span>}
        {row.group.members.length > 1 && <span>Source {finding.recordId}</span>}
        <button type="button" className="text-primary underline underline-offset-2"
          onClick={() => edit({ row, sourceId: finding.recordId, kind: "finding", finding })}>
          Edit finding<span className="sr-only"> {i + 1} for {row.group.record.title}</span>
        </button>
      </div>
    </div>
  ));
}

export function AddFinding({ row, edit, sourceId = row.group.preferredId }: { row: EvidenceRow; edit: Edit; sourceId?: string }) {
  return (
    <button className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      onClick={() => edit({ row, kind: "finding", sourceId })}>
      <Icon name="plus" size={16} />Add finding<span className="sr-only"> for {row.group.record.title}{sourceId !== row.group.preferredId && " copy " + sourceId}</span>
    </button>
  );
}
