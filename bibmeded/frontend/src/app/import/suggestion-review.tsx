import { useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { fieldNames, isStatus, validDraft, type Suggestion } from "@/lib/extraction";
import { MAX_FINDING, MAX_STUDY_FIELD } from "@/lib/project-types";

type Props = {
  items: Suggestion[];
  messages: string[];
  error: string;
  onChange: (items: Suggestion[]) => void;
  save: () => void;
  close: () => void;
};

function Passage({ item }: { item: Suggestion }) {
  const { start, end } = item.support;
  const abstract = item.source.record.abstract!;
  const from = Math.max(0, start - 150);
  const to = Math.min(abstract.length, end + 150);
  const [whole, setWhole] = useState(false);
  return <section aria-label="Supporting passage" className="min-w-0">
    <h3 className="mb-2 flex items-center gap-2 font-sans! text-sm font-semibold text-on-surface-muted">
      <Icon name="quote" size={16}/> Abstract · Source {item.source.id}
    </h3>
    <blockquote className="whitespace-pre-wrap border-l-2 border-primary pl-3 font-display text-lg leading-snug sm:pl-4 sm:text-[1.4rem]">
      {!whole && from > 0 && "…"}{abstract.slice(whole ? 0 : from, start)}
      <mark className="rounded-xs bg-warning-container text-on-surface">{abstract.slice(start, end)}</mark>
      {abstract.slice(end, whole ? undefined : to)}{!whole && to < abstract.length && "…"}
    </blockquote>
    {(from > 0 || to < abstract.length) && <button className="text-sm font-semibold text-primary underline"
      aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show excerpt" : "Read full abstract"}</button>}
  </section>;
}

export function SuggestionReview({ items, messages, error, onChange, save, close }: Props) {
  const [index, setIndex] = useState(0);
  const [finish, setFinish] = useState(false);
  const focus = useRef<HTMLDivElement>(null);
  const item = items[index];
  const { source, field, decision, draft } = item;
  const approved = items.filter(s => s.decision === "approved").length;
  const pending = items.filter(s => s.decision === "pending").length;
  const rejected = items.length - approved - pending;
  const fields = items.flatMap((s, i) => s.source === source ? [i] : []);
  const papers = items.flatMap((s, i) => items[i - 1]?.source !== s.source ? [i] : []);
  const valid = validDraft(field, draft);

  function move(next: number) {
    setIndex(next);
    setFinish(false);
    requestAnimationFrame(() => {
      focus.current?.focus({ preventScroll: true });
      const dialog = focus.current?.closest("dialog");
      if (dialog) dialog.scrollTop = 0;
    });
  }

  function change(text: string, nextDecision: Suggestion["decision"]) {
    const next = items.map((s, i) => i === index ? { ...s, draft: text, decision: nextDecision } : s);
    onChange(next);
    setFinish(false);
    if (nextDecision === "pending") return;
    let remaining = next.findIndex((s, i) => s.decision === "pending" && i > index);
    if (remaining < 0) remaining = next.findIndex(s => s.decision === "pending");
    if (remaining >= 0) move(remaining);
    else requestAnimationFrame(() => focus.current?.querySelector<HTMLButtonElement>("[data-finish]")?.focus());
  }

  return <div ref={focus} tabIndex={-1} className="focus:outline-none">
    <div className="px-4 pt-3 sm:px-7 sm:pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p role="status" className="font-semibold">
          {pending ? pending + " to review" : "Review complete"} · {approved} approved · {rejected} rejected
          <span className="sr-only"> · {fieldNames[field]} for {source.record.title}</span>
        </p>
        {papers.length > 1 && <select className="field max-w-full text-ellipsis sm:max-w-72" aria-label="Choose paper to review"
          value={fields[0]} onChange={event => move(Number(event.target.value))}>
          {papers.map((i, j) => <option key={i} value={i}>
            {j + 1} of {papers.length} · {items[i].source.record.authors[0]?.split(",")[0] || items[i].source.record.title.slice(0, 40)}
            {items[i].source.record.year ? " (" + items[i].source.record.year + ")" : ""} · {items[i].source.id}
          </option>)}
        </select>}
      </div>
      <div className="mt-2 flex h-1 overflow-hidden rounded-full bg-surface-sunken" aria-hidden="true">
        <div className="bg-primary" style={{ width: 100 * approved / items.length + "%" }} />
        <div className="bg-outline-strong" style={{ width: 100 * rejected / items.length + "%" }} />
      </div>
      {!!messages.length && <details className="mt-2 text-sm text-on-surface-muted">
        <summary className="py-2 font-semibold text-warning">Extraction notes ({messages.length})</summary>
        <div className="max-h-32 overflow-auto">{messages.map((text, i) => <p key={i}>{text}</p>)}</div>
      </details>}
      <div className="mb-2 mt-4">
        <h3 className="text-xl leading-tight sm:text-2xl">{source.record.title}</h3>
        <p className="mt-1 text-sm text-on-surface-muted">
          {[source.record.authors.join(" · "), source.record.year, source.sourceName].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="rule-b flex flex-wrap gap-x-1" role="group" aria-label="Suggested fields">
        {fields.map(i => {
          const s = items[i];
          const same = fields.filter(n => items[n].field === s.field);
          return <button key={i} aria-pressed={i === index} onClick={() => move(i)}
            className="inline-flex items-center gap-1 border-b-2 border-transparent px-1.5 text-sm font-semibold text-on-surface-muted aria-pressed:border-primary aria-pressed:text-primary sm:px-3">
            {s.decision !== "pending" && <Icon size={15} name={s.decision === "approved" ? "checkCircle" : "xCircle"}/>}
            {fieldNames[s.field]}{same.length > 1 && " " + (same.indexOf(i) + 1)}
            <span className="sr-only"> · {s.decision}</span>
          </button>;
        })}
      </div>
      <div className="grid items-start gap-4 py-4 sm:gap-6 sm:py-6 md:grid-cols-2">
        <Passage key={index} item={item} />
        <div className="min-w-0">
          <label htmlFor="extraction-value" className="mb-2 flex items-center justify-between text-sm font-semibold">
            Suggested {fieldNames[field].toLowerCase()}
            <span className="font-normal capitalize text-on-surface-muted">{decision}</span>
          </label>
          <textarea id="extraction-value" className="field block" rows={isStatus(field) ? 1 : Math.min(7, 2 + Math.floor(draft.length / 60))}
            value={draft} aria-invalid={!valid} readOnly={isStatus(field)}
            maxLength={field === "finding" ? MAX_FINDING : MAX_STUDY_FIELD}
            onChange={e => change(e.target.value, "pending")} />
          {isStatus(field) && <p className="mt-2 text-sm text-on-surface-muted">
            {field === "planned" ? "Check that the authors describe plans without reporting results." : "Check that the authors report results from this study."}
            {" "}If this is unclear, reject the status. You can set it later in Edit study.
          </p>}
          {field === "outcome" && <p className="mt-2 text-sm text-on-surface-muted">Check what was measured and when. Look for other measures in the abstract.</p>}
          {field === "conclusion" && <p className="mt-2 text-sm text-on-surface-muted">Compare the authors’ interpretation with the reported results before approving.</p>}
          {!valid && <p role="alert" className="text-sm text-danger">Enter a value or reject this suggestion.</p>}
          {draft !== item.original && <button onClick={() => change(item.original, "pending")}
            className="text-sm text-primary underline">Restore suggestion</button>}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button variant="outline" leadingIcon="close" disabled={decision === "rejected"}
              onClick={() => change(draft, "rejected")}>Reject</Button>
            <Button className="bg-primary! text-on-primary! hover:bg-primary-hover!" leadingIcon="check"
              disabled={!valid || decision === "approved"} onClick={() => change(draft, "approved")}>
              {draft === item.original ? "Approve" : "Approve edit"}
            </Button>
          </div>
        </div>
      </div>
    </div>
    <div className="rule-t flex flex-wrap items-center justify-between gap-3 bg-surface px-4 py-3 sm:px-7 sm:py-4">
      {error && <p className="w-full text-sm text-danger" role="alert">{error}</p>}
      {finish && pending ? <>
        <p className="flex-1 basis-64 text-sm">Save {approved} approved and discard {pending} pending? Rejected suggestions will also be discarded.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => move(items.findIndex(s => s.decision === "pending"))}>Go back</Button>
          <Button onClick={save}>Save approved only</Button>
        </div>
      </> : <>
        <p className="flex-1 basis-64 text-sm text-on-surface-muted">
          {pending ? "Check the highlighted text before approving."
            : approved ? "Ready to save. Rejected suggestions will be discarded." : "All suggestions rejected. Your matrix is unchanged."}
        </p>
        <Button data-finish variant={pending ? "outline" : "primary"} disabled={!!pending && !approved}
          onClick={() => !approved ? close() : pending ? setFinish(true) : save()}>
          {!pending && !approved ? "Return to matrix" : "Save approved (" + approved + ")"}
        </Button>
      </>}
    </div>
  </div>;
}
