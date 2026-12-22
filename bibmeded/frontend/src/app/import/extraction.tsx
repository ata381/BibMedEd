import { useEffect, useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import { useReadOnly } from "@/lib/read-only";
import { browserAvailability, extractInBrowser, extractOnServer, ExtractionError, serverExtractionEnabled } from "@/lib/ai-provider";
import type { EvidenceRow } from "@/lib/evidence";
import type { ReviewProject } from "@/lib/project-types";
import {
  applyApproved, candidate, checkSuggestions, exampleResponse,
  type Candidate, type Origin, type Suggestion,
} from "@/lib/extraction";
import { SuggestionReview } from "./suggestion-review";

type Props = {
  project: ReviewProject;
  page: EvidenceRow[];
  matches: EvidenceRow[];
  blocked: boolean;
  onChange: (next: ReviewProject, message: string) => void;
};

type Availability = Awaited<ReturnType<typeof browserAvailability>> | "checking" | "timed-out";
type Progress = { current: number; total: number; title: string };
type Result = { items: Suggestion[]; messages: string[] };
const mainButton = "bg-primary! text-on-primary! hover:bg-primary-hover!";

export function Extraction(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <Button className={mainButton} leadingIcon="sparkles" disabled={props.blocked || !props.page.length}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>AI extraction</Button>
    {open && <ExtractionDialog {...props} close={() => setOpen(false)} />}
  </>;
}

function ExtractionDialog({ project, page, matches, onChange, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const job = useRef<AbortController | null>(null);
  const completed = useRef<Result>({ items: [], messages: [] });
  const readOnly = useReadOnly();
  const canSend = serverExtractionEnabled && readOnly === false && !project.example;
  const [origin, setOrigin] = useState<Origin>(project.example ? "example" : "browser");
  const [available, setAvailable] = useState<Availability>("checking");
  const [attempt, setAttempt] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const scope = showAll ? matches : page;
  const [selected, setSelected] = useState(() => new Set(page.filter(candidate).map(r => r.group.id)));
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState("");
  const pool = scope.map(candidate);
  const ready = pool.filter((c): c is Candidate => !!c);
  const targets = ready.filter(c => selected.has(c.row.group.id));
  const downloading = available === "downloadable" || available === "downloading";
  const allowed = origin === "server" ? canSend && consent
    : origin === "example" ? project.example : available === "available" || (downloading && consent);
  const review = !!result?.items.length;

  useEffect(() => {
    const current = dialog.current!;
    const trigger = document.activeElement;
    current.showModal();
    return () => {
      job.current?.abort();
      job.current = null;
      current.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (project.example) return;
    let active = true;
    void browserAvailability().then(
      status => { if (active) setAvailable(status); },
      () => { if (active) setAvailable("timed-out"); },
    );
    return () => { active = false; };
  }, [project.example, attempt]);

  const mode = discard ? "discard" : progress ? "working" : review ? "review" : result ? "empty" : "select";
  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [mode]);

  function stop() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
    const done = completed.current;
    setResult({ items: done.items, messages: ["Stopped. Only completed papers are available.", ...done.messages] });
  }

  function cancel() {
    if (progress) return stop();
    if (discard) return setDiscard(false);
    if (review && result.items.some(s => s.decision === "approved" || s.original !== s.draft)) return setDiscard(true);
    close();
  }

  async function run() {
    if (job.current || !allowed || !targets.length) return;
    const run = new AbortController();
    job.current = run;
    const batch: Result = { items: [], messages: [] };
    completed.current = batch;
    setResult(null);
    setError("");
    for (const [i, target] of targets.entries()) {
      const { source, row } = target;
      const abstract = source.record.abstract!;
      const label = "Paper " + row.number + " · ";
      setProgress({ current: i + 1, total: targets.length, title: source.record.title });
      const timeout = AbortSignal.timeout(origin === "browser" && downloading && !i ? 600_000 : 90_000);
      const signal = AbortSignal.any([run.signal, timeout]);
      try {
        const response = origin === "example" ? exampleResponse(abstract) : origin === "browser"
          ? await extractInBrowser(abstract, signal, downloading && consent)
          : await extractOnServer(source.id, abstract, signal);
        if (job.current !== run) return;
        signal.throwIfAborted();
        const { items, invalid, existing } = checkSuggestions(target, origin, response);
        batch.items.push(...items);
        if (invalid) batch.messages.push(label + invalid + " skipped. Check the source or enter details manually.");
        if (existing) batch.messages.push(label + existing + " already recorded. Existing entries kept.");
        if (!items.length && !invalid && !existing) batch.messages.push(label + "No suggestions with supporting passages.");
      } catch (e) {
        if (job.current !== run) return;
        const reason = timeout.aborted ? "Extraction timed out." : e instanceof ExtractionError ? e.message
          : "Extraction failed. Try again or enter details manually.";
        batch.messages.push(label + reason);
        // Avoid retrying a failed setup or a service outage across a whole library.
        if (i + 1 < targets.length) batch.messages.push("Stopped before the remaining papers. Select them to try again.");
        break;
      }
    }
    if (job.current !== run) return;
    job.current = null;
    setProgress(null);
    setResult(batch);
  }

  function save() {
    if (!result) return;
    try {
      const next = applyApproved(project, result.items);
      const count = result.items.filter(i => i.decision === "approved").length;
      onChange(next, count + (count === 1 ? " approved entry" : " approved entries") + " added to the matrix");
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your entries. Check the suggestions and try again.");
    }
  }

  return <dialog ref={dialog} aria-labelledby="extraction-title" onCancel={e => { e.preventDefault(); cancel(); }}
    className="m-auto max-h-[94dvh] w-[min(95vw,55rem)] overflow-y-auto rounded-xl border border-divider bg-surface-raised text-on-surface shadow-xl backdrop:bg-overlay [overflow-wrap:anywhere]">
    <div className="rule-b flex items-center justify-between gap-2 px-4 py-3 sm:px-7 sm:py-5">
      <div>
        <div className="eyebrow flex items-center gap-2 text-primary"><Icon name="sparkles" size={16} />
          AI extraction · {origin === "example" ? "Example" : origin === "browser" ? "On device" : "Server"}</div>
        <h2 className="mt-1 text-xl leading-tight focus:outline-none min-[370px]:text-2xl sm:text-3xl" tabIndex={-1} ref={title} id="extraction-title">
          {discard ? "Discard this review?" : progress ? "Reading abstracts" : review ? "Review suggestions" : "Choose papers"}
        </h2>
      </div>
      {!progress && <button className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-surface-sunken"
        aria-label={discard ? "Keep reviewing" : "Close extraction"} onClick={cancel}><Icon name="close"/></button>}
    </div>
    {discard ? <div className="space-y-5 p-5 sm:p-7">
      <p>Your approvals and edits have not been added to the matrix.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => setDiscard(false)}>Continue review</Button>
        <Button variant="danger" onClick={close}>Discard review</Button>
      </div>
    </div> : progress ? <div className="space-y-4 p-5 sm:p-7">
      <p role="status">Paper {progress.current} of {progress.total} · {progress.title}</p>
      <progress className="block h-2 w-full accent-primary" aria-label="Papers completed" max={progress.total} value={progress.current - 1} />
      {origin === "browser" && downloading && progress.current === 1 && <p>Your browser may need time to prepare the model.</p>}
      <Button variant="outline" onClick={stop}>Stop extraction</Button>
    </div> : review ? <SuggestionReview items={result.items} messages={result.messages} error={error}
      onChange={items => { setResult({ ...result, items }); setError(""); }} save={save} close={close} />
    : <div className="space-y-4 p-4 sm:px-7 sm:py-5">
      {result && <div role="alert" className="max-h-32 overflow-auto rounded-md bg-surface-sunken p-3 text-sm">
        <p className="font-semibold">No suggestions to review. Your matrix is unchanged.</p>
        {result.messages.map((text, i) => <p key={i}>{text}</p>)}
      </div>}
      <p>Check each suggestion against the abstract before adding it. Existing entries stay in place.</p>
      {canSend && <label className="block text-sm font-semibold">Process abstracts
        <select className="field mt-1" value={origin}
          onChange={e => { setOrigin(e.target.value as Origin); setConsent(false); setResult(null); }}>
          <option value="browser">On this device</option>
          <option value="server">With the server</option>
        </select>
      </label>}
      <div className="flex items-start gap-2 rounded-md bg-primary-container/40 p-3 text-sm">
        <Icon name={project.example ? "flask" : "shield"} className="text-primary" size={18} />
        {project.example ? <p><strong>Synthetic example.</strong> Review prewritten suggestions. No AI model runs or receives data.</p>
          : origin === "server" ? <p>BibMedEd sends each selected abstract and its source ID to your server. Only the abstract goes to the model on that server. Your notes stay in this tab.</p>
          : !ready.length ? <p>Import references with abstracts or use Edit study to enter details manually.</p>
          : available === "checking" ? <p role="status">Checking for a browser model…</p>
          : available === "timed-out" ? <p role="alert">The browser model check timed out.{" "}
            <button type="button" className="min-h-8 font-semibold text-primary underline"
              onClick={() => { setAvailable("checking"); setAttempt(n => n + 1); }}>Check again</button></p>
          : available === "unavailable" ? <p><strong>On-device AI is unavailable.</strong> Open this project in a browser with the Prompt API, or enter evidence manually with Edit study.</p>
          : <p>The browser model processes English abstracts on this device. Your notes stay private.</p>}
      </div>
      <fieldset className="min-w-0">
        <legend className="sr-only">Select abstracts</legend>
        <div className="rule-b flex flex-wrap items-center justify-between gap-x-3 text-sm">
          <strong>{targets.length} of {scope.length} selected</strong>
          <div className="flex flex-wrap gap-x-4">
            {matches.length > page.length && matches.length <= 100 && <button className="font-semibold text-primary underline"
              onClick={() => {
                const next = showAll ? page : matches;
                setShowAll(!showAll); setSelected(new Set(next.filter(candidate).map(r => r.group.id))); setConsent(false);
              }}>{showAll ? "This page only" : "Select across " + matches.length + " matches"}</button>}
            {!!ready.length && <button className="font-semibold text-primary underline" onClick={() => {
              setSelected(new Set(targets.length === ready.length ? [] : ready.map(c => c.row.group.id)));
              setConsent(false);
            }}>{targets.length === ready.length ? "Clear selection" : "Select available"}</button>}
          </div>
        </div>
        {matches.length > 100 && <p className="my-2 text-sm">Showing this page. Narrow the search to review up to 100 matches together.</p>}
        <div className="max-h-[32dvh] overflow-y-auto">
          {scope.map(({ group, number }, i) => {
            const source = pool[i]?.source;
            return <label key={group.id} className="rule-b flex min-h-14 items-center gap-3 py-2 has-enabled:cursor-pointer hover:bg-surface">
              <input className="size-5 shrink-0 accent-primary" type="checkbox" disabled={!source} checked={selected.has(group.id)}
                onChange={e => {
                  const ids = new Set(selected);
                  if (e.target.checked) ids.add(group.id); else ids.delete(group.id);
                  setSelected(ids); setConsent(false);
                }} />
              <span className="min-w-0"><span className="block font-semibold">{number} · {group.record.title}</span>
                <span className="block text-sm text-on-surface-muted">{source
                  ? (source.id === group.preferredId ? "Source " : "Alternate source ") + source.id + " · " + source.sourceName
                  : "No abstract · Enter details manually"}</span>
              </span>
            </label>;
          })}
        </div>
      </fieldset>
      {(origin === "server" || (origin === "browser" && downloading)) &&
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="size-5 shrink-0 accent-primary" />
          {origin === "server" ? "Allow the selected abstracts and source IDs to be sent for AI processing."
            : "Allow the browser to download the AI model. This may use several GB of data."}
        </label>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={close}>Cancel</Button>
        <Button className={mainButton} trailingIcon="arrowRight" disabled={!targets.length || !allowed} onClick={run}>
          {project.example ? "Review example" : origin === "server" ? "Send and extract" : "Extract on device"}
        </Button>
      </div>
    </div>}
  </dialog>;
}
