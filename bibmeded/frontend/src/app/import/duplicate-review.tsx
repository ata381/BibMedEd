import { useId, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, ConfirmDialog } from "@/components/ui";
import type { ReviewProject } from "@/lib/project-types";
import { formatNames } from "@/lib/references";
import {
  decideReview, type resolveProject, type ReviewConflict, type ReviewGroup, type ReviewMember,
} from "@/lib/review-project";

type ReviewProps = {
  project: ReviewProject;
  view: ReturnType<typeof resolveProject>;
  onChange: (project: ReviewProject) => void;
};

type Change = (action: Parameters<typeof decideReview>[1], message: string) => void;

function preferred(group: ReviewGroup) {
  return group.members.find((member) => member.id === group.preferredId)!;
}

function CopyDetails({ member, label }: { member: ReviewMember; label: string }) {
  const { record } = member;
  return (
    <div className="space-y-2 text-sm text-on-surface-muted [overflow-wrap:anywhere]">
      <Badge tone={label === "Preferred" ? "primary" : "neutral"}>{label}</Badge>
      <p><strong>{formatNames[record.format]}</strong> · File {member.sourceId} · {member.sourceName} · Entry {member.ordinal}</p>
      <h3 className="text-xl leading-snug text-on-surface">{record.title}</h3>
      <p>{record.authors.join(" · ") || "Authors unavailable"}</p>
      <p>{record.journal || "Journal unavailable"} · {record.year ?? "Undated"} · {record.citations === null ? "Citations unknown" : `${record.citations} ${record.citations === 1 ? "citation" : "citations"}`}</p>
      <p>DOI {record.doi ?? "—"} · PMID {record.pmid ?? "—"}</p>
      {record.keywords.length > 0 && <p>{record.keywords.join(" · ")}</p>}
      {record.notes?.map((text, i) => <p key={i} className="whitespace-pre-wrap"><strong>Imported note · </strong>{text}</p>)}
      {record.abstract ? (
        <details>
          <summary className="cursor-pointer font-semibold text-primary">Abstract<span className="sr-only"> for {record.title}</span></summary>
          <p className="mt-2 leading-relaxed">{record.abstract}</p>
        </details>
      ) : <p>No abstract</p>}
    </div>
  );
}

const explanations = {
  bridge: "The DOI and PMID match different papers. Choose where to put this copy. The two existing papers will stay separate.",
  mismatch: "One identifier matches, but another disagrees. Check the paper before deciding.",
  split: "An earlier review decision makes this match uncertain. Check which paper it belongs to.",
};

function ResolveConflict({ conflict, groups, status, change, separate }: {
  conflict: ReviewConflict;
  groups: Map<string, ReviewGroup>;
  status: (id: string) => string;
  change: Change;
  separate: () => void;
}) {
  const name = useId();
  const [target, setTarget] = useState("");
  const [start, setStart] = useState(0);
  const { member, candidateGroupIds: ids } = conflict;
  const pageSize = 6;
  function showCandidates(offset: number) {
    setStart(offset);
    setTarget("");
  }
  return (
    <>
      <p className="font-semibold text-warning">{explanations[conflict.reason]}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <CopyDetails member={member} label="Needs review" />
        <fieldset className="min-w-0 space-y-3">
          <legend className="mb-2 font-semibold">Which paper does this copy belong to?</legend>
          {ids.slice(start, start + pageSize).map((id) => {
            const group = groups.get(id)!;
            const copy = preferred(group);
            const { doi, pmid, title } = group.record;
            return (
              <label key={id} className="flex items-start gap-3 cursor-pointer text-sm [overflow-wrap:anywhere]">
                <input type="radio" name={name} checked={target === id} onChange={() => setTarget(id)} className="mt-1 shrink-0 accent-primary" />
                <span>
                  <strong className="block">Match with {title}</strong>
                  {formatNames[copy.record.format]} · File {copy.sourceId} · {copy.sourceName} · Entry {copy.ordinal} · {status(id)}
                  <span className="block text-on-surface-muted">DOI {doi ?? "—"} · PMID {pmid ?? "—"}</span>
                </span>
              </label>
            );
          })}
          {ids.length > pageSize && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Button variant="outline" size="sm" disabled={!start} onClick={() => showCandidates(start - pageSize)}>Previous papers</Button>
              <span role="status">{start + 1}–{Math.min(ids.length, start + pageSize)} of {ids.length}</span>
              <Button variant="outline" size="sm" disabled={start + pageSize >= ids.length} onClick={() => showCandidates(start + pageSize)}>More papers</Button>
            </div>
          )}
          <label className="flex items-center gap-3 cursor-pointer font-semibold text-sm">
            <input type="radio" name={name} checked={target === member.id} onChange={() => setTarget(member.id)} className="accent-primary" />
            Keep separate
          </label>
          <p className="text-sm text-on-surface-muted">Matching applies the selected paper’s screening decision to this copy.</p>
          <Button size="sm" disabled={!target} onClick={() => target === member.id ? separate() : change(
            { type: "assign", recordId: member.id, targetGroupId: target, confirmReconcile: true },
            "Copy matched. Existing screening decisions were preserved.",
          )}>Apply decision</Button>
        </fieldset>
      </div>
    </>
  );
}

export function DuplicateReview({ project, view, onChange }: ReviewProps) {
  const panelId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"split" | "undo" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const items = useMemo(() => view.groups.flatMap((group) => group.members
    .filter((member) => member.originalGroupId !== member.id)
    .map((member) => ({ member, group }))), [view]);
  if (!items.length) return null;

  const open = selected !== null;
  const index = Math.max(0, items.findIndex(({ member }) => member.id === selected));
  const { member, group } = items[index];
  const conflictIndex = view.conflicts.findIndex((item) => item.member.id === member.id);
  const conflict = view.conflicts[conflictIndex];
  const nextConflict = view.conflicts[conflictIndex + 1] ?? view.conflicts[0];
  const assigned = project.assignments.some((entry) => entry.recordId === member.id);
  const split = member.id === group.id;
  const original = view.groups.find((item) => item.id === member.originalGroupId)!;
  const comparison = split ? original : group;
  const chosen = group.preferredId === member.id && !split;
  const other = chosen ? group.members[0] : preferred(comparison);
  const separated = project.assignments.filter((entry) => entry.targetGroupId === entry.recordId).length;
  const matches = items.length - separated;
  const groupedPapers = view.groups.filter(item => item.members.length > 1).length;
  const undoLabel = split ? "Undo separation" : "Undo match";

  function status(id: string) {
    const exclusion = project.exclusions.find((entry) => entry.groupId === id);
    return exclusion ? (exclusion.reason ? `Excluded (${exclusion.reason})` : "Excluded") : "In analysis";
  }

  function focusHeading() {
    requestAnimationFrame(() => heading.current?.focus());
  }

  function show(id: string | null) {
    setSelected(id);
    setError("");
    setMessage("");
    if (id) focusHeading();
  }

  const change: Change = (action, text) => {
    setConfirm(null);
    setMessage("");
    try {
      onChange(decideReview(project, action));
      setMessage(text);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the match. Review the other decisions and try again.");
    }
    focusHeading();
  };

  return (
    <Card as="section" aria-label="Duplicate review" padding={open ? "sm" : "none"} className={open ? "" : "border-0! bg-transparent!"}>
      <div className="flex flex-wrap items-center gap-x-3">
        <p className="text-sm font-semibold" role="status">
          <span className="max-sm:sr-only">{groupedPapers} {groupedPapers === 1 ? "paper" : "papers"} with multiple copies · </span>{matches} {matches === 1 ? "match" : "matches"}{separated > 0 && ` · ${separated} kept separate`}
          {view.conflicts.length > 0 && <span className="text-warning"> · {view.conflicts.length} unresolved</span>}
        </p>
        <Button size="sm" variant="ghost" className="text-primary! underline" aria-expanded={open} aria-controls={panelId}
          onClick={() => show(open ? null : view.conflicts[0]?.member.id ?? items[0].member.id)}>
          {open ? "Hide matches" : "Review matches"}
        </Button>
      </div>
      {view.conflicts.length > 0 && <p id="review-required" className="mt-2 text-sm text-on-surface-muted">Resolve the conflicting identifiers before analyzing or exporting. You can download your project at any time.</p>}
      <div id={panelId} hidden={!open}>
        {open && (
          <div className="mt-4 rule-t pt-4 space-y-4">
            <div className="flex flex-wrap gap-3 items-center justify-between">
              <h2 className="text-xl" ref={heading} tabIndex={-1}>Comparison {index + 1} of {items.length}</h2>
              <div className="flex flex-wrap items-center gap-2">
                {nextConflict && nextConflict !== conflict && <Button variant="secondary" size="sm" onClick={() => show(nextConflict.member.id)}>Next conflict</Button>}
                {items.length > 1 && <>
                  <Button variant="outline" size="sm" disabled={index === 0} onClick={() => show(items[index - 1].member.id)}>Previous match</Button>
                  <Button variant="outline" size="sm" disabled={index + 1 === items.length} onClick={() => show(items[index + 1].member.id)}>Next match</Button>
                </>}
              </div>
            </div>
            <p role="status" className="text-sm text-primary empty:hidden">{message}</p>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            {conflict ? (
              <ResolveConflict key={member.id} conflict={conflict} groups={new Map(view.groups.map((g) => [g.id, g]))}
                status={status} change={change} separate={() => setConfirm("split")} />
            ) : (
              <>
                <p className="text-sm text-on-surface-muted [overflow-wrap:anywhere]">
                  {assigned && !split ? "Matched by your decision" : `${split ? "Originally matched" : "Matched"} by ${member.matchedBy.map(key => key.toUpperCase()).join(" and ")}`} · {status(comparison.id)}
                  {split && ` · Separate copy · ${status(member.id)}`}
                </p>
                <div className="grid gap-5 lg:grid-cols-2" key={member.id}>
                  <CopyDetails member={other} label={chosen ? "First copy" : "Preferred"} />
                  <CopyDetails member={member} label={split ? "Separate paper" : chosen ? "Preferred" : "Other copy"} />
                </div>
                {!split && <p className="text-sm text-on-surface-muted [overflow-wrap:anywhere]">
                  Changing the preferred copy keeps the paper’s identifiers and screening decision. Analysis uses the chosen abstract and keywords. Notes stay linked to their source copies.
                  {" "}DOI {group.record.doi ?? "—"} · PMID {group.record.pmid ?? "—"}
                </p>}
                <div className="flex flex-wrap gap-2">
                  {!split && (
                    <Button size="sm" onClick={() => change(
                      { type: "prefer", groupId: group.id, preferredId: chosen ? group.id : member.id },
                      "Preferred copy updated. Screening decision unchanged.",
                    )}>
                      {chosen ? "Restore first copy" : "Use this copy"}
                      <span className="sr-only"> {chosen ? other.record.title : member.record.title}</span>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setConfirm(assigned ? "undo" : "split")}>
                    {assigned ? undoLabel : "Keep separate"}<span className="sr-only"> {member.record.title}</span>
                  </Button>
                </div>
              </>
            )}
            <ConfirmDialog
              open={!!confirm} onCancel={() => setConfirm(null)}
              title={confirm === "split" ? "Keep this copy separate?" : undoLabel + "?"}
              confirmLabel={confirm === "split" ? "Separate copy" : undoLabel}
              description={<div className="[overflow-wrap:anywhere] space-y-2">
                <p className="font-semibold">{member.record.title}</p>
                {confirm === "split" ? (
                  <p>This will be a separate paper with the original screening decision of <strong>{status(original.id)}</strong>.</p>
                ) : (
                  <p>This removes the current match decision. The copy will follow the original paper’s decision of <strong>{status(original.id)}</strong>.
                    {split && <> Its separate decision of <strong>{status(member.id)}</strong> will be discarded.</>}
                  </p>
                )}
                {chosen && <p>The first copy will become preferred again.</p>}
              </div>}
              onConfirm={() => confirm === "split"
                ? change({ type: "assign", recordId: member.id, targetGroupId: member.id }, "Copy kept as a separate paper.")
                : change({ type: "undo", recordId: member.id, confirmReconcile: true }, "Match decision removed.")}
            />
          </div>
        )}
      </div>
    </Card>
  );
}
