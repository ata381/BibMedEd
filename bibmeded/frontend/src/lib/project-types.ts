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

export const PROJECT_VERSION = 2;

export type ReviewProject = {
  kind: "bibmeded";
  version: 1 | typeof PROJECT_VERSION;
  matchPolicy: "exact-v1";
  example: boolean;
  sources: ProjectSource[];
  exclusions: { groupId: string; reason?: string }[];
  choices: { groupId: string; preferredId: string }[];
  assignments: { recordId: string; targetGroupId: string }[];
};

export const MAX_FILES = 50;
export const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const MAX_ENTRIES = 10_000;
export const MAX_REASON = 300;

export function emptyProject(): ReviewProject {
  return {
    kind: "bibmeded", version: PROJECT_VERSION, matchPolicy: "exact-v1",
    example: false, sources: [], exclusions: [], choices: [], assignments: [],
  };
}
