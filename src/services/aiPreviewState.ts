import type { AIAnalysisResult, IssueCategory } from '../types/civic';

/**
 * Pure state model for the report wizard's asynchronous AI preview.
 *
 * No React, no DOM, no timers, no provider calls. The caller owns one monotonic
 * counter that supplies request identities. Every start and every reset takes the
 * next value. State accepts a settlement only when it belongs to the request that
 * is currently loading, so late or duplicate responses are ignored.
 */

export type PreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface PreviewState {
  status: PreviewStatus;
  /** Identity of the most recent start or reset. Responses for any other identity are ignored. */
  requestId: number;
  /** Key of the inputs the current request was started for. */
  key: string;
  result: AIAnalysisResult | null;
  error: string | null;
}

export interface PreviewInputs {
  /** Identity of the upload. Two uploads with the same filename get different keys. */
  uploadId: number;
  fileName: string;
  categoryHint: IssueCategory | undefined;
  location: string;
  description: string;
  /** Supplied by the caller. Its source is decided in a later step; the helper only compares it. */
  reportsVersion: number;
  /** Changes on each explicit retry, so retrying identical inputs yields a new key. */
  retry: number;
}

export interface SubmissionValues extends PreviewInputs {
  selectedCategory: IssueCategory;
  suggestedCategory: IssueCategory;
}

export interface SubmissionSnapshot extends SubmissionValues {
  key: string;
}

export type PreviewOutcome =
  | { requestId: number; key: string; ok: true; result: AIAnalysisResult }
  | { requestId: number; key: string; ok: false; error: string };

export interface UploadSuggestionGuard {
  uploadId: number;
  currentUploadId: number;
  categoryOverridden: boolean;
}

export function initialPreviewState(): PreviewState {
  return { status: 'idle', requestId: 0, key: '', result: null, error: null };
}

export function buildPreviewKey(inputs: PreviewInputs): string {
  return JSON.stringify([
    inputs.uploadId,
    inputs.fileName,
    inputs.categoryHint ?? null,
    inputs.location,
    inputs.description,
    inputs.reportsVersion,
    inputs.retry,
  ]);
}

/**
 * Enters loading and drops any previous result, so no stale preview is shown
 * while the new request runs. Ignored unless requestId is strictly newer.
 */
export function beginPreview(state: PreviewState, requestId: number, key: string): PreviewState {
  if (requestId <= state.requestId) return state;
  return { status: 'loading', requestId, key, result: null, error: null };
}

/**
 * Returns to idle and invalidates every outstanding request. Ignored unless
 * generation is strictly newer.
 */
export function resetPreview(state: PreviewState, generation: number): PreviewState {
  if (generation <= state.requestId) return state;
  return { status: 'idle', requestId: generation, key: '', result: null, error: null };
}

/** True only while the state is loading this exact request identity and key. */
export function isCurrentRequest(state: PreviewState, requestId: number, key: string): boolean {
  return state.status === 'loading' && state.requestId === requestId && state.key === key;
}

/**
 * Applies a success or a failure. Any outcome that is not for the current loading
 * request returns the same state object, so success and failure share one guard.
 */
export function resolvePreview(state: PreviewState, outcome: PreviewOutcome): PreviewState {
  if (!isCurrentRequest(state, outcome.requestId, outcome.key)) return state;
  if (outcome.ok) {
    return { status: 'ready', requestId: state.requestId, key: state.key, result: outcome.result, error: null };
  }
  return { status: 'error', requestId: state.requestId, key: state.key, result: null, error: outcome.error };
}

/** True only for a ready result whose key equals the given key. */
export function matchesSnapshot(state: PreviewState, key: string): boolean {
  return state.status === 'ready' && state.result !== null && state.key === key;
}

/** A category suggestion applies only to the current upload, and only if the citizen has not overridden it. */
export function shouldApplyUploadSuggestion(guard: UploadSuggestionGuard): boolean {
  return guard.uploadId === guard.currentUploadId && !guard.categoryOverridden;
}

/** Returns a frozen copy of the submission values with the preview key captured at snapshot time. */
export function snapshotSubmission(values: SubmissionValues): Readonly<SubmissionSnapshot> {
  return Object.freeze({ ...values, key: buildPreviewKey(values) });
}