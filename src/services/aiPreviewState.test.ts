import assert from 'node:assert/strict';
import test from 'node:test';
import { IssueCategory } from '../types/civic';
import type { AIAnalysisResult } from '../types/civic';
import {
  beginPreview,
  buildPreviewKey,
  initialPreviewState,
  matchesSnapshot,
  resetPreview,
  resolvePreview,
  shouldApplyUploadSuggestion,
  snapshotSubmission,
} from './aiPreviewState';
import type { PreviewInputs, PreviewState, SubmissionValues } from './aiPreviewState';

/** Test-only stand-in. The helper never inspects result contents. */
function fakeResult(tag: string): AIAnalysisResult {
  return { isDemoData: true, generatedSummary: tag } as unknown as AIAnalysisResult;
}

function inputs(overrides: Partial<SubmissionValues> = {}): SubmissionValues {
  return {
    uploadId: 1,
    fileName: 'pothole.jpg',
    categoryHint: undefined,
    location: 'Cedar Avenue',
    description: 'Large pothole in the right lane',
    reportsVersion: 1,
    retry: 0,
    selectedCategory: IssueCategory.RoadDamage,
    suggestedCategory: IssueCategory.RoadDamage,
    ...overrides,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

/** A Promise whose settlement the test controls, so out-of-order resolution is real. */
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * Test-only harness that mirrors the planned React integration. It takes the next
 * counter value for each start and reset, and feeds each provider settlement back
 * through resolvePreview. It lives only in this test file.
 */
function createController() {
  let state: PreviewState = initialPreviewState();
  let counter = 0;
  return {
    state: (): PreviewState => state,
    start(input: PreviewInputs, pending: Promise<AIAnalysisResult>): Promise<void> {
      const requestId = ++counter;
      const key = buildPreviewKey(input);
      state = beginPreview(state, requestId, key);
      return pending.then(
        (result) => {
          state = resolvePreview(state, { requestId, key, ok: true, result });
        },
        (reason: unknown) => {
          const error = reason instanceof Error ? reason.message : String(reason);
          state = resolvePreview(state, { requestId, key, ok: false, error });
        }
      );
    },
    reset(): void {
      state = resetPreview(state, ++counter);
    },
  };
}

test('idle -> loading -> ready: a settled success makes the preview ready', async () => {
  const controller = createController();
  assert.equal(controller.state().status, 'idle');

  const pending = deferred<AIAnalysisResult>();
  const settled = controller.start(inputs(), pending.promise);
  assert.equal(controller.state().status, 'loading');
  assert.equal(controller.state().result, null);

  const result = fakeResult('ready');
  pending.resolve(result);
  await settled;
  assert.equal(controller.state().status, 'ready');
  assert.equal(controller.state().result, result);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs())), true);
});

test('idle -> loading -> error: a settled failure makes the preview error with no result', async () => {
  const controller = createController();
  const pending = deferred<AIAnalysisResult>();
  const settled = controller.start(inputs(), pending.promise);
  assert.equal(controller.state().status, 'loading');

  pending.reject(new Error('Preview unavailable'));
  await settled;
  assert.equal(controller.state().status, 'error');
  assert.equal(controller.state().error, 'Preview unavailable');
  assert.equal(controller.state().result, null);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs())), false);
});

test('two real in-flight requests: the newer result survives when the older one settles last', async () => {
  const controller = createController();
  const older = deferred<AIAnalysisResult>();
  const newer = deferred<AIAnalysisResult>();
  const olderSettled = controller.start(inputs(), older.promise);
  const newerSettled = controller.start(inputs({ location: 'Elm Street' }), newer.promise);

  const newerResult = fakeResult('newer');
  newer.resolve(newerResult);
  await newerSettled;
  assert.equal(controller.state().result, newerResult);

  older.resolve(fakeResult('older'));
  await olderSettled;
  assert.equal(controller.state().status, 'ready');
  assert.equal(controller.state().result, newerResult);
});

test('an older success that settles while the newer request is loading does not make the preview ready', async () => {
  const controller = createController();
  const older = deferred<AIAnalysisResult>();
  const newer = deferred<AIAnalysisResult>();
  const olderSettled = controller.start(inputs(), older.promise);
  const newerSettled = controller.start(inputs({ location: 'Elm Street' }), newer.promise);

  older.resolve(fakeResult('older'));
  await olderSettled;
  assert.equal(controller.state().status, 'loading');
  assert.equal(controller.state().requestId, 2);
  assert.equal(controller.state().result, null);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs({ location: 'Elm Street' }))), false);

  newer.resolve(fakeResult('newer'));
  await newerSettled;
  assert.equal(controller.state().status, 'ready');
});

test('an older failure cannot overwrite a newer successful result', async () => {
  const controller = createController();
  const older = deferred<AIAnalysisResult>();
  const newer = deferred<AIAnalysisResult>();
  const olderSettled = controller.start(inputs(), older.promise);
  const newerSettled = controller.start(inputs({ location: 'Elm Street' }), newer.promise);

  const newerResult = fakeResult('newer');
  newer.resolve(newerResult);
  await newerSettled;

  older.reject(new Error('Network timeout'));
  await olderSettled;
  assert.equal(controller.state().status, 'ready');
  assert.equal(controller.state().result, newerResult);
  assert.equal(controller.state().error, null);
});

test('an in-flight result for an earlier reports version cannot be applied after the version changes', async () => {
  const controller = createController();
  const beforeChange = deferred<AIAnalysisResult>();
  const afterChange = deferred<AIAnalysisResult>();
  const beforeSettled = controller.start(inputs({ reportsVersion: 1 }), beforeChange.promise);
  const afterSettled = controller.start(inputs({ reportsVersion: 2 }), afterChange.promise);

  beforeChange.resolve(fakeResult('stale'));
  await beforeSettled;
  assert.equal(controller.state().status, 'loading');

  const current = fakeResult('current');
  afterChange.resolve(current);
  await afterSettled;
  assert.equal(controller.state().result, current);
});

test('a reports-version change replaces a ready result with a loading placeholder', async () => {
  const controller = createController();
  const first = deferred<AIAnalysisResult>();
  const firstSettled = controller.start(inputs({ reportsVersion: 1 }), first.promise);
  first.resolve(fakeResult('v1'));
  await firstSettled;
  assert.equal(controller.state().status, 'ready');
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs({ reportsVersion: 1 }))), true);

  const second = deferred<AIAnalysisResult>();
  const secondSettled = controller.start(inputs({ reportsVersion: 2 }), second.promise);
  assert.equal(controller.state().status, 'loading');
  assert.equal(controller.state().result, null);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs({ reportsVersion: 1 }))), false);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs({ reportsVersion: 2 }))), false);

  const current = fakeResult('v2');
  second.resolve(current);
  await secondSettled;
  assert.equal(controller.state().result, current);
  assert.equal(matchesSnapshot(controller.state(), buildPreviewKey(inputs({ reportsVersion: 2 }))), true);
});

test('a result from an earlier upload with the same filename cannot be applied to a later upload', async () => {
  const controller = createController();
  const firstUpload = deferred<AIAnalysisResult>();
  const secondUpload = deferred<AIAnalysisResult>();
  const firstSettled = controller.start(inputs({ uploadId: 1, fileName: 'pothole.jpg' }), firstUpload.promise);
  const secondSettled = controller.start(inputs({ uploadId: 2, fileName: 'pothole.jpg' }), secondUpload.promise);

  const second = fakeResult('second');
  secondUpload.resolve(second);
  await secondSettled;

  firstUpload.resolve(fakeResult('first'));
  await firstSettled;
  assert.equal(controller.state().result, second);
  assert.equal(
    matchesSnapshot(controller.state(), buildPreviewKey(inputs({ uploadId: 1, fileName: 'pothole.jpg' }))),
    false
  );
  assert.equal(
    matchesSnapshot(controller.state(), buildPreviewKey(inputs({ uploadId: 2, fileName: 'pothole.jpg' }))),
    true
  );
});

test('two uploads with the same filename produce different preview keys', () => {
  const first = buildPreviewKey(inputs({ uploadId: 1 }));
  const second = buildPreviewKey(inputs({ uploadId: 2 }));
  assert.notEqual(first, second);
  assert.equal(buildPreviewKey(inputs({ uploadId: 1 })), first);
});

test('a reset during an in-flight request prevents the old response from being applied', async () => {
  const controller = createController();
  const pending = deferred<AIAnalysisResult>();
  const settled = controller.start(inputs(), pending.promise);

  controller.reset();
  pending.resolve(fakeResult('late'));
  await settled;
  assert.equal(controller.state().status, 'idle');
  assert.equal(controller.state().result, null);

  const fresh = deferred<AIAnalysisResult>();
  const freshSettled = controller.start(inputs(), fresh.promise);
  const freshResult = fakeResult('fresh');
  fresh.resolve(freshResult);
  await freshSettled;
  assert.equal(controller.state().result, freshResult);
});

test('retry produces a new request identity, and the earlier attempt cannot apply', async () => {
  const controller = createController();
  const firstAttempt = deferred<AIAnalysisResult>();
  const retryAttempt = deferred<AIAnalysisResult>();
  const firstSettled = controller.start(inputs({ retry: 0 }), firstAttempt.promise);
  const retrySettled = controller.start(inputs({ retry: 1 }), retryAttempt.promise);

  assert.equal(controller.state().requestId, 2);
  assert.notEqual(buildPreviewKey(inputs({ retry: 0 })), buildPreviewKey(inputs({ retry: 1 })));

  firstAttempt.resolve(fakeResult('first attempt'));
  await firstSettled;
  assert.equal(controller.state().status, 'loading');

  const retried = fakeResult('retry');
  retryAttempt.resolve(retried);
  await retrySettled;
  assert.equal(controller.state().result, retried);
});

test('a second settlement for an already-resolved request is ignored', () => {
  const key = buildPreviewKey(inputs());
  const loading = beginPreview(initialPreviewState(), 1, key);
  const ready = resolvePreview(loading, { requestId: 1, key, ok: true, result: fakeResult('ready') });

  assert.equal(resolvePreview(ready, { requestId: 1, key, ok: false, error: 'late' }), ready);
  assert.equal(resolvePreview(ready, { requestId: 1, key, ok: true, result: fakeResult('again') }), ready);
});

test('a start or reset with a non-increasing identity leaves the state unchanged', () => {
  const key = buildPreviewKey(inputs());
  const loading = beginPreview(initialPreviewState(), 2, key);

  assert.equal(beginPreview(loading, 2, buildPreviewKey(inputs({ retry: 1 }))), loading);
  assert.equal(beginPreview(loading, 1, key), loading);
  assert.equal(resetPreview(loading, 2), loading);
});

test('submit snapshot keeps the values captured at click time and is immutable', () => {
  const live = inputs({
    selectedCategory: IssueCategory.WasteManagement,
    suggestedCategory: IssueCategory.RoadDamage,
  });
  const snap = snapshotSubmission(live);

  live.location = 'Elm Street';
  live.selectedCategory = IssueCategory.RoadDamage;

  assert.equal(snap.location, 'Cedar Avenue');
  assert.equal(snap.selectedCategory, IssueCategory.WasteManagement);
  assert.equal(snap.key, buildPreviewKey(inputs()));
  assert.equal(Object.isFrozen(snap), true);
  assert.throws(() => {
    (snap as { location: string }).location = 'Oak Street';
  }, TypeError);
});

test('a snapshot matches only the ready result for its own key', () => {
  const snap = snapshotSubmission(inputs());
  const ready = resolvePreview(beginPreview(initialPreviewState(), 1, snap.key), {
    requestId: 1,
    key: snap.key,
    ok: true,
    result: fakeResult('snapshot'),
  });

  assert.equal(matchesSnapshot(ready, snap.key), true);
  assert.equal(matchesSnapshot(ready, buildPreviewKey(inputs({ location: 'Elm Street' }))), false);
});

test('upload suggestion is not applied once the citizen has overridden the category', () => {
  assert.equal(shouldApplyUploadSuggestion({ uploadId: 1, currentUploadId: 1, categoryOverridden: true }), false);
  assert.equal(shouldApplyUploadSuggestion({ uploadId: 1, currentUploadId: 1, categoryOverridden: false }), true);
});

test('upload suggestion is not applied when a newer upload has started', () => {
  assert.equal(shouldApplyUploadSuggestion({ uploadId: 1, currentUploadId: 2, categoryOverridden: false }), false);
});

test('the initial and reset states are idle and match no snapshot', () => {
  const key = buildPreviewKey(inputs());
  const initial = initialPreviewState();
  assert.equal(initial.status, 'idle');
  assert.equal(matchesSnapshot(initial, key), false);

  const afterReset = resetPreview(beginPreview(initial, 1, key), 2);
  assert.equal(afterReset.status, 'idle');
  assert.equal(afterReset.result, null);
  assert.equal(matchesSnapshot(afterReset, key), false);
});