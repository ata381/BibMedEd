import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import type { ReviewGroup } from "@/lib/review-project";
import { formatNames } from "@/lib/references";
import { MAX_REASON } from "@/lib/project-types";

const PAGE_SIZE = 10;

interface ListProps {
  groups: ReviewGroup[];
  excluded: Map<string, string>;
  latestBatch: number;
  onToggle: (id: string) => void;
  onReason: (id: string, value: string) => void;
}

export function ReferenceList({ groups, excluded, latestBatch, onToggle, onReason }: ListProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const filterControl = useRef<HTMLSelectElement>(null);
  const search = useMemo(() => groups.map(({ record: r }) =>
    [r.title, r.journal, r.year, r.doi, r.pmid, ...r.authors, ...r.keywords, r.abstract].join(" ").toLowerCase()
  ), [groups]);
  const term = query.trim().toLowerCase();
  const matches = groups.filter(({ id, batchId }, i) => {
    if (filter === "new" && batchId !== latestBatch) return false;
    if (filter === "included" && excluded.has(id)) return false;
    if (filter === "excluded" && !excluded.has(id)) return false;
    return search[i].includes(term);
  });
  const last = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const start = Math.min(page, last) * PAGE_SIZE;

  function toggle(id: string, position: number) {
    onToggle(id);
    if (filter !== "included" && filter !== "excluded") return;
    requestAnimationFrame(() => {
      const actions = list.current?.querySelectorAll<HTMLButtonElement>("li > button");
      if (actions?.length) actions[Math.min(position, actions.length - 1)].focus();
      else filterControl.current?.focus();
    });
  }

  return (
    <section aria-labelledby="records-heading" className="rule-t pt-6">
      <div className="flex flex-wrap justify-between items-baseline gap-2">
        <h2 className="text-2xl" id="records-heading">References</h2>
        <p role="status" className="text-primary font-semibold">{groups.length - excluded.size} in analysis · {excluded.size} excluded</p>
      </div>
      <p className="mt-1 mb-4 text-sm text-on-surface-muted">Filters only change this list. Excluded records stay in the project file. Analysis and reference exports include the remaining papers.</p>
      <div className="grid gap-3 lg:grid-cols-[1fr_12rem]">
        <input
          className="field" type="search" aria-label="Search references" placeholder="Search title, author, keyword, abstract, year or identifier"
          value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }}
        />
        <select ref={filterControl} className="field" aria-label="Show references" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(0); }}>
          <option value="all">All references</option>
          <option value="new">New papers · latest batch</option>
          <option value="included">In analysis</option>
          <option value="excluded">Excluded</option>
        </select>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-on-surface-muted">
        <p aria-live="polite">{matches.length ? `${start + 1}–${Math.min(start + PAGE_SIZE, matches.length)} of ${matches.length}` : "No matching references."}</p>
        {last > 0 && <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!start} onClick={() => setPage(Math.min(page, last) - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={page >= last} onClick={() => setPage(page + 1)}>Next</Button>
        </div>}
      </div>
      <ol ref={list} start={start + 1} className="mt-3 rule-t">
        {matches.slice(start, start + PAGE_SIZE).map(({ record: r, id }, position) => (
          <li key={id} className="rule-b flex flex-col lg:flex-row items-start gap-3 py-5">
            <div className="min-w-0 w-full flex-1 space-y-1 text-sm text-on-surface-muted [overflow-wrap:anywhere]">
              <p className="eyebrow">{excluded.has(id) && "Excluded · "}{formatNames[r.format]} · {r.year ?? "Undated"}{r.journal && ` · ${r.journal}`}</p>
              <h3 className="text-xl leading-snug text-on-surface">{r.title}</h3>
              {!!r.authors.length && <p>{r.authors.join(" · ")}</p>}
              {(r.doi || r.pmid) && <p>{[r.doi && `DOI ${r.doi}`, r.pmid && `PMID ${r.pmid}`].filter(Boolean).join(" · ")}</p>}
              {(r.abstract || r.keywords.length > 0) && (
                <details>
                  <summary className="cursor-pointer text-primary font-semibold py-1">More details</summary>
                  {r.abstract && <p>{r.abstract}</p>}
                  {!!r.keywords.length && <p className="mt-2">{r.keywords.join(" · ")}</p>}
                </details>
              )}
              {excluded.has(id) && (
                <label className="block pt-2">
                  Exclusion reason (optional)<span className="sr-only"> for {r.title}</span>
                  <input className="field mt-1" maxLength={MAX_REASON} value={excluded.get(id)}
                    onChange={event => onReason(id, event.target.value)} />
                </label>
              )}
            </div>
            <Button size="sm" variant={excluded.has(id) ? "secondary" : "outline"} onClick={() => toggle(id, position)}>
              {excluded.has(id) ? "Restore" : "Exclude"}<span className="sr-only"> {r.title}</span>
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
