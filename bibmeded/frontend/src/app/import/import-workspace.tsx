"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Icon, PageHeader, Stat, StatRow } from "@/components/ui";
import { isPagesDemo, projectsApi } from "@/lib/api";
import { useReadOnly } from "@/lib/read-only";
import { formatNames, type ReferenceRecord } from "@/lib/references";
import { emptyProject, type ReviewProject } from "@/lib/project-types";
import { projectBlob, readProject } from "@/lib/project-file";
import { resolveProject } from "@/lib/review-project";
import { acceptedFiles, exampleFiles, readFiles } from "./files";
import { downloadBlob } from "./download";
import { ReferenceList } from "./reference-list";
import { BrowserAnalysis } from "./browser-analysis";
import { DuplicateReview } from "./duplicate-review";
import { ReferenceDownloads } from "./reference-downloads";

export function ImportWorkspace() {
  const [project, setProject] = useState(emptyProject);
  const [opened, setOpened] = useState(false);
  const [replacement, setReplacement] = useState<ReviewProject | null>(null);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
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
  const excluded = new Map(project.exclusions.map(({ groupId, reason }) => [groupId, reason ?? ""]));
  const included = groups.filter(group => !excluded.has(group.id)).map(group => group.record);
  const skipped = sources.reduce((n, file) => n + file.skipped, 0);
  const duplicates = raw.length - groups.length;
  const latestBatch = sources.at(-1)?.batchId ?? 0;
  const hasData = !!sources.length;
  const writable = !example && !isPagesDemo && readOnly === false;
  const blocked = view.conflicts.length > 0;
  const canSend = !blocked && !opened && !excluded.size && !choices.length && !assignments.length;

  function returnToTop() {
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }

  function change(next: ReviewProject) {
    setProject(next);
    setError("");
    setStatus("Changes since last download");
  }

  function replace(next: ReviewProject) {
    setProject(next);
    setOpened(!!next.sources.length);
    setReplacement(null);
    setClearing(false);
    setAnalyzing(false);
    setError("");
    setStatus(next.sources.length ? "Project reopened" : "");
    setRevision(n => n + 1);
    returnToTop();
  }

  async function load(files: File[], mode: "project" | "references" | "example") {
    if (!files.length || reading) return;
    setReading(true);
    setError("");
    try {
      if (mode === "project") {
        if (files.length !== 1 || !/\.bibmeded$/i.test(files[0].name)) {
          throw new Error("Open one .bibmeded project at a time, separately from reference files.");
        }
        const candidate = await readProject(files[0]);
        if (hasData) setReplacement(candidate);
        else replace(candidate);
        return;
      }
      if (example || (hasData && mode === "example")) return;
      const next = await readFiles(sources, files);
      if (!next.slice(sources.length).some(file => file.records.length)) {
        throw new Error(next[sources.length].warnings.join(" ") || "No readable references found. Check the file format and titles.");
      }
      change({ ...project, sources: next, example: mode === "example" });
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
      setStatus("Download started · Check your downloads before leaving");
    } catch {
      setError("Could not download the project. Your references are still in this tab.");
    }
  }

  return (
    <div ref={top} tabIndex={-1} className="space-y-6 focus:outline-none" aria-busy={reading}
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
      <PageHeader
        className="md:max-lg:[&>div]:flex-col md:max-lg:[&>div]:items-start"
        eyebrow="Browser workspace"
        title={analyzing ? "Reference analysis" : hasData ? "Review references" : "Import references"}
        lede={!hasData ? "Combine database exports, check matching papers and choose which studies to keep." : undefined}
        aside={hasData && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" leadingIcon="download" variant="outline" disabled={reading} onClick={save}>Download project</Button>
            <Button size="sm" variant="ghost" disabled={reading} onClick={() => opener.current?.click()}>Open project</Button>
            <Button size="sm" variant="ghost" disabled={reading} onClick={() => setClearing(true)}>Start over</Button>
          </div>
        )}
      />
      <div className="flex items-start gap-2 text-sm text-on-surface-muted">
        <Icon name="shield" size={17} className="mt-0.5 shrink-0 text-primary" />
        <div>
          <p>Analysis stays in this tab. Download your project before leaving or reloading.</p>
          {hasData && <p>The unencrypted .bibmeded file includes filenames, abstracts, all copies and screening decisions.</p>}
          <p role="status" className="font-semibold text-primary">{reading ? "Reading files…" : status}</p>
        </div>
      </div>
      {example && <p className="text-sm text-primary">These references are synthetic. Choose <strong>Start over</strong> to import your own files.</p>}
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
        <section aria-label="Choose reference files"
          className={`rounded-[var(--radius-lg)] border-2 border-dashed py-12 px-4 text-center ${dragging ? "border-primary bg-primary-container" : "border-outline bg-surface-raised"}`}
        >
          <Icon name="fileText" size={36} className="mx-auto mb-4 text-primary" />
          <h2 className="text-2xl">Drop reference files here</h2>
          <p className="mt-3 text-sm font-medium">PubMed (.nbib) · Scopus (.csv) · Web of Science (.txt)</p>
          <p className="mt-1 text-sm font-medium">RIS (.ris) · BibTeX (.bib or .bibtex)</p>
          <p className="mt-2 text-sm text-on-surface-muted">UTF-8 · 50 files · 10 MiB and 10,000 entries total</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button leadingIcon="folder" disabled={reading} onClick={() => picker.current?.click()}>Choose files</Button>
            <Button variant="outline" disabled={reading} onClick={() => opener.current?.click()}>Open project</Button>
            <Button variant="ghost" leadingIcon="flask" disabled={reading} onClick={() => void load(exampleFiles(), "example")}>Try an example</Button>
          </div>
          <p className="mt-4 text-sm text-on-surface-muted">To resume a review, open one .bibmeded file.</p>
          <details className="mx-auto mt-5 max-w-xl text-sm">
            <summary className="cursor-pointer font-semibold text-primary">How do I get reference files?</summary>
            <ul className="mt-4 space-y-3 text-left leading-relaxed text-on-surface-muted">
              <li><strong>PubMed</strong> — Select your results, then choose Send to → Citation manager → Create file.</li>
              <li><strong>Scopus</strong> — Export CSV with English headings. Include Title, Source title, DOI and Cited by.</li>
              <li><strong>Web of Science</strong> — Export a Plain Text File and choose Full Record.</li>
              <li><strong>Reference managers</strong> — Export RIS or BibTeX. Include abstracts and keywords when available.</li>
            </ul>
          </details>
        </section>
      )}
      {hasData && !analyzing && (
        <div className="space-y-6" key={revision} inert={reading}>
          <StatRow ariaLabel="Import counts">
            <Stat label="Parsed" value={raw.length} note={`${sources.length} source ${sources.length === 1 ? "file" : "files"}`} />
            <Stat label="Skipped" value={skipped} tone={skipped ? "warning" : "default"} />
            <Stat label="Duplicates" value={duplicates} note="By DOI or PMID" />
            <Stat label="Unique" value={groups.length} tone="primary" />
          </StatRow>
          <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
            {sources.map(file => (
              <div key={file.id}>
                <p><strong>{file.name}</strong> · {formatNames[file.format]} · {file.records.length} parsed · {file.skipped} skipped</p>
                {file.warnings.map((warning, index) => <p key={index} className="text-warning">{warning}</p>)}
              </div>
            ))}
            {latestBatch > 1 && <BatchSummary project={project} groups={groups} />}
            <p className="text-on-surface-muted">Papers without a shared DOI or PMID can appear more than once.</p>
          </div>
          <DuplicateReview project={project} view={view} onChange={change} />
          <div className="flex flex-wrap items-center gap-3">
            <Button leadingIcon="chart" disabled={blocked || !included.length} aria-describedby={blocked ? "review-required" : undefined}
              onClick={() => { setAnalyzing(true); returnToTop(); }}>Analyze in browser</Button>
            <ReferenceDownloads records={included} blocked={blocked} />
            {!example && <Button variant="outline" leadingIcon="plus" onClick={() => picker.current?.click()}>Add files</Button>}
            {writable && canSend && <SaveProject records={raw} disabled={reading} />}
          </div>
          {writable && !canSend && <p className="text-sm text-on-surface-muted">Only fresh imports without local decisions can create a server project. Use Download project to keep this review.</p>}
          <ReferenceList groups={groups} excluded={excluded} latestBatch={latestBatch} onReason={(id, text) => {
            const exclusions = project.exclusions.map(item => item.groupId !== id ? item :
              text.trim() ? { groupId: id, reason: text } : { groupId: id });
            change({ ...project, exclusions });
          }} onToggle={groupId => {
            const exclusions = excluded.has(groupId)
              ? project.exclusions.filter(item => item.groupId !== groupId)
              : [...project.exclusions, { groupId }];
            change({ ...project, exclusions });
          }} />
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
            <p>This sends all {records.length} parsed records, including abstracts and duplicates, to your configured BibMedEd server. It removes duplicates and opens a new project for screening.</p>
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
