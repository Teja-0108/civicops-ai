import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_DEMO_REPORTS } from '../data/demoReports';
import { IssueCategory, ReportStatus } from '../types/civic';
import { applyStatusUpdate, generateTrackingId } from './reportLogic';
import {
  hasWebLocksSupport,
  inspectExistingBackup,
  parseCorruptBackup,
  readEpochState,
  readStoredEpoch,
  REPORTS_BACKUP_KEY,
  REPORTS_EPOCH_KEY,
  REPORTS_STORAGE_KEY,
  runTransactionalMutation,
  runTransactionalReset,
  StorageLike,
  StorageLockManager,
  withStorageLock,
} from './storageIntegrity';

function createMemoryStorage(
  initial: Record<string, string> = {},
  failSetKeys: Set<string> = new Set(),
  failGetKeys: Set<string> = new Set()
): StorageLike & { dump(): Record<string, string>; writeOrder: string[] } {
  const data = new Map<string, string>(Object.entries(initial));
  const writeOrder: string[] = [];
  return {
    writeOrder,
    getItem(key) {
      if (failGetKeys.has(key)) {
        const err = new Error('Storage read blocked');
        err.name = 'SecurityError';
        throw err;
      }
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key, value) {
      if (failSetKeys.has(key)) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      writeOrder.push(key);
      data.set(key, value);
    },
    removeItem(key) {
      data.delete(key);
    },
    dump() {
      return Object.fromEntries(data.entries());
    },
  };
}

function createQueuedLockManager(): StorageLockManager {
  let tail: Promise<void> = Promise.resolve();
  return {
    request<R>(_name: string, _options: { mode: 'exclusive' }, callback: () => Promise<R>): Promise<R> {
      const next = tail.then(() => callback());
      tail = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    },
  };
}

test('corrupted JSON payload is backed up before overwrite and preserved across multiple writes', async () => {
  const corruptRaw = '{not valid json at all';
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: corruptRaw });
  const locks = createQueuedLockManager();

  const first = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    lockManager: locks,
    buildNext: (latest) => {
      const applied = applyStatusUpdate(latest, 'CIV-2026-1001', ReportStatus.Assigned, {
        note: 'First write after corruption',
        timestamp: '2026-12-22T10:00:00.000Z',
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
    },
  });

  assert.equal(first.ok, true);
  assert.equal(first.coordinated, true);
  assert.ok(first.warning?.includes(REPORTS_BACKUP_KEY));

  const backupAfterFirst = parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY));
  assert.ok(backupAfterFirst);
  assert.equal(backupAfterFirst.rawPayload, corruptRaw);

  // Simulate another corruption event later: the original valid backup must NOT be overwritten.
  const secondCorrupt = '[{"broken":true}]';
  storage.setItem(REPORTS_STORAGE_KEY, secondCorrupt);

  const second = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    lockManager: locks,
    buildNext: (latest) => {
      const applied = applyStatusUpdate(latest, 'CIV-2026-1002', ReportStatus.Resolved, {
        note: 'Second write',
        evidenceSummary: 'Cleared bins and swept walkway thoroughly.',
        timestamp: '2026-12-22T11:00:00.000Z',
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
    },
  });

  assert.equal(second.ok, true);
  const backupAfterSecond = parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY));
  assert.equal(backupAfterSecond?.rawPayload, corruptRaw);
  assert.ok(second.warning?.includes('preserved'));
});

test('partially recoverable report array is backed up before write drops rejected entries', async () => {
  const partialRaw = JSON.stringify([
    INITIAL_DEMO_REPORTS[0],
    {
      id: 'CIV-2026-9001',
      category: IssueCategory.RoadDamage,
      status: ReportStatus.Submitted,
      location: '15 Recovery Ave',
      description: 'Missing optional metadata.',
    },
    { category: IssueCategory.RoadDamage, status: ReportStatus.Submitted }, // rejected (no id)
  ]);
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: partialRaw });

  const res = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => {
      const applied = applyStatusUpdate(latest, 'CIV-2026-9001', ReportStatus.UnderReview, {
        note: 'Triaging recovered record.',
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
    },
  });

  assert.equal(res.ok, true);
  const backup = parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY));
  assert.ok(backup);
  assert.equal(backup.rawPayload, partialRaw);
  assert.equal(backup.recoveredCount, 1);
  assert.equal(backup.rejectedCount, 1);
});

test('backup write failure blocks overwrite and preserves original corrupted payload', async () => {
  const corruptRaw = '{corrupt json snapshot';
  const failKeys = new Set<string>([REPORTS_BACKUP_KEY]);
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: corruptRaw }, failKeys);

  const res = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });

  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.code, 'backup_failed');
  assert.equal(storage.getItem(REPORTS_STORAGE_KEY), corruptRaw);
  assert.equal(storage.getItem(REPORTS_BACKUP_KEY), null);
  assert.ok(res.error.includes('not overwritten'));
});

test('main storage write failure preserves existing valid payload and returns write_failed', async () => {
  const initialJson = JSON.stringify(INITIAL_DEMO_REPORTS);
  const failKeys = new Set<string>([REPORTS_STORAGE_KEY]);
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: initialJson }, failKeys);

  const res = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => {
      const applied = applyStatusUpdate(latest, 'CIV-2026-1001', ReportStatus.Assigned, {
        note: 'Should fail cleanly.',
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
    },
  });

  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.code, 'write_failed');
  assert.equal(storage.getItem(REPORTS_STORAGE_KEY), initialJson);
});

test('reset epoch prevents stale tab from resurrecting deleted reports after cross-tab reset', async () => {
  const withCustom = [
    {
      ...INITIAL_DEMO_REPORTS[0],
      id: 'CIV-2026-1099',
      title: 'Custom report before reset',
    },
    ...INITIAL_DEMO_REPORTS,
  ];
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: JSON.stringify(withCustom) });
  const locks = createQueuedLockManager();

  // Tab A resets demo data (epoch 0 -> 1).
  const reset = await runTransactionalReset({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    lockManager: locks,
  });
  assert.equal(reset.ok, true);
  assert.equal(readStoredEpoch(storage), 1);

  // Stale Tab B (still on epoch 0) tries to save an edit referencing the deleted report.
  const staleWrite = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    lockManager: locks,
    buildNext: (latest) => {
      const applied = applyStatusUpdate(latest, 'CIV-2026-1099', ReportStatus.Assigned, {
        note: 'Stale update after reset',
      });
      if (!applied.ok) return { ok: false, error: applied.error };
      return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
    },
  });

  assert.equal(staleWrite.ok, false);
  if (staleWrite.ok) return;
  assert.equal(staleWrite.code, 'stale_epoch');
  assert.equal(staleWrite.latestEpoch, 1);
  assert.ok(!storage.getItem(REPORTS_STORAGE_KEY)!.includes('CIV-2026-1099'));
});

test('reset writes resetting epoch first, then main key, then ready epoch, and rolls back epoch if main write fails', async () => {
  const customJson = JSON.stringify([INITIAL_DEMO_REPORTS[0]]);
  const okStorage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: customJson });
  const okReset = await runTransactionalReset({
    storage: okStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
  });
  assert.equal(okReset.ok, true);
  assert.deepEqual(okStorage.writeOrder, [
    REPORTS_EPOCH_KEY,
    REPORTS_STORAGE_KEY,
    REPORTS_EPOCH_KEY,
  ]);
  const readyState = readEpochState(okStorage);
  assert.equal(readyState.ok, true);
  if (readyState.ok) {
    assert.equal(readyState.epoch, 1);
    assert.equal(readyState.phase, 'ready');
  }

  // If main key write fails, epoch key is rolled back cleanly.
  const failMainStorage = createMemoryStorage(
    { [REPORTS_STORAGE_KEY]: customJson },
    new Set<string>([REPORTS_STORAGE_KEY])
  );
  const failReset = await runTransactionalReset({
    storage: failMainStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
  });
  assert.equal(failReset.ok, false);
  if (failReset.ok) return;
  assert.equal(failReset.code, 'write_failed');
  assert.equal(failMainStorage.getItem(REPORTS_STORAGE_KEY), customJson);
  assert.equal(failMainStorage.getItem(REPORTS_EPOCH_KEY), null);
  assert.equal(readStoredEpoch(failMainStorage), 0);

  // If epoch key write fails on Step 1, main key is never touched.
  const failEpochStorage = createMemoryStorage(
    { [REPORTS_STORAGE_KEY]: customJson },
    new Set<string>([REPORTS_EPOCH_KEY])
  );
  const failEpochReset = await runTransactionalReset({
    storage: failEpochStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
  });
  assert.equal(failEpochReset.ok, false);
  if (failEpochReset.ok) return;
  assert.equal(failEpochReset.code, 'write_failed');
  assert.equal(failEpochStorage.getItem(REPORTS_STORAGE_KEY), customJson);
  assert.equal(readStoredEpoch(failEpochStorage), 0);
});

test('concurrent mutations serialize through exclusive lock without losing updates or colliding IDs', async () => {
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: JSON.stringify(INITIAL_DEMO_REPORTS) });
  const locks = createQueuedLockManager();

  // Two simultaneous status updates on CIV-2026-1001.
  const [u1, u2] = await Promise.all([
    runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
      buildNext: (latest) => {
        const applied = applyStatusUpdate(latest, 'CIV-2026-1001', ReportStatus.Assigned, {
          note: 'Tab A concurrent note',
          timestamp: '2026-12-22T12:00:00.000Z',
        });
        if (!applied.ok) return { ok: false, error: applied.error };
        return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
      },
    }),
    runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
      buildNext: (latest) => {
        const applied = applyStatusUpdate(latest, 'CIV-2026-1001', ReportStatus.UnderReview, {
          note: 'Tab B concurrent note',
          timestamp: '2026-12-22T12:00:00.001Z',
        });
        if (!applied.ok) return { ok: false, error: applied.error };
        return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
      },
    }),
  ]);

  assert.equal(u1.ok, true);
  assert.equal(u2.ok, true);
  const stored = JSON.parse(storage.getItem(REPORTS_STORAGE_KEY)!) as typeof INITIAL_DEMO_REPORTS;
  const r1001 = stored.find((r) => r.id === 'CIV-2026-1001')!;
  assert.ok(r1001.statusHistory.some((h) => h.note === 'Tab A concurrent note'));
  assert.ok(r1001.statusHistory.some((h) => h.note === 'Tab B concurrent note'));

  // Two simultaneous new report submissions must receive distinct tracking IDs.
  const [n1, n2] = await Promise.all([
    runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
      buildNext: (latest, nowIso) => {
        const id = generateTrackingId(latest, 2026);
        const created = { ...INITIAL_DEMO_REPORTS[0], id, title: 'Tab A report', submittedAt: nowIso };
        return { ok: true, nextReports: [created, ...latest], payload: id };
      },
    }),
    runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
      buildNext: (latest, nowIso) => {
        const id = generateTrackingId(latest, 2026);
        const created = { ...INITIAL_DEMO_REPORTS[0], id, title: 'Tab B report', submittedAt: nowIso };
        return { ok: true, nextReports: [created, ...latest], payload: id };
      },
    }),
  ]);

  assert.equal(n1.ok, true);
  assert.equal(n2.ok, true);
  if (!n1.ok || !n2.ok) return;
  assert.notEqual(n1.payload, n2.payload);
  assert.equal(n1.payload, 'CIV-2026-1009');
  assert.equal(n2.payload, 'CIV-2026-1010');
});

test('empty-string raw payload backup is parsed consistently, preserved, and discoverable after reload', async () => {
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: '' });

  const first = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(first.ok, true);

  const backup = parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY));
  assert.ok(backup);
  assert.equal(backup.rawPayload, '');

  // Second corruption must NOT overwrite the valid empty-string backup.
  storage.setItem(REPORTS_STORAGE_KEY, '{second-corrupt');
  const second = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(second.ok, true);
  const backupAfterSecond = parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY));
  assert.equal(backupAfterSecond?.rawPayload, '');

  // Reload backup inspection still discovers and warns about the stored backup.
  const check = inspectExistingBackup(storage);
  assert.equal(check.exists, true);
  assert.equal(check.valid, true);
  assert.ok(check.warning?.includes(REPORTS_BACKUP_KEY));
});

test('corrupted or unreadable epoch fails closed and blocks mutations and resets', async () => {
  const initialReports = JSON.stringify(INITIAL_DEMO_REPORTS);
  const corruptEpochStorage = createMemoryStorage({
    [REPORTS_STORAGE_KEY]: initialReports,
    [REPORTS_EPOCH_KEY]: '{not-json-epoch',
  });

  const corruptState = readEpochState(corruptEpochStorage);
  assert.equal(corruptState.ok, false);
  assert.equal(readStoredEpoch(corruptEpochStorage), null);

  const mutRes = await runTransactionalMutation({
    storage: corruptEpochStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(mutRes.ok, false);
  if (!mutRes.ok) assert.equal(mutRes.code, 'epoch_corrupt');
  assert.equal(corruptEpochStorage.getItem(REPORTS_STORAGE_KEY), initialReports);

  const resetRes = await runTransactionalReset({
    storage: corruptEpochStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
  });
  assert.equal(resetRes.ok, false);
  if (!resetRes.ok) assert.equal(resetRes.code, 'epoch_corrupt');
  assert.equal(corruptEpochStorage.getItem(REPORTS_STORAGE_KEY), initialReports);

  // Unreadable epoch key (SecurityError on getItem) also fails closed.
  const unreadableEpochStorage = createMemoryStorage(
    { [REPORTS_STORAGE_KEY]: initialReports },
    new Set(),
    new Set([REPORTS_EPOCH_KEY])
  );
  const unreadableRes = await runTransactionalMutation({
    storage: unreadableEpochStorage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(unreadableRes.ok, false);
  if (!unreadableRes.ok) assert.equal(unreadableRes.code, 'epoch_corrupt');
});

test('mutations refuse to write while another tab reset phase is resetting', async () => {
  const storage = createMemoryStorage({
    [REPORTS_STORAGE_KEY]: JSON.stringify(INITIAL_DEMO_REPORTS),
    [REPORTS_EPOCH_KEY]: JSON.stringify({
      epoch: 2,
      resetAt: '2026-12-22T12:00:00.000Z',
      phase: 'resetting',
    }),
  });

  const res = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 1,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.code, 'reset_in_progress');
});

test('Web Locks unavailable returns coordinated: false and lock/work errors return structured failures', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    value: {},
    configurable: true,
    writable: true,
    enumerable: originalNavigator?.enumerable ?? true,
  });
  try {
    // No lock manager in Node globalThis.navigator -> coordinated: false.
    assert.equal(hasWebLocksSupport(), false);
    const storage = createMemoryStorage({
      [REPORTS_STORAGE_KEY]: JSON.stringify(INITIAL_DEMO_REPORTS),
    });
    const uncoordinated = await runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      buildNext: (latest) => ({ ok: true, nextReports: latest, payload: 'ok' }),
    });
    assert.equal(uncoordinated.ok, true);
    assert.equal(uncoordinated.coordinated, false);

    // Rejecting lock manager returns structured lock_failed instead of rejecting.
    const failingLock: StorageLockManager = {
      request: async () => {
        throw new Error('Lock aborted by browser');
      },
    };
    const lockErr = await runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: failingLock,
      buildNext: (latest) => ({ ok: true, nextReports: latest, payload: 'never' }),
    });
    assert.equal(lockErr.ok, false);
    if (!lockErr.ok) {
      assert.equal(lockErr.code, 'lock_failed');
      assert.ok(lockErr.error.includes('Lock aborted by browser'));
    }

    // Throwing buildNext returns structured validation_failed instead of rejecting.
    const buildThrow = await runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      buildNext: () => {
        throw new Error('Unexpected builder error');
      },
    });
    assert.equal(buildThrow.ok, false);
    if (!buildThrow.ok) {
      assert.equal(buildThrow.code, 'validation_failed');
      assert.ok(buildThrow.error.includes('Unexpected builder error'));
    }

    // Direct withStorageLock catches synchronous throw in fallback mode.
    const directErr = await withStorageLock(() => {
      throw new Error('Sync failure');
    });
    assert.equal(directErr.ok, false);
    assert.equal(directErr.coordinated, false);
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test('backup creation followed by main write failure keeps write failure first in combined warning', async () => {
  const corruptRaw = '{corrupt-then-full';
  const storage = createMemoryStorage(
    { [REPORTS_STORAGE_KEY]: corruptRaw },
    new Set<string>([REPORTS_STORAGE_KEY])
  );

  const res = await runTransactionalMutation({
    storage,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.code, 'write_failed');
  assert.equal(storage.getItem(REPORTS_STORAGE_KEY), corruptRaw);
  assert.equal(parseCorruptBackup(storage.getItem(REPORTS_BACKUP_KEY))?.rawPayload, corruptRaw);
  assert.ok(res.warning?.startsWith('Browser storage is full'));
  assert.ok(res.warning?.includes(REPORTS_BACKUP_KEY));
});

test('unreadable existing backup key blocks overwrite and concurrent reset+mutation never resurrects deleted report', async () => {
  const corruptRaw = '{keep-raw-backup-read-fail';
  const blockedBackupRead = createMemoryStorage(
    { [REPORTS_STORAGE_KEY]: corruptRaw },
    new Set(),
    new Set([REPORTS_BACKUP_KEY])
  );
  const blockedRes = await runTransactionalMutation({
    storage: blockedBackupRead,
    fallback: INITIAL_DEMO_REPORTS,
    expectedEpoch: 0,
    buildNext: (latest) => ({ ok: true, nextReports: latest, payload: undefined }),
  });
  assert.equal(blockedRes.ok, false);
  if (!blockedRes.ok) assert.equal(blockedRes.code, 'backup_failed');
  assert.equal(blockedBackupRead.getItem(REPORTS_STORAGE_KEY), corruptRaw);

  // Concurrent reset + stale mutation via Promise.all through exclusive lock.
  const withCustom = [
    { ...INITIAL_DEMO_REPORTS[0], id: 'CIV-2026-1099', title: 'Deleted during reset' },
    ...INITIAL_DEMO_REPORTS,
  ];
  const storage = createMemoryStorage({ [REPORTS_STORAGE_KEY]: JSON.stringify(withCustom) });
  const locks = createQueuedLockManager();

  const [resetOutcome, mutOutcome] = await Promise.all([
    runTransactionalReset({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
    }),
    runTransactionalMutation({
      storage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: 0,
      lockManager: locks,
      buildNext: (latest) => {
        const applied = applyStatusUpdate(latest, 'CIV-2026-1099', ReportStatus.Assigned, {
          note: 'Concurrent edit during reset',
        });
        if (!applied.ok) return { ok: false, error: applied.error };
        return { ok: true, nextReports: applied.reports, payload: applied.updatedReport };
      },
    }),
  ]);

  assert.equal(resetOutcome.ok, true);
  assert.equal(mutOutcome.ok, false);
  if (!mutOutcome.ok) assert.equal(mutOutcome.code, 'stale_epoch');
  assert.ok(!storage.getItem(REPORTS_STORAGE_KEY)!.includes('CIV-2026-1099'));
  assert.equal(readStoredEpoch(storage), 1);
});
