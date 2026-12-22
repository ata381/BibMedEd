import { useMemo, useState } from "react";
import { Icon } from "@/components/ui";
import { analyzeReferences, papersWithKeyword, type Frequency } from "@/lib/local-analysis";
import type { ReviewGroup } from "@/lib/review-project";

type Props = {
  groups: ReviewGroup[];
  excluded: Map<string, string>;
  active: string;
  onSelect: (label: string) => void;
};

const pageSize = 6;
const tones = [
  "text-indigo-700 [.dark_&]:text-indigo-300", "text-accent", "text-primary",
  "text-chart-5", "text-warning",
];
const keyOf = (s: string) => s.normalize().trim().replace(/\s+/g, " ").toLowerCase();

export function keywordTone(label: string) {
  let hash = 0;
  for (const char of keyOf(label)) hash = (hash * 17 + char.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length];
}

function connections(papers: ReviewGroup[], keywords: Frequency[]) {
  if (!keywords.length || papers.length > pageSize || keywords.length > pageSize ||
      keywords.some(k => k.label.length > 24) || keywords.reduce((n, k) => n + k.count, 0) > 12) return null;
  const records = papers.map(p => p.record);
  const rows = keywords.map(({ label }) => {
    const matches = new Set(papersWithKeyword(records, label));
    const targets = records.flatMap((record, i) => matches.has(record) ? [i] : []);
    return { label, targets, center: targets.reduce((a, b) => a + b, 0) / targets.length };
  }).sort((a, b) => a.center - b.center);
  const sources = papers.map((_, i) => rows.flatMap((row, j) => row.targets.includes(i) ? [j] : []));
  const height = 52 * Math.max(rows.length, papers.length);
  const width = Math.min(10, 30 / Math.max(...rows.map(row => row.targets.length), ...sources.map(s => s.length)));
  const port = (index: number, total: number, links: number[], link: number) =>
    height * (index + 0.5) / total + (links.indexOf(link) - (links.length - 1) / 2) * (width + 2);
  return { rows, height, width, sources, port };
}

export function KeywordMap({ groups, excluded, active, onSelect }: Props) {
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const { papers, numbers, keywords, chart, coverage } = useMemo(() => {
    const papers = groups.filter(g => !excluded.has(g.id));
    const numbers = groups.flatMap((g, i) => excluded.has(g.id) ? [] : [String(i + 1).padStart(2, "0")]);
    const { keywords, missing, citations } = analyzeReferences(papers.map(g => g.record));
    const coverage = [
      { name: "Keywords", count: papers.length - missing.keywords },
      { name: "DOI", count: papers.filter(g => g.record.doi).length },
      { name: "Citation counts", count: citations.known },
    ];
    return { papers, numbers, keywords, chart: connections(papers, keywords), coverage };
  }, [groups, excluded]);
  const selected = keyOf(active);
  const term = keywords.length > pageSize ? keyOf(query) : "";
  const options = useMemo(() => term ? keywords.filter(row => keyOf(row.label).includes(term)) : keywords, [keywords, term]);
  const start = Math.min(offset, Math.max(0, Math.ceil(options.length / pageSize) - 1) * pageSize);
  const total = papers.length;
  const shared = chart?.rows.find(row => selected ? keyOf(row.label) === selected : row.targets.length > 1);
  const topic = (label: string, count: number, targets?: number[]) => {
    const pressed = selected === keyOf(label);
    return (
      <button key={label} type="button" aria-pressed={pressed} onClick={() => onSelect(pressed ? "" : label)}
        className="flex items-center min-h-11 w-full min-w-0 gap-2 text-sm text-left font-medium cursor-pointer hover:underline aria-pressed:underline underline-offset-4 aria-pressed:font-bold">
        <span aria-hidden="true" className={`w-2 h-2 rounded-full bg-current shrink-0 ${keywordTone(label)}`} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
        <span className="ml-auto tabular-nums text-on-surface-muted">{count}</span>
        <span className="sr-only"> {count === 1 ? "paper" : "papers"} {targets?.map(i => numbers[i]).join(", ")}</span>
      </button>
    );
  };
  return (
    <div className="space-y-6 min-w-0">
      <figure className="min-w-0 rounded-lg border border-divider bg-primary-container/30 p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-2xl leading-tight">Keyword map</h2>
          <span className="font-display italic text-on-surface-muted">Fig. 1</span>
        </div>
        <p className="mt-2 text-sm text-on-surface-muted">
          {!total ? "Restore a paper to see its keywords." : !keywords.length ? "No keywords supplied for the included papers." :
            "Select a keyword to see its papers."}
        </p>
        {chart ? (
          <div className="grid grid-cols-[52%_minmax(0,1fr)_auto] gap-x-2 gap-y-2 mt-5">
            <div className="text-2xs uppercase tracking-widest font-bold text-on-surface-muted">Keyword</div>
            <div className="col-span-2 text-right text-2xs uppercase tracking-widest font-bold text-on-surface-muted">Paper</div>
            <div className="grid auto-rows-fr min-w-0" style={{ minHeight: chart.height / 16 + "rem" }}>
              {chart.rows.map(row => topic(row.label, row.targets.length, row.targets))}
            </div>
            <div className="relative min-w-0" aria-hidden="true">
              <svg className="absolute inset-0 w-full h-full" viewBox={`0 0 100 ${chart.height}`} preserveAspectRatio="none">
                {chart.rows.map(({ label, targets }, row) => (
                  <g key={label} stroke="currentColor" fill="none" strokeWidth={chart.width}
                    className={keywordTone(label)} opacity={selected && selected !== keyOf(label) ? 0.17 : 0.93}>
                    {targets.map(i => {
                      const y1 = chart.port(row, chart.rows.length, targets, i);
                      const y2 = chart.port(i, total, chart.sources[i], row);
                      return <path key={i} d={`M0 ${y1} C45 ${y1} 55 ${y2} 100 ${y2}`} />;
                    })}
                  </g>
                ))}
              </svg>
            </div>
            <div aria-hidden="true" className="grid auto-rows-fr items-center">
              {numbers.map((number, i) => (
                <span key={number} className={`numeral text-lg text-center border rounded-md bg-surface-raised min-w-10 px-1 py-2 ${shared && selected && shared.targets.includes(i) ? "border-primary" : "border-outline"}`}>
                  {number}
                </span>
              ))}
            </div>
          </div>
        ) : keywords.length > 0 && (
          <div className="mt-3">
            {keywords.length > pageSize && (
              <input aria-label="Filter keyword map" type="search" className="field mb-2" placeholder="Find a keyword"
                value={query} onChange={event => { setQuery(event.target.value); setOffset(0); }} />
            )}
            {options.slice(start, start + pageSize).map(({ label, count }) => topic(label, count))}
            {!options.length && <p role="status" className="text-sm">No matching keywords.</p>}
            {options.length > pageSize && (
              <div className="flex flex-wrap gap-2 items-center justify-between text-sm">
                <span role="status" className="tabular-nums">{start + 1}–{Math.min(start + pageSize, options.length)} of {options.length}</span>
                <div className="flex gap-1">
                  <button type="button" className="size-11 grid place-items-center cursor-pointer disabled:opacity-40"
                    aria-label="Previous keywords" disabled={!start} onClick={() => setOffset(start - pageSize)}><Icon name="chevronLeft" /></button>
                  <button type="button" className="size-11 grid place-items-center cursor-pointer disabled:opacity-40"
                    aria-label="Next keywords" disabled={start + pageSize >= options.length} onClick={() => setOffset(start + pageSize)}><Icon name="chevronRight" /></button>
                </div>
              </div>
            )}
          </div>
        )}
        {active ? (
          <figcaption className="rule-t mt-3">
            <button type="button" onClick={() => onSelect("")} className="flex items-center gap-2 min-h-11 text-sm text-primary font-semibold cursor-pointer text-left [overflow-wrap:anywhere]">
              <Icon name="close" size={16} />Clear keyword “{active}”
            </button>
          </figcaption>
        ) : shared && (
          <figcaption className="rule-t mt-3 pt-3 flex items-start gap-2 text-sm text-on-surface-muted [overflow-wrap:anywhere]">
            <Icon name="network" size={17} className="mt-0.5" />
            Papers {new Intl.ListFormat("en").format(shared.targets.map(i => numbers[i]))} share the keyword {shared.label}.
          </figcaption>
        )}
      </figure>
      {total > 0 && (
        <section className="px-1 text-sm">
          <h2 className="text-xl mb-2">Data coverage</h2>
          <dl>
            {coverage.map(({ name, count }) => (
              <div key={name} className="grid grid-cols-[1fr_auto] items-center gap-2 py-1.5">
                <dt>{name}</dt>
                <dd className="flex gap-3 items-center tabular-nums">
                  <span className="flex gap-1 w-16 sm:w-20" aria-hidden="true">
                    {total <= 10 ? papers.map((p, i) => <span key={p.id} className={`flex-1 rounded-xs h-1.5 ${i < count ? "bg-primary" : "bg-divider"}`} />) :
                      <span className="w-full bg-divider rounded-xs"><span className="block h-1.5 bg-primary rounded-xs" style={{ width: count * 100 / total + "%" }} /></span>}
                  </span>
                  <span>{count} / {total}</span>
                </dd>
              </div>
            ))}
          </dl>
          {coverage[2].count < total && <p className="mt-2 text-on-surface-muted">Missing citation counts are unknown.</p>}
        </section>
      )}
    </div>
  );
}
