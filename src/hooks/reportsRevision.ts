import type { CivicReport } from '../types/civic';

/**
 * Reports together with a monotonically increasing commit counter.
 * The counter advances once per committed reports update, even when the
 * array reference or content is unchanged (for example, a reset back to
 * the demonstration dataset). It is in-memory only and is never persisted.
 */
export interface ReportsCommitState {
  reports: CivicReport[];
  revision: number;
}

export function initialReportsCommitState(reports: CivicReport[]): ReportsCommitState {
  return { reports, revision: 0 };
}

/** Returns the next state: the committed array and the revision advanced by exactly one. */
export function applyReportsCommit(state: ReportsCommitState, next: CivicReport[]): ReportsCommitState {
  return { reports: next, revision: state.revision + 1 };
}