import { useMemo, useRef, useState } from "react";
import { Button, Icon } from "@/components/ui";
import type { ReviewGroup } from "@/lib/review-project";
import { formatNames } from "@/lib/references";
import { MAX_REASON, type ReviewProject } from "@/lib/project-types";
import { evidenceRows, searchText, termKey, type EvidenceRow } from "@/lib/evidence";
import { papersWithKeyword } from "@/lib/local-analysis";
import { KeywordMap, keywordTone } from "./keyword-map";
import { AddFinding, Findings, ResearchEditor, type Edit, type EditorTarget } from "./research-notes";
import { EvidenceMatrix, Citation } from "./evidence-matrix";
import { Extraction } from "./extraction";
import { initialFilters } from "./review-session";

const PAGE_SIZE = 10;
type Filters = typeof initialFilters;

function themeLabels(findings: ReviewProject["findings"]) {
  const labels = new Map<string, string>();
  for (const { theme } of findings) {
    if (theme) labels.set(termKey(theme), theme);
  }
  return labels;
}

interface ListProps {
  groups: ReviewGroup[];
  excluded: Map<string, string>;
  latestBatch: number;
  project: ReviewProject;
  onChange: (next: ReviewProject, message?: string) => void;
  matrix: boolean;
  filters: Filters;
  setFilters: (next: Filters) => void;
  blocked: boolean;
  guiding: boolean;
  dismissGuide: () => void;
  viewMatrix: () => void;
}

export function ReferenceList({ groups, excluded, latestBatch, project, onChange, matrix, filters, setFilters, blocked,
  guiding, dismissGuide, viewMatrix }: ListProps) {
  const { query, filter, keyword, theme, page, expanded } = filters;
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [editingReason, setEditingReason] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const filterControl = useRef<HTMLSelectElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => evidenceRows(groups, project.findings, project.studies), [groups, project.findings, project.studies]);
  const index = useMemo(() => new Map(rows.map(row => [row.group.id, searchText(row)])), [rows]);
  const topics = useMemo(() => Array.from(themeLabels(project.findings).values()).sort(), [project.findings]);
  const keywordPapers = useMemo(() => keyword
    ? new Set(papersWithKeyword(groups.map(g => g.record), keyword)) : null, [groups, keyword]);
  const term = termKey(query);
  const matchesSearch = (id: string) => !term || index.get(id)?.includes(term) || termKey(excluded.get(id) ?? "").includes(term);
  const matches = rows.filter(({ group, findings, imported }) => {
    if ((matrix || keyword || filter === "included") && excluded.has(group.id)) return false;
    if (filter === "excluded" && !excluded.has(group.id)) return false;
    if (filter === "new" && group.batchId !== latestBatch) return false;
    if (filter === "noted" && !findings.length && !imported.length) return false;
    if (theme && !findings.some(f => f.theme && termKey(f.theme) === termKey(theme))) return false;
    if (keywordPapers && !keywordPapers.has(group.record)) return false;
    // The reason itself can be the only search hit. Keep its input mounted until blur.
    return editingReason === group.id || matchesSearch(group.id);
  });
  const last = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const start = Math.min(page, last) * PAGE_SIZE;
  const visible = matches.slice(start, start + PAGE_SIZE);
  const first = guiding && !matrix && !blocked && !query && !keyword && !theme && filter === "all" && !start
    ? visible.find(row => !excluded.has(row.group.id)) : undefined;
  const hasFinding = project.findings.length === 1 && first?.findings.length === 1;
  const showGuide = first && !project.studies.length && (!project.findings.length || hasFinding);
  const guideAction = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLElement>(null);
  const update = (patch: Partial<Filters>) => setFilters({ ...filters, page: 0, ...patch });
  const selectKeyword = (value: string) => {
    update({ keyword: value, query: "", theme: "", filter: "all" });
    if (mapOpen) {
      setMapOpen(false);
      search.current?.focus({ preventScroll: true });
    }
  };

  function saveResearch(next: ReviewProject, message: string) {
    if (editor?.guided && next.findings.length === 1) {
      requestAnimationFrame(() => guideAction.current?.querySelector("button")?.focus());
    }
    if (theme && next.findings !== project.findings) {
      const selected = themeLabels(next.findings).get(termKey(theme)) ?? "";
      if (selected !== theme) update({ theme: selected });
    }
    setEditor(null);
    onChange(next, message);
  }

  function finishReason(id: string) {
    setEditingReason(null);
    if (!matchesSearch(id)) {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) search.current?.focus();
      });
    }
  }

  function toggle(groupId: string, position: number) {
    const exclusions = excluded.has(groupId)
      ? project.exclusions.filter(item => item.groupId !== groupId)
      : [...project.exclusions, { groupId }];
    onChange({ ...project, exclusions });
    if (filter !== "included" && filter !== "excluded" && !keyword) return;
    requestAnimationFrame(() => {
      const actions = list.current?.querySelectorAll<HTMLButtonElement>("[data-decision]");
      if (actions?.length) actions[Math.min(position, actions.length - 1)].focus();
      else filterControl.current?.focus();
    });
  }

  return (
    <div className={matrix ? "" : "grid items-start gap-3 lg:grid-cols-[minmax(0,1.9fr)_minmax(21rem,1fr)] lg:gap-10 xl:gap-14"}>
      {first && showGuide && <div ref={guideAction}
        className="relative flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg bg-primary-container/40 py-3 pl-4 pr-12 lg:col-span-2">
        <div className="min-w-0 flex-[1_1_21rem] text-sm">
          <p className="font-semibold">{hasFinding ? "Your first finding is saved in this tab"
            : project.example ? "Practice recording one finding" : "Record your first finding"}</p>
          <p className="mt-1 text-on-surface-muted">{hasFinding ? (project.example
            ? "Use Edit study to fill the other columns. Choose Leave example to start with your papers."
            : "Use Edit study to fill the other columns. Download your project to keep your work.")
            : first.byId.get(first.group.preferredId)?.record.abstract ? "Read the abstract, record one result and note where you found it."
            : "Open the paper alongside BibMedEd and record one result with its page or section."}</p>
        </div>
        {hasFinding ? <Button className="bg-primary! text-on-primary! hover:bg-primary-hover!" trailingIcon="arrowRight" onClick={() => {
          viewMatrix();
          requestAnimationFrame(() => {
            const cell = results.current?.querySelector<HTMLElement>("[data-has-finding]");
            if (!cell) return;
            cell.focus({ preventScroll: true });
            if (cell.getBoundingClientRect().bottom + window.scrollY <= window.innerHeight) window.scrollTo(0, 0);
            else cell.scrollIntoView({ block: "center" });
          });
        }}>See in matrix</Button> :
          <Button className="bg-primary! text-on-primary! hover:bg-primary-hover!" trailingIcon="arrowRight" onClick={() => setEditor({
            row: first, sourceId: first.group.preferredId, kind: "finding", guided: true,
          })}>Start with paper {first.number}</Button>}
        <button type="button" className="absolute right-0 top-0 grid size-11 place-items-center text-on-surface-muted"
          aria-label="Dismiss getting started tip" onClick={() => { dismissGuide(); search.current?.focus(); }}>
          <Icon name="close" size={16} />
        </button>
      </div>}
      {!matrix && <div className={`min-w-0 lg:col-start-2 ${showGuide ? "lg:row-start-2" : "lg:row-start-1"}`}>
        <button type="button" className="flex w-full items-center gap-2 rounded-md bg-surface-sunken px-3 font-semibold text-primary lg:hidden"
          aria-expanded={mapOpen} aria-controls="topic-map" onClick={() => setMapOpen(!mapOpen)}>
          <Icon name="network" /> Keyword map <Icon name="chevronRight" className={"ml-auto " + (mapOpen ? "rotate-90" : "")} />
        </button>
        <div id="topic-map" className={mapOpen ? "mt-2 lg:mt-0" : "hidden lg:block"}>
          <KeywordMap groups={groups} excluded={excluded} active={keyword} onSelect={selectKeyword} />
        </div>
      </div>}
      <section ref={results} aria-label={matrix ? "Study comparison" : "References"} className={`min-w-0 ${showGuide ? "lg:row-start-2" : "lg:row-start-1"}`}>
        <div className="flex flex-wrap gap-2">
          <div className="relative flex min-w-0 flex-[1_1_11.25rem] max-[370px]:basis-full items-center">
            <Icon name="search" className="pointer-events-none absolute left-3 text-on-surface-muted" />
            <input ref={search} className="field min-w-0 ps-10!" type="search" aria-label="Search references"
              placeholder="Search papers" title="Search references, other copies, keywords, findings and notes" value={query} onChange={event => update({ query: event.target.value })} />
          </div>
          <select ref={filterControl} className="field min-w-0 flex-[0_1_15.5rem] max-[500px]:basis-full" aria-label="Show references" value={filter}
            onChange={event => update({ filter: event.target.value, keyword: "" })}>
            <option value="all">{matrix ? "All included papers" : "All references"}</option>
            <option value="new">New papers · latest batch</option>
            {!matrix && <option value="included">In analysis</option>}
            {!matrix && <option value="excluded">Excluded</option>}
            <option value="noted">With notes</option>
          </select>
          {(topics.length > 0 || theme) && <select className="field min-w-0 max-w-full flex-[0_1_11rem]" aria-label="Filter by theme" value={theme}
            onChange={event => update({ theme: event.target.value })}>
            <option value="">All themes</option>
            {topics.map(t => <option key={t}>{t}</option>)}
          </select>}
        </div>
        <div className="mt-1 flex min-h-6 flex-wrap items-center justify-between gap-x-3 text-sm text-on-surface-muted">
          <p aria-live="polite" className="[overflow-wrap:anywhere]">
            {keyword && <strong>{keyword} · </strong>}
            {matches.length ? (start + 1) + "–" + Math.min(start + PAGE_SIZE, matches.length) + " of " + matches.length : "No matching references."}
          </p>
          {(query || keyword || theme || filter !== "all") && <button className="font-semibold text-primary underline" onClick={() => {
            setFilters(initialFilters); search.current?.focus();
          }}>Clear filters</button>}
          {last > 0 && <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!start} onClick={() => update({ page: start / PAGE_SIZE - 1 })}>Previous</Button>
            <Button size="sm" variant="outline" disabled={start / PAGE_SIZE >= last} onClick={() => update({ page: start / PAGE_SIZE + 1 })}>Next</Button>
          </div>}
        </div>
        {matrix && !groups.some(g => !excluded.has(g.id)) &&
          <p className="py-2">Return to Papers and restore a reference to add it to the matrix.</p>}
        {matrix ? <EvidenceMatrix rows={visible} matches={matches} edit={setEditor} example={project.example} blocked={blocked}
          toolbar={<Extraction project={project} page={visible} matches={matches} blocked={blocked} onChange={onChange} />} /> :
          <ol ref={list} start={start + 1} className="mt-1 rule-t">
            {visible.map((row, position) => {
              const { id, record: r } = row.group;
              const out = excluded.has(id);
              return (
                <li key={id} className="rule-b grid grid-cols-[auto_minmax(0,1fr)] gap-2 py-4 sm:gap-4 sm:py-5">
                  <span className="font-display text-lg leading-snug text-on-surface-muted sm:text-xl">{row.number}</span>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <div className="flex items-start justify-between gap-x-2">
                      <h3 className="min-w-0 flex-1 text-[1.42rem] leading-tight sm:text-[1.55rem]">
                        {out && <span className="eyebrow block text-warning">Excluded</span>}{r.title}
                      </h3>
                      <button data-decision className="-my-2 inline-flex shrink-0 items-center gap-1 text-sm text-on-surface-muted hover:text-primary"
                        onClick={() => toggle(id, position)}>
                        <Icon name={out ? "refresh" : "xCircle"} size={16} />{out ? "Restore" : "Exclude"}<span className="sr-only"> {r.title}</span>
                      </button>
                    </div>
                    <Citation row={row} example={project.example} />
                    <div className="mt-1 flex flex-wrap items-center gap-x-2">
                      {r.keywords.slice(0, 3).map((text, i) => (
                        <button key={i} type="button" disabled={out} aria-pressed={termKey(keyword) === termKey(text)}
                          className="min-w-0 text-left text-xs font-semibold aria-pressed:underline" onClick={() => selectKeyword(termKey(keyword) === termKey(text) ? "" : text)}>
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-sunken px-2 py-1 text-on-surface [overflow-wrap:anywhere]">
                            <span className={"size-2 shrink-0 rounded-full bg-current " + keywordTone(text)} />{text}
                          </span>
                        </button>
                      ))}
                      <div className="ml-auto"><AddFinding row={row} edit={setEditor} /></div>
                    </div>
                    <Findings row={row} edit={setEditor} />
                    <SourceDetails row={row} edit={setEditor} open={expanded.has(id)} term={term} toggle={() => {
                      const next = new Set(expanded);
                      if (expanded.has(id)) next.delete(id);
                      else next.add(id);
                      setFilters({ ...filters, expanded: next });
                    }} />
                    {out && <label className="block pt-2 text-sm">Exclusion reason (optional)<span className="sr-only"> for {r.title}</span>
                      <input className="field mt-1" maxLength={MAX_REASON} value={excluded.get(id)}
                        onFocus={() => setEditingReason(id)} onBlur={() => finishReason(id)}
                        onKeyDown={event => {
                          if (term && event.key === "Enter" && !event.nativeEvent.isComposing) search.current?.focus();
                        }}
                        onChange={event => {
                          const reason = event.target.value;
                          const exclusions = project.exclusions.map(item => item.groupId !== id ? item :
                            reason.trim() ? { groupId: id, reason } : { groupId: id });
                          onChange({ ...project, exclusions });
                        }} />
                    </label>}
                  </div>
                </li>
              );
            })}
          </ol>}
      </section>
      {editor && <ResearchEditor target={editor} project={project} themes={topics} onClose={() => setEditor(null)} onSave={saveResearch} />}
    </div>
  );
}

function SourceDetails({ row, open, term, toggle, edit }: {
  row: EvidenceRow; open: boolean; term: string; toggle: () => void; edit: Edit;
}) {
  const { group, imported } = row;
  const otherMatch = term && group.members.some(m => m.id !== group.preferredId &&
    termKey([m.record.title, m.record.abstract, ...m.record.keywords, ...m.record.authors, ...m.record.notes ?? []].join(" ")).includes(term));
  return (
    <div className="text-sm text-on-surface-muted">
      {!!imported.length && <details open={term && imported.some(n => termKey(n.text).includes(term)) ? true : undefined}>
        <summary className="py-2 font-semibold text-primary">Imported notes ({imported.length})</summary>
        {imported.map(({ member, text }, i) => <div key={i} className="mb-2 border-l-2 border-outline pl-3">
          <span className="text-xs">{member.id} · {member.sourceName}</span>
          <p className="whitespace-pre-wrap">{text}</p>
        </div>)}
      </details>}
      <button className="inline-flex items-center gap-1 font-semibold text-primary" aria-expanded={open} onClick={toggle}>
        <Icon name="chevronRight" size={15} className={open ? "rotate-90" : ""} />
        More details{otherMatch ? " · Match in another copy" : group.members.length > 1 ? " · " + group.members.length + " copies" : ""}
      </button>
      {open && group.members.map(({ id, record, sourceName }) => (
        <div key={id} className="mb-3 space-y-1 border-l-2 border-outline pl-3">
          <p className="text-xs">{id} · {sourceName} · {formatNames[record.format]}{id === group.preferredId && " · Preferred"}</p>
          {id !== group.preferredId && <p className="font-semibold">{record.title}</p>}
          <p className="leading-relaxed">{record.abstract || "No abstract in this record."}</p>
          {!!record.keywords.length && <p>{record.keywords.join(" · ")}</p>}
          {id !== group.preferredId && <button className="font-semibold text-primary" onClick={() => edit({ row, sourceId: id, kind: "finding" })}>Add note to copy {id}</button>}
        </div>
      ))}
    </div>
  );
}
