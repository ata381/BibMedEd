import type { ReviewProject } from "./project-types";
import { matchReferences, type ReferenceRecord } from "./references";

export type ReviewMember = {
  id: string;
  sourceId: number;
  sourceName: string;
  ordinal: number;
  batchId: number;
  record: ReferenceRecord;
  originalGroupId: string;
  matchedBy: ("doi" | "pmid")[];
};

export type ReviewGroup = {
  id: string;
  batchId: number;
  members: ReviewMember[];
  preferredId: string;
  record: ReferenceRecord;
};

export type ReviewConflict = {
  member: ReviewMember;
  candidateGroupIds: string[];
  reason: "bridge" | "mismatch" | "split";
};

export type ReviewResult = { groups: ReviewGroup[]; conflicts: ReviewConflict[] };

export type ReviewAction =
  | { type: "prefer"; groupId: string; preferredId: string }
  | { type: "assign"; recordId: string; targetGroupId: string; confirmReconcile?: boolean }
  | { type: "undo"; recordId: string; confirmReconcile?: boolean };

function decision(condition: unknown): asserts condition {
  if (!condition) throw new Error("This decision no longer matches the records. Undo dependent choices first.");
}

function indexBy<T>(items: T[], key: (item: T) => string) {
  const index = new Map(items.map(item => [key(item), item]));
  decision(index.size === items.length);
  return index;
}

type Alternatives = { ids: string[]; seen: Set<string>; batchId: number };

function register(index: Map<string, Alternatives>, key: string | null, group: string, batchId: number) {
  if (!key) return;
  let matches = index.get(key);
  if (!matches) {
    matches = { ids: [], seen: new Set(), batchId };
    index.set(key, matches);
  }
  if (!matches.seen.has(group)) {
    matches.ids.push(group);
    matches.seen.add(group);
  }
}

// Store the prefix seen at this point, not every pair of matching papers.
// Materialize only the requested comparison, even if all 10,000 copies match.
function conflict(member: ReviewMember, reason: ReviewConflict["reason"], other: string | undefined,
                  doi: Alternatives | undefined, pmid: Alternatives | undefined): ReviewConflict {
  const doiCount = doi?.ids.length;
  const pmidCount = pmid?.ids.length;
  return {
    member, reason,
    get candidateGroupIds() {
      const ids = new Set([member.originalGroupId]);
      if (other) ids.add(other);
      doi?.ids.slice(0, doiCount).forEach(id => ids.add(id));
      pmid?.ids.slice(0, pmidCount).forEach(id => ids.add(id));
      return [...ids];
    },
  };
}

export function resolveProject(project: ReviewProject): ReviewResult {
  const assignments = indexBy(project.assignments, a => a.recordId);
  const groups = new Map<string, ReviewGroup>();
  const conflicts: ReviewConflict[] = [];
  const members: ReviewMember[] = project.sources.flatMap(source => source.records.map((record, i) => ({
    id: `${source.id}.${i + 1}`, sourceId: source.id, sourceName: source.name, ordinal: i + 1,
    batchId: source.batchId, record, originalGroupId: "", matchedBy: [],
  })));
  const byId = indexBy(members, m => m.id);
  const owners = new Map<string, string>();
  const pending = new Set<string>();
  const byDoi = new Map<string, Alternatives>();
  const byPmid = new Map<string, Alternatives>();
  const matches = matchReferences(members.map(m => m.record));

  // Matching evidence is fixed by the import order. A separation adds candidates
  // for later batches without rewriting the decisions on existing records.
  for (const [i, member] of members.entries()) {
    const { anchor, doi, pmid, doiMatch, pmidMatch } = matches[i];
    member.originalGroupId = members[anchor].id;
    if (doiMatch !== undefined) member.matchedBy.push("doi");
    if (pmidMatch !== undefined) member.matchedBy.push("pmid");
    const original = groups.get(member.originalGroupId);
    const target = assignments.get(member.id)?.targetGroupId;
    const separated = target === member.id;
    if (original) {
      const other = pmidMatch !== undefined && pmidMatch !== anchor ? members[pmidMatch].id : undefined;
      const doiGroups = doi ? byDoi.get(doi) : undefined;
      const pmidGroups = pmid ? byPmid.get(pmid) : undefined;
      const mismatch = (doi && original.record.doi && doi !== original.record.doi) ||
        (pmid && original.record.pmid && pmid !== original.record.pmid);
      const retainedMatch = (doi && original.record.doi === doi) || (pmid && original.record.pmid === pmid);
      const split = [doiGroups, pmidGroups].some(match =>
        match && (match.batchId < member.batchId || !retainedMatch));
      const reason = other ? "bridge" : split ? "split" : mismatch ? "mismatch" : null;
      // An indirect match through an unresolved alias has no independent
      // identifier in common with the retained record. Revisit it on replay.
      if (!target && (reason || !retainedMatch)) pending.add(member.id);
      if (target && !separated) {
        decision(reason && (target === original.id || target === other ||
          doiGroups?.seen.has(target) || pmidGroups?.seen.has(target)));
      } else if (reason && !target) {
        conflicts.push(conflict(member, reason, other, doiGroups, pmidGroups));
      }
    } else {
      decision(!target);
    }

    const id = target ?? member.originalGroupId;
    owners.set(member.id, id);
    if (!original || separated) {
      groups.set(id, {
        id, batchId: member.batchId, preferredId: id, members: [member],
        record: { ...member.record, doi, pmid },
      });
    } else {
      const group = groups.get(id);
      decision(group);
      group.members.push(member);
      // An unresolved copy must not supply the evidence for its own comparison.
      if (!pending.has(member.id)) {
        if (doiMatch === undefined || members[doiMatch].id === id) group.record.doi ??= doi;
        if (pmidMatch === undefined || members[pmidMatch].id === id) group.record.pmid ??= pmid;
      }
    }
    // Every identifier on a moved copy is evidence for later matches, even
    // when it conflicts with the destination's retained identifier.
    if (target) {
      if (members[doiMatch ?? anchor].id !== target) register(byDoi, doi, target, member.batchId);
      if (members[pmidMatch ?? anchor].id !== target) register(byPmid, pmid, target, member.batchId);
    }
  }

  for (const id of assignments.keys()) decision(byId.has(id));
  for (const id of indexBy(project.exclusions, e => e.groupId).keys()) decision(groups.has(id));
  for (const [id, choice] of indexBy(project.choices, c => c.groupId)) {
    const group = groups.get(id);
    const preferred = byId.get(choice.preferredId);
    decision(group && preferred && owners.get(preferred.id) === id);
    if (pending.has(preferred.id)) continue;
    group.preferredId = preferred.id;
    group.record = { ...preferred.record, doi: group.record.doi, pmid: group.record.pmid };
  }
  return { groups: [...groups.values()], conflicts };
}

export function decideReview(project: ReviewProject, action: ReviewAction): ReviewProject {
  if (action.type === "prefer") {
    const { groupId, preferredId } = action;
    const choices = project.choices.filter(c => c.groupId !== groupId);
    if (groupId !== preferredId) choices.push({ groupId, preferredId });
    const next = { ...project, choices };
    decision(resolveProject(next).groups.some(g => g.id === groupId));
    return next;
  }

  const { recordId } = action;
  const { groups } = resolveProject(project);
  const member = groups.flatMap(group => group.members).find(m => m.id === recordId);
  const current = project.assignments.find(a => a.recordId === recordId);
  decision(member && member.originalGroupId !== recordId);
  decision(action.type === "undo" ? current : !current);
  const from = current?.targetGroupId ?? member.originalGroupId;
  const to = action.type === "assign" ? action.targetGroupId : member.originalGroupId;
  const source = project.exclusions.find(e => e.groupId === from);
  const destination = project.exclusions.find(e => e.groupId === to);
  const separate = to === recordId;
  if (!separate && !action.confirmReconcile &&
      (!!source !== !!destination || source?.reason !== destination?.reason)) {
    throw new Error("Confirm the destination paper’s screening decision before moving this copy.");
  }

  const assignments = project.assignments.filter(a => a.recordId !== recordId);
  if (action.type === "assign") assignments.push({ recordId, targetGroupId: to });
  const exclusions = project.exclusions.filter(e => e.groupId !== recordId);
  if (separate && source) exclusions.push({ ...source, groupId: recordId });
  const resetPreference = action.type === "undo" || from !== to;
  const choices = project.choices.filter(c => c.groupId !== recordId &&
    !(resetPreference && c.preferredId === recordId));
  const next = { ...project, assignments, exclusions, choices };
  resolveProject(next);
  return next;
}
