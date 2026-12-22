import type { EvidenceSpan, Finding, StudyDetails } from "./project-types";
import type { ReviewGroup, ReviewMember } from "./review-project";
import { csvCell } from "./local-analysis";

export const columns = ["methods", "population", "outcome"] as const;

export interface EvidenceRow {
  group: ReviewGroup;
  byId: Map<string, ReviewMember>;
  number: string;
  findings: Finding[];
  studies: StudyDetails[];
  imported: { member: ReviewMember; text: string }[];
}

export function evidenceRows(groups: ReviewGroup[], findings: Finding[], studies: StudyDetails[]): EvidenceRow[] {
  const byCopy = new Map<string, EvidenceRow>();
  const rows = groups.map((group, i) => {
    const row: EvidenceRow = {
      group, byId: new Map(group.members.map(m => [m.id, m])),
      number: String(i + 1).padStart(2, "0"), findings: [], studies: [],
      imported: group.members.flatMap(member => (member.record.notes ?? []).map(text => ({ member, text }))),
    };
    for (const member of group.members) byCopy.set(member.id, row);
    return row;
  });
  for (const item of findings) byCopy.get(item.recordId)?.findings.push(item);
  for (const item of studies) byCopy.get(item.recordId)?.studies.push(item);
  return rows;
}

export const termKey = (text: string) => text.normalize().trim().replace(/\s+/g, " ").toLowerCase();

export function searchText(row: EvidenceRow) {
  return termKey([
    ...row.group.members.flatMap(({ record: r }) => [
      r.title, r.journal, r.year, r.doi, r.pmid, ...r.authors, ...r.keywords, r.abstract, ...r.notes ?? [],
    ]),
    ...row.findings.flatMap(f => [f.text, f.location, f.theme]),
    ...row.studies.flatMap(s => columns.map(key => s[key])),
  ].join(" "));
}

export function passageLabel(span: EvidenceSpan) {
  const origin = { example: "Example", browser: "Reviewed AI · Browser", server: "Reviewed AI · Server" };
  return origin[span.origin] + (span.edited ? " · Edited" : "");
}

export function passageText(row: EvidenceRow, id: string, span: EvidenceSpan) {
  // Offsets always refer to the original source copy, even after reassigning a duplicate.
  return row.byId.get(id)?.record.abstract?.slice(span.start, span.end);
}

export function hasPassages(row: EvidenceRow) {
  return row.studies.some(s => s.support) || row.findings.some(f => f.support);
}

function supportingPassages(row: EvidenceRow) {
  const passages: string[] = [];
  function add(id: string, field: string, span?: EvidenceSpan) {
    if (!span) return;
    const text = passageText(row, id, span);
    if (!text) throw new Error("Missing supporting passage.");
    passages.push(`[${id}] ${field} · ${passageLabel(span)} · Abstract “${text}”`);
  }
  for (const study of row.studies) {
    for (const key of columns) add(study.recordId, key, study.support?.[key]);
  }
  row.findings.forEach((finding, i) => add(finding.recordId, "Finding " + (i + 1), finding.support));
  return passages.join(" | ");
}

// One row per paper. Keep per-copy provenance when duplicate records have
// different metadata. Only intentional extractions go into this export.
export function evidenceCsv(rows: EvidenceRow[]) {
  const includePassages = rows.some(hasPassages);
  const header = "Paper,Title,Authors,Year,Journal,DOI,PMID,Methods,Population,Outcome,Findings,Source copies";
  const lines = [header + (includePassages ? ",Supporting passages" : "")];
  for (const row of rows) {
    const { group, number, findings, studies } = row;
    const r = group.record;
    const refs = new Set([group.preferredId, ...findings.map(f => f.recordId), ...studies.map(s => s.recordId)]);
    const copies = group.members.filter(m => refs.has(m.id)).map(({ id, record }) =>
      [id, record.title, record.doi, record.pmid].filter(Boolean).join(" · "));
    lines.push([
      number, r.title, r.authors.join("; "), r.year, r.journal, r.doi, r.pmid,
      ...columns.map(key => studies.filter(s => s[key]).map(s => "[" + s.recordId + "] " + s[key]).join(" | ")),
      findings.map(f => ["[" + f.recordId + "]", f.theme, f.quote ? "Quote" : "Note", f.text, f.location]
        .filter(Boolean).join(" · ")).join(" | "),
      copies.join(" | "),
      ...(includePassages ? [supportingPassages(row)] : []),
    ].map(csvCell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
