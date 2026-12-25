import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_DEMO_REPORTS } from '../data/demoReports';
import type { CivicReport } from '../types/civic';
import { applyReportsCommit, initialReportsCommitState } from './reportsRevision';

test('initial state carries the given reports at revision 0', () => {
  const state = initialReportsCommitState(INITIAL_DEMO_REPORTS);
  assert.equal(state.revision, 0);
  assert.equal(state.reports, INITIAL_DEMO_REPORTS);
});

test('a single commit advances the revision from 0 to 1', () => {
  const next = applyReportsCommit(initialReportsCommitState(INITIAL_DEMO_REPORTS), INITIAL_DEMO_REPORTS.slice(1));
  assert.equal(next.revision, 1);
  assert.equal(next.reports.length, INITIAL_DEMO_REPORTS.length - 1);
});

test('multiple commits advance strictly by one each time', () => {
  let state = initialReportsCommitState(INITIAL_DEMO_REPORTS);
  const seen: number[] = [];
  for (let i = 0; i < 3; i++) {
    state = applyReportsCommit(state, [...state.reports]);
    seen.push(state.revision);
  }
  assert.deepEqual(seen, [1, 2, 3]);
});

test('re-committing the same array reference still advances the revision', () => {
  const same = INITIAL_DEMO_REPORTS;
  let state = initialReportsCommitState(same);
  state = applyReportsCommit(state, same);
  state = applyReportsCommit(state, same);
  assert.equal(state.revision, 2);
  assert.equal(state.reports, same);
});

test('re-committing the demonstration dataset (reset path) advances each time', () => {
  let state = applyReportsCommit(initialReportsCommitState([]), INITIAL_DEMO_REPORTS);
  const first = state.revision;
  state = applyReportsCommit(state, INITIAL_DEMO_REPORTS);
  assert.equal(state.revision, first + 1);
  assert.equal(state.reports, INITIAL_DEMO_REPORTS);
});

test('a cross-tab-style merged commit advances the revision and carries the merged content', () => {
  const base = INITIAL_DEMO_REPORTS.slice(0, 2);
  const merged: CivicReport[] = [...base, INITIAL_DEMO_REPORTS[2]];
  const state = applyReportsCommit(initialReportsCommitState(base), merged);
  assert.equal(state.revision, 1);
  assert.deepEqual(state.reports, merged);
});

test('the previous state object and its array are not mutated', () => {
  const initial = initialReportsCommitState(INITIAL_DEMO_REPORTS.slice(0, 2));
  const before = JSON.stringify(initial);
  const next = applyReportsCommit(initial, INITIAL_DEMO_REPORTS);
  assert.equal(JSON.stringify(initial), before);
  assert.notEqual(next, initial);
  assert.equal(initial.revision, 0);
});

test('revision never decreases across a mixed sequence of commits', () => {
  const sources: CivicReport[][] = [INITIAL_DEMO_REPORTS, [], INITIAL_DEMO_REPORTS.slice(0, 1), INITIAL_DEMO_REPORTS];
  let state = initialReportsCommitState(INITIAL_DEMO_REPORTS);
  let last = state.revision;
  for (const source of sources) {
    state = applyReportsCommit(state, source);
    assert.ok(state.revision > last);
    last = state.revision;
  }
  assert.equal(state.revision, sources.length);
});

test('two commits applied in sequence from one prior state each advance exactly once', () => {
  const start = initialReportsCommitState(INITIAL_DEMO_REPORTS);
  const afterFirst = applyReportsCommit(start, INITIAL_DEMO_REPORTS.slice(1));
  const afterSecond = applyReportsCommit(afterFirst, INITIAL_DEMO_REPORTS);
  assert.equal(afterFirst.revision, 1);
  assert.equal(afterSecond.revision, 2);
  assert.equal(start.revision, 0);
});