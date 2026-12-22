import type { ReferenceRecord } from "./references";

export type ProjectSource = {
  id: number;
  batchId: number;
  name: string;
  size: number;
  format: ReferenceRecord["format"];
  skipped: number;
  warnings: string[];
  records: ReferenceRecord[];
};

export const PROJECT_VERSION = 5;

// Only approved values carry support. Offsets refer to the original source
// copy's abstract using JavaScript UTF-16 indices, with an exclusive end.
export type EvidenceSpan = {
  start: number;
  end: number;
  origin: "example" | "browser" | "server";
  edited?: true;
};

export type Finding = {
  id: string;
  // Keep the precise source copy, even when the preferred record changes.
  recordId: string;
  text: string;
  quote?: true;
  location?: string;
  theme?: string;
  support?: EvidenceSpan;
};

export type StudyOutcome = { text: string; support?: EvidenceSpan };

export type StudyDetails = {
  recordId: string;
  methods?: string;
  population?: string;
  outcome?: string;
  extraOutcomes?: StudyOutcome[];
  status?: "planned" | "reported";
  conclusion?: string;
  support?: Partial<Record<"methods" | "population" | "outcome" | "status" | "conclusion", EvidenceSpan>>;
};

export type ReviewProject = {
  kind: "bibmeded";
  version: typeof PROJECT_VERSION;
  matchPolicy: "exact-v1";
  example: boolean;
  sources: ProjectSource[];
  exclusions: { groupId: string; reason?: string }[];
  choices: { groupId: string; preferredId: string }[];
  assignments: { recordId: string; targetGroupId: string }[];
  findings: Finding[];
  studies: StudyDetails[];
};

export const MAX_FILES = 50;
export const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const MAX_ENTRIES = 10_000;
export const MAX_REASON = 300;
export const MAX_FINDING = 4000;
export const MAX_LOCATION = 200;
export const MAX_THEME = 120;
export const MAX_STUDY_FIELD = 1000;
export const MAX_OUTCOMES = 3;
export const MAX_SUPPORT_LENGTH = 1000;
export const MAX_FINDINGS = 10_000;
export const MAX_FINDING_CHARACTERS = 2_000_000;

export function findingsFit(findings: Finding[], studies: StudyDetails[] = []) {
  if (findings.length > MAX_FINDINGS || studies.length > MAX_ENTRIES) return false;
  const notes = findings.reduce((total, row) =>
    total + row.text.length + (row.location?.length ?? 0) + (row.theme?.length ?? 0), 0);
  const details = studies.reduce((total, row) =>
    total + (row.methods?.length ?? 0) + (row.population?.length ?? 0) + (row.outcome?.length ?? 0) +
    (row.extraOutcomes?.reduce((sum, item) => sum + item.text.length, 0) ?? 0) +
    (row.status?.length ?? 0) + (row.conclusion?.length ?? 0), 0);
  return notes + details <= MAX_FINDING_CHARACTERS;
}

export function emptyProject(): ReviewProject {
  return {
    kind: "bibmeded", version: PROJECT_VERSION, matchPolicy: "exact-v1",
    example: false, sources: [], exclusions: [], choices: [], assignments: [], findings: [], studies: [],
  };
}
