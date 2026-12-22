import { useMemo } from "react";
import { Button, Card, Stat, StatRow } from "@/components/ui";
import { analyzeReferences, referencesCsv, referencesReport, type Frequency, type ReportMetadata } from "@/lib/local-analysis";
import type { ReferenceRecord } from "@/lib/references";
import { download } from "./download";
import { ReferenceDownloads } from "./reference-downloads";
import { SharedTopics } from "./shared-topics";

interface AnalysisProps {
  records: ReferenceRecord[];
  metadata: ReportMetadata;
  onBack: () => void;
  onKeyword: (label: string) => void;
}

export function BrowserAnalysis({ records, metadata, onBack, onKeyword }: AnalysisProps) {
  const report = useMemo(() => analyzeReferences(records), [records]);
  const { timeline, citations, missing } = report;
  const years = timeline.map(({ year, count }) => ({ label: String(year), count }));
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button leadingIcon="download" onClick={() => download("bibmeded-report.html", "text/html", referencesReport(records, metadata))}>Download HTML report</Button>
        <Button leadingIcon="table" variant="outline" onClick={() => download("bibmeded-references.csv", "text/csv", referencesCsv(records))}>Download CSV</Button>
        <ReferenceDownloads records={records} />
        <Button leadingIcon="arrowLeft" variant="ghost" onClick={onBack}>Review references</Button>
      </div>
      <p className="text-sm text-on-surface-muted">The report includes source filenames and summary charts. The CSV contains the records in this analysis.</p>
      <StatRow ariaLabel="Analysis summary">
        <Stat label="Analyzed" value={records.length} note={`${metadata.excluded} excluded`} tone="primary" />
        <Stat label="Years" value={years.length} note={`${missing.year} undated`} />
        <Stat label="Author names" value={report.authors.length} note={`${missing.authors} without authors`} />
        <Stat label="Citations" value={citations.total ?? "—"} note={`Counts supplied for ${citations.known} of ${records.length}`} className="[overflow-wrap:anywhere]" />
      </StatRow>
      <SharedTopics records={records} keywords={report.keywords} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Chart title="Publications by year" rows={years} missing={missing.year} />
        <Chart title="Top journals" rows={report.journals.slice(0, 10)} missing={missing.journal} />
        <Chart title="Top author names" rows={report.authors.slice(0, 10)} missing={missing.authors} />
        <Chart title="Top keywords" onKeyword={onKeyword} rows={report.keywords.slice(0, 10)} missing={missing.keywords} />
      </div>
      <p className="text-sm leading-relaxed text-on-surface-muted">Bars count records. Only years present in the files appear. Rankings show up to ten labels, counted once per record regardless of case or spacing. Name variants can split one author, and different authors may share a name. Missing citation counts are unknown.</p>
    </>
  );
}

function Chart({ title, rows, missing, onKeyword }: { onKeyword?: (label: string) => void; title: string; rows: Frequency[]; missing: number }) {
  const peak = rows.reduce((max, row) => Math.max(max, row.count), 0);
  return (
    <Card as="section" className="min-w-0">
      <h2 className="text-2xl">{title}</h2>
      <p className="mt-1 mb-5 text-sm text-on-surface-muted">{missing} {missing === 1 ? "record" : "records"} missing this field</p>
      {rows.length ? (
        <ol className="space-y-3 max-h-96 overflow-auto text-sm">
          {rows.map(({ label, count }) => (
            <li key={label} className="grid grid-cols-[minmax(0,1fr)_1fr_3rem] gap-3 items-center">
              {onKeyword ?
                <button className="text-left text-primary underline [overflow-wrap:anywhere]" onClick={() => onKeyword(label)}>{label}</button> :
                <span className="[overflow-wrap:anywhere]">{label}</span>}
              <span aria-hidden="true" className="bg-surface-sunken"><span className="block h-2.5 bg-primary" style={{ width: `${100 * count / peak}%` }} /></span>
              <strong className="text-right tabular-nums">{count}</strong>
            </li>
          ))}
        </ol>
      ) : <p>No data available</p>}
    </Card>
  );
}
