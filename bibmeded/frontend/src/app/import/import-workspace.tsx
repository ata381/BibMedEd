"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Icon } from "@/components/ui";
import { isPagesDemo, projectsApi } from "@/lib/api";
import { useReadOnly } from "@/lib/read-only";
import { formatNames, type ReferenceRecord } from "@/lib/references";
import { emptyProject, type ReviewProject } from "@/lib/project-types";
import { projectBlob, readProject } from "@/lib/project-file";
import { resolveProject } from "@/lib/review-project";
import { acceptedFiles, exampleSources, readFiles } from "./files";
import { downloadBlob } from "./download";
import { ReferenceList } from "./reference-list";
import { initialFilters, useReviewSession } from "./review-session";
import { BrowserAnalysis } from "./browser-analysis";
import { DuplicateReview } from "./duplicate-review";
import { ReferenceDownloads } from "./reference-downloads";

const downloadStarted = "Download started · Check your downloads";

export function ImportWorkspace() {
  const {
    project, setProject, opened, setOpened, dirty, setDirty, status, setStatus,
    matrix, setMatrix, filters, setFilters, showFiles, setShowFiles, analyzing, setAnalyzing,
  } = useReviewSession();
  const [replacement, setReplacement] = useState<ReviewProject | null>(null);
  const [revision, setRevision] = useState(0);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const readOnly = useReadOnly();
  const { sources, example } = project;
  const raw = useMemo(() => sources.flatMap(file => file.records), [sources]);
  const { choices, assignments } = project;
  const view = useMemo(() => resolveProject({
    ...emptyProject(), sources, choices, assignments,
  }), [sources, choices, assignments]);
  const { groups } = view;
  const excluded = useMemo(() => new Map(project.exclusions.map(({ groupId, reason }) => [groupId, reason ?? ""])), [project.exclusions]);
  const included = groups.filter(group => !excluded.has(group.id)).map(group => group.record);
  const skipped = sources.reduce((n, file) => n + file.skipped, 0);
  const duplicates = raw.length - groups.length;
  const latestBatch = sources.at(-1)?.batchId ?? 0;
  const hasData = !!sources.length;
  const writable = !example && !isPagesDemo && readOnly === false;
  const blocked = view.conflicts.length > 0;
  const canSend = !blocked && !opened && !excluded.size && !choices.length && !assignments.length && !project.findings.length && !project.studies.length;

  function returnToTop() {
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }

  function change(next: ReviewProject, message?: string) {
    setDirty(true);
    setProject(next);
    setError("");
    setStatus(message ? message + " · Download to keep changes" : "Changes since last download");
  }

  function replace(next: ReviewProject, message = "Project reopened") {
    setProject(next);
    setOpened(!!next.sources.length);
    setDirty(false);
    setMatrix(false);
    setShowFiles(next.sources.some(s => s.skipped || s.warnings.length));
    setFilters(initialFilters);
    setReplacement(null);
    setClearing(false);
    setAnalyzing(false);
    setError("");
    setStatus(next.sources.length ? message : "");
    setRevision(n => n + 1);
    returnToTop();
  }

  async function load(files: File[], mode: "project" | "references") {
    if (!files.length || reading) return;
    setReading(true);
    setError("");
    try {
      if (mode === "project") {
        if (files.length !== 1 || !/\.bibmeded$/i.test(files[0].name)) {
          throw new Error("Open one .bibmeded project at a time, separately from reference files.");
        }
        const candidate = await readProject(files[0]);
        if (!top.current?.isConnected) return;
        if (hasData) setReplacement(candidate);
        else replace(candidate);
        return;
      }
      if (example) return;
      const next = await readFiles(sources, files);
      if (!top.current?.isConnected) return;
      if (!next.slice(sources.length).some(file => file.records.length)) {
        throw new Error(next[sources.length].warnings.join(" ") || "No readable references found. Check the file format and titles.");
      }
      change({ ...project, sources: next });
      setShowFiles(next.some(s => s.skipped || s.warnings.length));
      if (!hasData) setStatus("Project not yet downloaded");
      setAnalyzing(false);
      returnToTop();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the selected files.");
    } finally {
      setReading(false);
    }
  }

  function save() {
    try {
      downloadBlob("review.bibmeded", projectBlob(project));
      setError("");
      // The browser may still cancel or fail the download.
      setStatus(downloadStarted);
    } catch {
      setError("Could not download the project. Your references are still in this tab.");
    }
  }

  return (
    <div ref={top} tabIndex={-1} className="space-y-2 focus:outline-none sm:space-y-4" aria-busy={reading}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        if (!hasData) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        if (reading || event.currentTarget.querySelector("dialog[open]")) return;
        const files = Array.from(event.dataTransfer.files);
        void load(files, files.some(file => /\.bibmeded$/i.test(file.name)) ? "project" : "references");
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <div className="eyebrow flex items-center gap-2 text-primary">
            <Icon name={example ? "flask" : "book"} size={16} />
            {example ? "Synthetic example" : hasData ? "Browser workspace" : "Medical education research"}
          </div>
          <h1 className="mt-1 text-[clamp(1.7rem,8vw,2rem)] leading-tight tracking-tight sm:text-[clamp(2rem,4vw,3rem)]">
            {analyzing ? "Reference analysis" : !hasData ? "Import references" : example ? "Clinical teaching methods" : "Review references"}
          </h1>
          {hasData && <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-on-surface-muted">
            <span role="status">{included.length} in analysis · {excluded.size} excluded</span>
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
              aria-expanded={showFiles} aria-controls="import-summary" onClick={() => setShowFiles(!showFiles)}>
              Import details <Icon name="chevronRight" size={15} className={showFiles ? "rotate-90" : ""} />
            </button>
          </div>}
        </div>
        {hasData && <div className="review-actions flex flex-wrap items-center gap-1">
          <Button size="sm" leadingIcon="download" className="bg-primary! text-on-primary! hover:bg-primary-hover!" disabled={reading} onClick={save}>Download project</Button>
          <Button size="sm" variant="ghost" disabled={reading} onClick={() => opener.current?.click()}>Open project</Button>
          <Button size="sm" variant="ghost" disabled={reading} onClick={() => setClearing(true)}>Start over</Button>
        </div>}
      </div>
      {hasData && <section id="import-summary" hidden={!showFiles} aria-label="Import counts" className="space-y-1 rounded-lg bg-surface-sunken p-4 text-sm [overflow-wrap:anywhere]">
        <p className="font-semibold">{raw.length} parsed · {skipped} skipped · {duplicates} duplicates · {groups.length} unique</p>
        {sources.map(file => (
          <div key={file.id}>
            <p><strong>{file.name}</strong> · {formatNames[file.format]} · {file.records.length} parsed · {file.skipped} skipped</p>
            {file.warnings.map((warning, index) => <p key={index} className="text-warning">{warning}</p>)}
          </div>
        ))}
        {latestBatch > 1 && <BatchSummary project={project} groups={groups} />}
        <p>Papers without a shared DOI or PMID can appear more than once.</p>
        <p>The unencrypted .bibmeded file includes filenames, abstracts, all copies, notes, findings and screening decisions.</p>
      </section>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-on-surface-muted">
        <Icon name="shield" size={16} className="shrink-0 text-primary" />
        <p className="min-w-0 flex-[1_1_16rem] sm:flex-initial">{hasData
          ? "Download before leaving. Notes are unencrypted."
          : "Analysis stays in this tab. Download your project before leaving or reloading."}</p>
        <p role="status" className="font-semibold text-primary">{reading ? "Reading files…" : status}</p>
        {dirty && !reading && status === downloadStarted && (
          <button type="button" className="min-h-8 font-semibold text-primary underline"
            onClick={() => { setDirty(false); setStatus("Project saved"); }}>I saved the file</button>
        )}
        {example && <p className="sr-only">These references are synthetic.</p>}
        {hasData && !showFiles && (skipped > 0 || sources.some(f => f.warnings.length)) &&
          <button type="button" className="text-warning underline" onClick={() => setShowFiles(true)}>Check import warnings · {skipped} skipped</button>}
      </div>
      <input ref={picker} type="file" multiple hidden aria-label="Reference files" accept={acceptedFiles}
        onChange={event => {
          void load(Array.from(event.target.files ?? []), "references");
          event.target.value = "";
        }}
      />
      <input ref={opener} type="file" hidden aria-label="Project file" accept=".bibmeded"
        onChange={event => {
          void load(Array.from(event.target.files ?? []), "project");
          event.target.value = "";
        }}
      />
      {error && <p role="alert" className="rounded-md bg-danger-container p-4 text-on-surface">{error} No new files were added.</p>}
      {!hasData && (
        <div className="grid gap-4 sm:pt-3 lg:grid-cols-[1.65fr_1fr] lg:gap-8">
        <section aria-label="Choose reference files"
          className={`flex min-w-0 flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed px-4 py-6 text-center sm:px-7 sm:py-12 ${dragging ? "border-primary bg-primary-container" : "border-outline bg-surface-raised"}`}
        >
          <Icon name="fileText" size={36} className="mx-auto mb-4 hidden text-primary sm:block" />
          <h2 className="text-2xl">Drop reference files here</h2>
          <p className="mt-2 max-w-md text-on-surface-muted">Screen papers, record findings and compare studies in an evidence matrix.</p>
          <p className="mt-3 text-sm font-medium">PubMed (.nbib) · Scopus (.csv) · Web of Science (.txt)</p>
          <p className="mt-1 text-sm font-medium">RIS (.ris) · BibTeX (.bib or .bibtex)</p>
          <p className="mt-2 text-sm text-on-surface-muted">UTF-8 · 50 files · 10 MiB and 10,000 entries total</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:mt-6">
            <Button leadingIcon="folder" disabled={reading} onClick={() => picker.current?.click()}>Choose files</Button>
            <Button variant="outline" disabled={reading} onClick={() => opener.current?.click()}>Open project</Button>
          </div>
          <p className="mt-4 text-sm text-on-surface-muted">To resume a review, open one .bibmeded file.</p>
          <details className="mx-auto mt-3 max-w-xl text-sm sm:mt-5">
            <summary className="cursor-pointer font-semibold text-primary">How do I get reference files?</summary>
            <ul className="mt-4 space-y-3 text-left leading-relaxed text-on-surface-muted">
              <li><strong>PubMed</strong> — Select your results, then choose Send to → Citation manager → Create file.</li>
              <li><strong>Scopus</strong> — Export CSV with English headings. Include Title, Source title, DOI and Cited by.</li>
              <li><strong>Web of Science</strong> — Export a Plain Text File and choose Full Record.</li>
              <li><strong>Reference managers</strong> — Export RIS or BibTeX. Include abstracts and keywords when available.</li>
            </ul>
          </details>
        </section>
        <section className="flex min-w-0 flex-col justify-center rounded-xl border border-divider bg-primary-container/30 p-5 sm:p-8">
          <div className="eyebrow flex items-center gap-2 text-primary"><Icon name="flask" size={16}/>Synthetic sample</div>
          <h2 className="mt-2 text-2xl leading-tight sm:mt-3 sm:text-3xl">Clinical teaching methods</h2>
          <p className="mt-2 text-sm text-on-surface-muted">3 papers · 3 databases · 1 duplicate</p>
          <Button className="mt-5 self-start bg-primary! text-on-primary! hover:bg-primary-hover!" trailingIcon="arrowRight"
            disabled={reading} onClick={() => replace({ ...emptyProject(), sources: exampleSources(), example: true }, "")}>Try an example</Button>
          <div className="rule-t mt-6 pt-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-primary"><Icon name="network" size={17} />Shared keyword · Simulation</div>
            <div className="ml-2 mt-3 space-y-4 border-l border-outline pl-5 text-sm">
              <p><strong className="font-display text-lg font-semibold">Feedback in clinical skills training</strong><br />Lee · 2023 · PubMed</p>
              <p><strong className="font-display text-lg font-semibold">Peer learning in simulation</strong><br />Patel and Lee · 2024 · Scopus</p>
            </div>
          </div>
        </section>
        </div>
      )}
      {hasData && !analyzing && (
        <div className="space-y-2 sm:space-y-4" key={revision} inert={reading}>
          <div className="review-actions rule-t rule-b flex flex-wrap items-center gap-x-1 py-1 sm:gap-y-2 sm:py-2">
            <Button size="sm" variant={!matrix ? "secondary" : "ghost"} leadingIcon="list" aria-pressed={!matrix} onClick={() => setMatrix(false)}>Papers</Button>
            <Button size="sm" variant={matrix ? "secondary" : "ghost"} leadingIcon="table" aria-pressed={matrix} onClick={() => {
              if (filters.filter === "excluded" || filters.filter === "included") setFilters({ ...filters, filter: "all", page: 0 });
              setMatrix(true);
            }}>Evidence matrix</Button>
            <Button leadingIcon="chart" size="sm" variant="ghost" disabled={blocked || !included.length}
              aria-describedby={blocked ? "review-required" : undefined} onClick={() => { setAnalyzing(true); returnToTop(); }}>Analyze in browser</Button>
            <span className="hidden flex-1 sm:block" />
            {!example && <Button size="sm" variant="ghost" leadingIcon="plus" onClick={() => picker.current?.click()}>Add files</Button>}
            {writable && canSend && <SaveProject records={raw} disabled={reading} />}
            {!matrix && <ReferenceDownloads records={included} blocked={blocked} />}
          </div>
          {writable && !canSend && <p className="text-sm text-on-surface-muted">Only fresh imports without local decisions can create a server project. Use Download project to keep this review.</p>}
          <DuplicateReview project={project} view={view} onChange={change} />
          <ReferenceList groups={groups} excluded={excluded} latestBatch={latestBatch} project={project} onChange={change}
            matrix={matrix} filters={filters} setFilters={setFilters} blocked={blocked} />
        </div>
      )}
      {analyzing && (
        <div className="space-y-6" inert={reading}>
          <BrowserAnalysis
            records={included}
            metadata={{
              imported: groups.length, duplicates, skipped, excluded: excluded.size,
              sources: sources.map(file => file.name + " · " + formatNames[file.format]),
              preferred: choices.length, separated: assignments.filter(a => a.recordId === a.targetGroupId).length,
              assigned: assignments.filter(a => a.recordId !== a.targetGroupId).length,
            }}
            onKeyword={keyword => {
              setFilters({ ...initialFilters, keyword });
              setMatrix(false);
              setAnalyzing(false);
              returnToTop();
            }}
            onBack={() => { setAnalyzing(false); returnToTop(); }}
          />
        </div>
      )}
      <ConfirmDialog
        open={clearing} title="Clear these references?" confirmLabel="Clear references" tone="danger"
        description="This clears the current review from this tab. Your original files and downloads are unchanged."
        onCancel={() => setClearing(false)} onConfirm={() => replace(emptyProject())}
      />
      <ConfirmDialog
        open={!!replacement} title="Replace this review?" confirmLabel="Replace review" tone="danger"
        description="Opening this project clears the review in this tab. Cancel and download your current project first to keep your changes."
        onCancel={() => setReplacement(null)} onConfirm={() => { if (replacement) replace(replacement); }}
      />
    </div>
  );
}

function BatchSummary({ project, groups }: { project: ReviewProject; groups: ReturnType<typeof resolveProject>["groups"] }) {
  const counts = new Map<number, { parsed: number; skipped: number; added: number }>();
  for (const source of project.sources) {
    const row = counts.get(source.batchId) ?? { parsed: 0, skipped: 0, added: 0 };
    row.parsed += source.records.length;
    row.skipped += source.skipped;
    counts.set(source.batchId, row);
  }
  for (const group of groups) counts.get(group.batchId)!.added++;
  return [...counts].map(([id, row]) => (
    <p key={id} className="font-semibold">Batch {id} · {row.added} new · {row.parsed - row.added} matched · {row.skipped} skipped</p>
  ));
}

function SaveProject({ records, disabled }: { records: ReferenceRecord[]; disabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  async function save() {
    if (!name.trim()) {
      setError("Enter a project name.");
      return;
    }
    setError("");
    try {
      const { data } = await projectsApi.importReferences(name.trim(), records);
      router.push(`/projects/${data.id}/results`);
    } catch {
      setError("Save failed. Check your projects and connection before retrying. Your references are still in this tab.");
    }
  }

  return (
    <>
      <Button variant="ghost" disabled={disabled} onClick={() => { setError(""); setOpen(true); }}>Create server project</Button>
      <ConfirmDialog
        open={open} title="Create server project?" confirmLabel="Send and save"
        description={
          <div className="space-y-4">
            <p>This sends all {records.length} parsed records, including abstracts and duplicates, to your configured BibMedEd server. Imported reading notes stay in this tab. Download the project first to keep them. It removes duplicates and opens a new project for screening.</p>
            <label className="block">Project name
              <input className="field mt-1" maxLength={255} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {error && <p role="alert" className="text-danger">{error}</p>}
          </div>
        }
        onCancel={() => setOpen(false)} onConfirm={save}
      />
    </>
  );
}
