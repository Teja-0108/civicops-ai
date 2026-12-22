import { CivicReport } from '../types/civic';
import { normalizeStoredReports } from './reportLogic';

export const REPORTS_STORAGE_KEY = 'civicops_ai_demo_reports_v1';
export const REPORTS_BACKUP_KEY = 'civicops_ai_demo_reports_v1_corrupt_backup';
export const REPORTS_EPOCH_KEY = 'civicops_ai_demo_reports_v1_epoch';
export const REPORTS_LOCK_NAME = 'civicops_ai_demo_reports_v1_lock';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface CorruptBackupRecord {
  version: 1;
  backedUpAt: string;
  sourceKey: string;
  reason: string;
  recoveredCount: number;
  rejectedCount: number;
  rawPayload: string;
}

export interface EpochRecord {
  epoch: number;
  resetAt: string;
  phase?: 'resetting' | 'ready';
}

export type EpochReadResult =
  | {
      ok: true;
      epoch: number;
      phase: 'ready' | 'resetting';
      raw: string | null;
    }
  | {
      ok: false;
      reason: string;
      raw: string | null;
    };

export interface ExistingBackupInspection {
  exists: boolean;
  valid: boolean;
  warning: string | null;
  record: CorruptBackupRecord | null;
}

export interface RawPayloadInspection {
  state: 'empty' | 'clean' | 'recoverable' | 'unparseable' | 'fallback';
  reports: CivicReport[];
  warning: string | null;
  reason: string | null;
  recoveredCount: number;
  rejectedCount: number;
  needsBackup: boolean;
}

export function formatStorageError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: unknown }).name);
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return 'Browser storage is full, so this change was not saved. Your draft is still here—try removing or using a smaller photo, or clearing older demo reports.';
    }
    if (name === 'SecurityError') {
      return 'Browser storage is blocked in this context, so this change could not be saved.';
    }
  }
  return 'Could not save this change to browser storage. Your draft has been kept—please try again.';
}

export function hasWebLocksSupport(lockManager?: StorageLockManager): boolean {
  const manager =
    lockManager ??
    (typeof globalThis !== 'undefined' && 'navigator' in globalThis
      ? (globalThis.navigator as { locks?: StorageLockManager }).locks
      : undefined);
  return Boolean(manager && typeof manager.request === 'function');
}

export function parseCorruptBackup(raw: string | null): CorruptBackupRecord | null {
  if (raw === null || raw.length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const rec = parsed as Record<string, unknown>;
    const validCounts =
      typeof rec.recoveredCount === 'number' &&
      Number.isInteger(rec.recoveredCount) &&
      rec.recoveredCount >= 0 &&
      typeof rec.rejectedCount === 'number' &&
      Number.isInteger(rec.rejectedCount) &&
      rec.rejectedCount >= 0;
    const validTimestamp =
      typeof rec.backedUpAt === 'string' &&
      rec.backedUpAt.trim().length > 0 &&
      !Number.isNaN(Date.parse(rec.backedUpAt));

    if (
      rec.version !== 1 ||
      rec.sourceKey !== REPORTS_STORAGE_KEY ||
      !validTimestamp ||
      typeof rec.reason !== 'string' ||
      // Empty string is a valid captured payload when REPORTS_STORAGE_KEY was "".
      typeof rec.rawPayload !== 'string' ||
      !validCounts
    ) {
      return null;
    }
    return {
      version: 1,
      backedUpAt: rec.backedUpAt as string,
      sourceKey: REPORTS_STORAGE_KEY,
      reason: rec.reason,
      recoveredCount: rec.recoveredCount as number,
      rejectedCount: rec.rejectedCount as number,
      rawPayload: rec.rawPayload,
    };
  } catch {
    return null;
  }
}

export function isValidCorruptBackup(raw: string | null): boolean {
  return parseCorruptBackup(raw) !== null;
}

export function inspectExistingBackup(storage: StorageLike): ExistingBackupInspection {
  let raw: string | null = null;
  try {
    raw = storage.getItem(REPORTS_BACKUP_KEY);
  } catch (err) {
    return {
      exists: false,
      valid: false,
      record: null,
      warning: `Could not check recovery backup key "${REPORTS_BACKUP_KEY}" (${formatStorageError(err)}).`,
    };
  }

  if (raw === null) {
    return { exists: false, valid: false, record: null, warning: null };
  }

  const parsed = parseCorruptBackup(raw);
  if (!parsed) {
    return {
      exists: true,
      valid: false,
      record: null,
      warning: `An unreadable entry exists in recovery backup key "${REPORTS_BACKUP_KEY}". Please inspect or export browser storage before clearing it.`,
    };
  }

  return {
    exists: true,
    valid: true,
    record: parsed,
    warning: `Recovery backup present in "${REPORTS_BACKUP_KEY}" (saved ${parsed.backedUpAt}; ${parsed.recoveredCount} recovered, ${parsed.rejectedCount} rejected). It will not be overwritten automatically until cleared.`,
  };
}

export function readEpochState(storage: StorageLike): EpochReadResult {
  let raw: string | null = null;
  try {
    raw = storage.getItem(REPORTS_EPOCH_KEY);
  } catch (err) {
    return {
      ok: false,
      raw: null,
      reason: `Cross-tab sync state "${REPORTS_EPOCH_KEY}" could not be read (${formatStorageError(err)}).`,
    };
  }

  if (raw === null) {
    return { ok: true, epoch: 0, phase: 'ready', raw: null };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      typeof (parsed as { epoch?: unknown }).epoch === 'number' &&
      Number.isInteger((parsed as { epoch: number }).epoch) &&
      (parsed as { epoch: number }).epoch >= 0
    ) {
      const rawPhase = (parsed as { phase?: unknown }).phase;
      if (rawPhase !== undefined && rawPhase !== 'ready' && rawPhase !== 'resetting') {
        return {
          ok: false,
          raw,
          reason: `Cross-tab sync state "${REPORTS_EPOCH_KEY}" contains an invalid phase value.`,
        };
      }
      return {
        ok: true,
        epoch: (parsed as { epoch: number }).epoch,
        phase: rawPhase === 'resetting' ? 'resetting' : 'ready',
        raw,
      };
    }
    return {
      ok: false,
      raw,
      reason: `Cross-tab sync state "${REPORTS_EPOCH_KEY}" is corrupted or has an invalid schema.`,
    };
  } catch {
    return {
      ok: false,
      raw,
      reason: `Cross-tab sync state "${REPORTS_EPOCH_KEY}" could not be parsed as valid JSON.`,
    };
  }
}

export function readStoredEpoch(storage: StorageLike): number | null {
  const state = readEpochState(storage);
  return state.ok ? state.epoch : null;
}

export function inspectRawPayload(
  raw: string | null,
  fallback: CivicReport[]
): RawPayloadInspection {
  if (raw === null) {
    return {
      state: 'empty',
      reports: fallback,
      warning: null,
      reason: null,
      recoveredCount: 0,
      rejectedCount: 0,
      needsBackup: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return {
      state: 'unparseable',
      reports: fallback,
      warning:
        'Saved browser data could not be parsed as valid JSON. Loaded the demonstration dataset without overwriting saved storage.',
      reason: 'Saved payload was unparseable JSON.',
      recoveredCount: 0,
      rejectedCount: 0,
      needsBackup: true,
    };
  }

  const normalized = normalizeStoredReports(parsed, fallback);
  if (normalized.usedFallback) {
    return {
      state: 'fallback',
      reports: normalized.reports,
      warning: normalized.warning,
      reason: normalized.reasons[0] ?? 'Stored payload could not be loaded as reports.',
      recoveredCount: normalized.recoveredCount,
      rejectedCount: normalized.rejectedCount,
      needsBackup: true,
    };
  }

  if (normalized.rejectedCount > 0 || normalized.recoveredCount > 0) {
    return {
      state: 'recoverable',
      reports: normalized.reports,
      warning: normalized.warning,
      reason: normalized.reasons.slice(0, 3).join(' ') || 'Stored records required repair.',
      recoveredCount: normalized.recoveredCount,
      rejectedCount: normalized.rejectedCount,
      // Back up raw payload before overwriting either rejected or repaired records.
      needsBackup: normalized.rejectedCount > 0 || normalized.recoveredCount > 0,
    };
  }

  return {
    state: 'clean',
    reports: normalized.reports,
    warning: null,
    reason: null,
    recoveredCount: 0,
    rejectedCount: 0,
    needsBackup: false,
  };
}

export type BackupResult =
  | {
      ok: true;
      created: boolean;
      preservedExisting: boolean;
      warning: string;
    }
  | {
      ok: false;
      error: string;
    };

export function ensureCorruptBackupBeforeOverwrite(
  storage: StorageLike,
  rawPayload: string,
  inspection: RawPayloadInspection,
  nowIso: string = new Date().toISOString()
): BackupResult {
  let existingBackupRaw: string | null = null;
  try {
    existingBackupRaw = storage.getItem(REPORTS_BACKUP_KEY);
  } catch (err) {
    return {
      ok: false,
      error: `Could not verify existing recovery backup before saving (${formatStorageError(err)}). Original saved data was preserved without overwriting.`,
    };
  }

  if (isValidCorruptBackup(existingBackupRaw)) {
    return {
      ok: true,
      created: false,
      preservedExisting: true,
      warning: `Recovery notice: An existing backup in "${REPORTS_BACKUP_KEY}" was preserved and not overwritten. Please review or export it before clearing browser storage.`,
    };
  }

  const backupRecord: CorruptBackupRecord = {
    version: 1,
    backedUpAt: nowIso,
    sourceKey: REPORTS_STORAGE_KEY,
    reason: inspection.reason ?? inspection.warning ?? 'Corrupted or partially unrecoverable payload.',
    recoveredCount: inspection.recoveredCount,
    rejectedCount: inspection.rejectedCount,
    rawPayload,
  };

  try {
    storage.setItem(REPORTS_BACKUP_KEY, JSON.stringify(backupRecord));
  } catch (err) {
    const baseErr =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name: unknown }).name)
        : 'StorageError';
    return {
      ok: false,
      error: `Save blocked to protect your data: could not back up the original corrupted report data (${baseErr}). The original stored payload was preserved and not overwritten. Free browser storage space and try again.`,
    };
  }

  return {
    ok: true,
    created: true,
    preservedExisting: false,
    warning: `Recovery backup saved: Original corrupted or partially unreadable report data was preserved under "${REPORTS_BACKUP_KEY}" before applying this update.`,
  };
}

export type LockExecutionResult<T> =
  | {
      ok: true;
      value: T;
      coordinated: boolean;
    }
  | {
      ok: false;
      error: string;
      coordinated: boolean;
    };

export interface StorageLockManager {
  request<R>(
    name: string,
    options: { mode: 'exclusive' },
    callback: () => Promise<R>
  ): Promise<R>;
}

function formatLockError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message).trim();
    if (msg.length > 0) return `Storage coordination failed (${msg}). Your draft was kept—please try again.`;
  }
  return 'Storage coordination failed before this change could be saved. Your draft was kept—please try again.';
}

export async function withStorageLock<T>(
  work: () => Promise<T> | T,
  lockManager?: StorageLockManager
): Promise<LockExecutionResult<T>> {
  const manager: StorageLockManager | undefined =
    lockManager ??
    (typeof globalThis !== 'undefined' && 'navigator' in globalThis
      ? (globalThis.navigator as { locks?: StorageLockManager }).locks
      : undefined);

  if (manager && typeof manager.request === 'function') {
    try {
      const value = await manager.request(REPORTS_LOCK_NAME, { mode: 'exclusive' }, async () => {
        return await work();
      });
      return { ok: true, value, coordinated: true };
    } catch (err) {
      return { ok: false, error: formatLockError(err), coordinated: true };
    }
  }

  try {
    const value = await work();
    return { ok: true, value, coordinated: false };
  } catch (err) {
    return { ok: false, error: formatLockError(err), coordinated: false };
  }
}

export type TransactionFailureCode =
  | 'stale_epoch'
  | 'epoch_corrupt'
  | 'reset_in_progress'
  | 'lock_failed'
  | 'backup_failed'
  | 'validation_failed'
  | 'write_failed'
  | 'read_failed';

export type TransactionOutcome<T> =
  | {
      ok: true;
      reports: CivicReport[];
      epoch: number;
      coordinated: boolean;
      warning: string | null;
      payload: T;
    }
  | {
      ok: false;
      code: TransactionFailureCode;
      error: string;
      coordinated: boolean;
      latestReports?: CivicReport[];
      latestEpoch?: number;
      warning?: string | null;
    };

export async function runTransactionalMutation<T>(params: {
  storage: StorageLike;
  fallback: CivicReport[];
  expectedEpoch: number;
  buildNext: (
    latestReports: CivicReport[],
    nowIso: string
  ) => { ok: true; nextReports: CivicReport[]; payload: T } | { ok: false; error: string };
  lockManager?: StorageLockManager;
}): Promise<TransactionOutcome<T>> {
  const { storage, fallback, expectedEpoch, buildNext, lockManager } = params;

  const lockResult = await withStorageLock(async (): Promise<
    Omit<Extract<TransactionOutcome<T>, { ok: true }>, 'coordinated'> |
    Omit<Extract<TransactionOutcome<T>, { ok: false }>, 'coordinated'>
  > => {
    const epochState = readEpochState(storage);
    if (!epochState.ok) {
      const message = `Save blocked to protect cross-tab integrity: ${epochState.reason} Existing report data was not overwritten. Inspect or clear "${REPORTS_EPOCH_KEY}" and reload.`;
      return {
        ok: false,
        code: 'epoch_corrupt',
        error: message,
        warning: message,
      };
    }

    if (epochState.phase === 'resetting') {
      const message =
        'Another tab is currently resetting the demonstration dataset. Please wait a moment and try again.';
      return {
        ok: false,
        code: 'reset_in_progress',
        error: message,
        warning: message,
      };
    }

    let latestRaw: string | null = null;
    try {
      latestRaw = storage.getItem(REPORTS_STORAGE_KEY);
    } catch (err) {
      return {
        ok: false,
        code: 'read_failed',
        error: formatStorageError(err),
      };
    }

    const inspection = inspectRawPayload(latestRaw, fallback);

    // If another tab reset the dataset since this tab loaded or synced,
    // refuse to apply/merge stale pre-reset state onto the new epoch.
    if (epochState.epoch > expectedEpoch) {
      return {
        ok: false,
        code: 'stale_epoch',
        latestReports: inspection.reports,
        latestEpoch: epochState.epoch,
        warning:
          inspection.warning ??
          'Another tab reset the demonstration dataset. This tab refreshed to the latest state so deleted reports are not restored.',
        error:
          'Another tab reset the demonstration dataset before this change could be saved. Your view was refreshed to the latest data—please review and try again.',
      };
    }

    let built:
      | { ok: true; nextReports: CivicReport[]; payload: T }
      | { ok: false; error: string };
    try {
      built = buildNext(inspection.reports, new Date().toISOString());
    } catch (err) {
      const message = formatLockError(err);
      return {
        ok: false,
        code: 'validation_failed',
        error: message,
      };
    }
    if (!built.ok) {
      return {
        ok: false,
        code: 'validation_failed',
        error: built.error,
      };
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(built.nextReports);
    } catch {
      return {
        ok: false,
        code: 'write_failed',
        error: 'Could not serialize report data for browser storage. Your draft was kept.',
      };
    }

    let backupWarning: string | null = null;
    if (latestRaw !== null && inspection.needsBackup) {
      const backup = ensureCorruptBackupBeforeOverwrite(storage, latestRaw, inspection);
      if (!backup.ok) {
        return {
          ok: false,
          code: 'backup_failed',
          error: backup.error,
          warning: backup.error,
        };
      }
      backupWarning = backup.warning;
    }

    try {
      storage.setItem(REPORTS_STORAGE_KEY, serialized);
    } catch (err) {
      const message = formatStorageError(err);
      // Put the write failure first so it is never masked by the backup notice.
      const combinedWarning = backupWarning ? `${message} ${backupWarning}` : message;
      return {
        ok: false,
        code: 'write_failed',
        error: message,
        warning: combinedWarning,
      };
    }

    return {
      ok: true,
      reports: built.nextReports,
      epoch: epochState.epoch,
      warning: backupWarning,
      payload: built.payload,
    };
  }, lockManager);

  if (!lockResult.ok) {
    return {
      ok: false,
      code: 'lock_failed',
      error: lockResult.error,
      warning: lockResult.error,
      coordinated: lockResult.coordinated,
    };
  }

  return { ...lockResult.value, coordinated: lockResult.coordinated };
}

export async function runTransactionalReset(params: {
  storage: StorageLike;
  fallback: CivicReport[];
  expectedEpoch: number;
  lockManager?: StorageLockManager;
}): Promise<TransactionOutcome<void>> {
  const { storage, fallback, expectedEpoch, lockManager } = params;

  const lockResult = await withStorageLock(async (): Promise<
    Omit<Extract<TransactionOutcome<void>, { ok: true }>, 'coordinated'> |
    Omit<Extract<TransactionOutcome<void>, { ok: false }>, 'coordinated'>
  > => {
    const epochState = readEpochState(storage);
    if (!epochState.ok) {
      const message = `Reset blocked to protect cross-tab integrity: ${epochState.reason} Existing report data was not overwritten. Inspect or clear "${REPORTS_EPOCH_KEY}" and reload.`;
      return {
        ok: false,
        code: 'epoch_corrupt',
        error: message,
        warning: message,
      };
    }

    let latestRaw: string | null = null;
    try {
      latestRaw = storage.getItem(REPORTS_STORAGE_KEY);
    } catch (err) {
      return {
        ok: false,
        code: 'read_failed',
        error: formatStorageError(err),
      };
    }

    const inspection = inspectRawPayload(latestRaw, fallback);
    const nowIso = new Date().toISOString();

    let backupWarning: string | null = null;
    if (latestRaw !== null && inspection.needsBackup) {
      const backup = ensureCorruptBackupBeforeOverwrite(storage, latestRaw, inspection, nowIso);
      if (!backup.ok) {
        return {
          ok: false,
          code: 'backup_failed',
          error: backup.error,
          warning: backup.error,
        };
      }
      backupWarning = backup.warning;
    }

    let serializedFallback: string;
    try {
      serializedFallback = JSON.stringify(fallback);
    } catch {
      return {
        ok: false,
        code: 'write_failed',
        error: 'Could not serialize the demonstration dataset for browser storage.',
      };
    }

    const nextEpoch = Math.max(epochState.epoch, expectedEpoch) + 1;
    const resettingEpoch: EpochRecord = { epoch: nextEpoch, resetAt: nowIso, phase: 'resetting' };
    const readyEpoch: EpochRecord = { epoch: nextEpoch, resetAt: nowIso, phase: 'ready' };

    // Step 1: Publish resetting epoch FIRST so other tabs never temporarily merge pre-reset reports.
    try {
      storage.setItem(REPORTS_EPOCH_KEY, JSON.stringify(resettingEpoch));
    } catch (err) {
      const message = `Reset blocked because cross-tab sync state could not be updated (${formatStorageError(err)}).`;
      return {
        ok: false,
        code: 'write_failed',
        error: message,
        warning: backupWarning ? `${message} ${backupWarning}` : message,
      };
    }

    // Step 2: Replace main dataset with fallback.
    try {
      storage.setItem(REPORTS_STORAGE_KEY, serializedFallback);
    } catch (err) {
      // Best-effort rollback of epoch key if main write failed.
      if (epochState.raw !== null) {
        try {
          storage.setItem(REPORTS_EPOCH_KEY, epochState.raw);
        } catch {
          // Rollback failed; surface explicit error below.
        }
      } else if (typeof storage.removeItem === 'function') {
        try {
          storage.removeItem(REPORTS_EPOCH_KEY);
        } catch {
          // Ignore rollback failure.
        }
      }
      const message = formatStorageError(err);
      return {
        ok: false,
        code: 'write_failed',
        error: message,
        warning: backupWarning ? `${message} ${backupWarning}` : message,
      };
    }

    // Step 3: Mark epoch ready. Even if this fails, main key is already reset and epoch is incremented.
    try {
      storage.setItem(REPORTS_EPOCH_KEY, JSON.stringify(readyEpoch));
    } catch (err) {
      const message = `Dataset was reset, but finalizing cross-tab sync state failed (${formatStorageError(err)}). Reload other open tabs before saving.`;
      return {
        ok: false,
        code: 'write_failed',
        error: message,
        warning: backupWarning ? `${message} ${backupWarning}` : message,
      };
    }

    return {
      ok: true,
      reports: fallback,
      epoch: nextEpoch,
      warning: backupWarning,
      payload: undefined,
    };
  }, lockManager);

  if (!lockResult.ok) {
    return {
      ok: false,
      code: 'lock_failed',
      error: lockResult.error,
      warning: lockResult.error,
      coordinated: lockResult.coordinated,
    };
  }

  return { ...lockResult.value, coordinated: lockResult.coordinated };
}
