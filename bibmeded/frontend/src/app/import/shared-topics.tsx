import { useMemo, useState } from "react";
import { Button, Card } from "@/components/ui";
import { papersWithKeyword, topicSource, type Frequency } from "@/lib/local-analysis";
import { formatNames, type ReferenceRecord } from "@/lib/references";

const PAGE_SIZE = 6;
const TOPIC_LIMIT = 50;

export function SharedTopics({ records, keywords }: { records: ReferenceRecord[]; keywords: Frequency[] }) {
  const [topic, setTopic] = useState("");
  const [query, setQuery] = useState("");
  const [start, setStart] = useState(0);
  const papers = useMemo(() => topic ? papersWithKeyword(records, topic) : [], [records, topic]);
  const shared = useMemo(() => keywords.filter(row => row.count > 1), [keywords]);
  if (!shared.length) return null;
  const term = query.trim().toLowerCase();
  const options = term ? shared.filter(row => row.label.toLowerCase().includes(term)) : shared;

  function select(value: string) {
    setTopic(value);
    setStart(0);
  }

  return (
    <Card as="section" aria-label="Shared topics" className="space-y-3">
      <h2 className="text-2xl">Shared topics</h2>
      <p className="text-sm text-on-surface-muted">
        Compare papers that share a keyword or MeSH term. Check the learners, methods, outcomes and follow-up
        before drawing conclusions. A shared term alone cannot establish agreement.
      </p>
      {shared.length > TOPIC_LIMIT && (
        <label className="block text-sm">Filter {shared.length} shared topics
          <input type="search" className="field mt-1" value={query} onChange={event => {
            setQuery(event.target.value);
            select("");
          }} />
        </label>
      )}
      <select className="field max-w-full" aria-label="Compare papers by topic" value={topic}
        onChange={event => select(event.target.value)}>
        <option value="">{options.length ? "Choose a shared topic" : "No matching topics"}</option>
        {options.slice(0, TOPIC_LIMIT).map(({ label, count }) =>
          <option key={label} value={label}>{label} · {count} papers</option>)}
      </select>
      {options.length > TOPIC_LIMIT && <p className="text-sm">Showing the first {TOPIC_LIMIT} topics. Filter to narrow the list.</p>}
      {topic && (
        <>
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <p className="font-semibold text-sm [overflow-wrap:anywhere]" role="status">
              {topic} · Papers {start + 1}–{Math.min(start + PAGE_SIZE, papers.length)} of {papers.length}
            </p>
            {papers.length > PAGE_SIZE && (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={!start} onClick={() => setStart(start - PAGE_SIZE)}>Previous papers</Button>
                <Button size="sm" variant="outline" disabled={start + PAGE_SIZE >= papers.length}
                  onClick={() => setStart(start + PAGE_SIZE)}>Next papers</Button>
              </div>
            )}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {papers.slice(start, start + PAGE_SIZE).map((paper, i) => (
              <article key={start + i} className="rule-t pt-3 space-y-2 min-w-0 text-sm [overflow-wrap:anywhere]">
                <p className="eyebrow">{formatNames[paper.format]} · {paper.year ?? "Undated"} · {topicSource(paper, topic)}</p>
                <h3 className="text-xl leading-snug">{paper.title}</h3>
                <p className="text-on-surface-muted">{[paper.authors.join(", "), paper.journal].filter(Boolean).join(" · ")}</p>
                {(paper.doi || paper.pmid) && (
                  <p>{[paper.doi && "DOI " + paper.doi, paper.pmid && "PMID " + paper.pmid].filter(Boolean).join(" · ")}</p>
                )}
                <p className="leading-relaxed">{paper.abstract || "No abstract in this record."}</p>
              </article>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
