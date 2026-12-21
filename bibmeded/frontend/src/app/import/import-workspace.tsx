"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Icon, PageHeader, Stat, StatRow } from "@/components/ui";
import { isPagesDemo, projectsApi } from "@/lib/api";
import { useReadOnly } from "@/lib/read-only";
import { deduplicateReferences, type ReferenceRecord } from "@/lib/references";
import { exampleFiles, readFiles, type Source } from "./files";
import { ReferenceList } from "./reference-list";
import { BrowserAnalysis } from "./browser-analysis";

export function ImportWorkspace() {
  const [files, setFiles] = useState<Source[]>([]);
  const [example, setExample] = useState(false);
  const [excluded, setExcluded] = useState(new Set<number>());
  const [analyzing, setAnalyzing] = useState(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const readOnly = useReadOnly();
  const raw = useMemo(() => files.flatMap((file) => file.records), [files]);
  const records = useMemo(() => deduplicateReferences(raw), [raw]);
  const included = useMemo(() => records.filter((_, i) => !excluded.has(i)), [records, excluded]);
  const skipped = files.reduce((total, file) => total + file.skipped, 0);
  const duplicates = raw.length - records.length;
  const hasData = records.length > 0;
  const canSave = !example && !isPagesDemo && readOnly === false;

  function returnToTop() {
    requestAnimationFrame(() => {
      top.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }

  async function addFiles(selection: File[], synthetic = false) {
    if (!selection.length || reading) return;
    setReading(true);
    setError("");
    try {
      const next = await readFiles(files, selection);
      if (!next.slice(files.length).some((file) => file.records.length)) {
        setError(next[files.length].warnings.join(" ") || "No readable references found. Check the file format and titles.");
        return;
      }
      setFiles(next);
      setExample(synthetic);
      returnToTop();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the selected files.");
    } finally {
      setReading(false);
    }
  }

  function clear() {
    setClearing(false);
    setFiles([]);
    setExample(false);
    setExcluded(new Set());
    setError("");
    setAnalyzing(false);
    returnToTop();
  }

  return (
    <div ref={top} tabIndex={-1} className="space-y-6 focus:outline-none">
      <PageHeader
        eyebrow="Browser workspace"
        title={analyzing ? "Reference analysis" : hasData ? "Review references" : "Import references"}
        lede={!hasData ? "Bring your own RIS or BibTeX exports. Check for duplicates, explore publication trends and download a report." : undefined}
        aside={hasData && <Button variant="outline" size="sm" leadingIcon="refresh" disabled={reading} onClick={() => setClearing(true)}>Start over</Button>}
      />
      <p className="flex items-start gap-2 text-sm text-on-surface-muted">
        <Icon name="shield" size={17} className="mt-0.5 shrink-0 text-primary" />
        <span>Analysis runs in this tab without uploading your files. Download your work before leaving or reloading.</span>
      </p>
      {example && <p className="text-sm text-primary">These three records are synthetic. Choose <strong>Start over</strong> to import your own files.</p>}
      <input
        ref={picker} type="file" multiple hidden aria-label="Reference files" accept=".ris,.bib,.bibtex"
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {error && <p role="alert" className="rounded-md bg-danger-container p-4 text-on-surface">{error} No new files were added.</p>}
      {!hasData && (
        <section
          aria-label="Choose reference files"
          className={`rounded-[var(--radius-lg)] border-2 border-dashed py-12 px-4 text-center ${dragging ? "border-primary bg-primary-container" : "border-outline bg-surface-raised"}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <Icon name="fileText" size={36} className="mx-auto mb-4 text-primary" />
          <h2 className="text-2xl">Drop reference files here</h2>
          <p className="mt-2 text-sm text-on-surface-muted">.ris, .bib or .bibtex · UTF-8 · 50 files · 10 MiB and 10,000 entries total</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button leadingIcon="folder" loading={reading} onClick={() => picker.current?.click()}>{reading ? "Reading…" : "Choose files"}</Button>
            <Button variant="ghost" leadingIcon="flask" disabled={reading} onClick={() => void addFiles(exampleFiles(), true)}>Try an example</Button>
          </div>
        </section>
      )}
      {hasData && !analyzing && (
        <>
          <StatRow ariaLabel="Import counts">
            <Stat label="Parsed" value={raw.length} note={`${files.length} source ${files.length === 1 ? "file" : "files"}`} />
            <Stat label="Skipped" value={skipped} tone={skipped ? "warning" : "default"} />
            <Stat label="Duplicates" value={duplicates} note="By DOI or PMID" />
            <Stat label="Unique" value={records.length} tone="primary" />
          </StatRow>
          <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
            {files.map((file, i) => (
              <div key={i}>
                <p><strong>{file.name}</strong> · {file.records.length} parsed · {file.skipped} skipped</p>
                {file.warnings.map((warning) => <p key={warning} className="text-warning">{warning}</p>)}
              </div>
            ))}
            <p className="text-on-surface-muted">The first matching record is kept. Missing identifiers can be filled from later matches. Check for duplicates without a shared identifier.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button leadingIcon="chart" disabled={!included.length || reading} onClick={() => { setAnalyzing(true); returnToTop(); }}>Analyze in browser</Button>
            {!example && <Button variant="outline" leadingIcon="plus" loading={reading} onClick={() => picker.current?.click()}>Add files</Button>}
            {canSave && !excluded.size && <SaveProject records={raw} disabled={reading} />}
          </div>
          {canSave && excluded.size > 0 && <p className="text-sm text-on-surface-muted">Exclusions apply to browser analysis and downloads. Restore all records to save the full import as a project.</p>}
          <ReferenceList records={records} excluded={excluded} onToggle={(index) => {
            const next = new Set(excluded);
            if (next.has(index)) next.delete(index);
            else next.add(index);
            setExcluded(next);
          }} />
        </>
      )}
      {analyzing && (
        <BrowserAnalysis
          records={included}
          metadata={{ imported: records.length, duplicates, skipped, excluded: excluded.size, sources: files.map((file) => file.name) }}
          onBack={() => { setAnalyzing(false); returnToTop(); }}
        />
      )}
      <ConfirmDialog
        open={clearing} title="Clear these references?" confirmLabel="Clear references" tone="danger"
        description="This clears the files and exclusions from this tab. Your original files and downloads are unchanged."
        onCancel={() => setClearing(false)} onConfirm={clear}
      />
    </div>
  );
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
      <Button variant="ghost" disabled={disabled} onClick={() => { setError(""); setOpen(true); }}>Save as project</Button>
      <ConfirmDialog
        open={open} title="Save as project?" confirmLabel="Send and save"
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
