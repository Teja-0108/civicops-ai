import { useCallback, useEffect, useRef, useState } from 'react';
import { INITIAL_DEMO_REPORTS } from '../data/demoReports';
import {
  AIAnalysisResult,
  CivicReport,
  IssueCategory,
  ReportStatus,
} from '../types/civic';
import {
  applyStatusUpdate,
  buildShortTitle,
  createHistoryEntryId,
  districtToCoordinates,
  generateTrackingId,
  mergeReportLists,
  StatusUpdateOptions,
} from '../utils/reportLogic';
import {
  hasWebLocksSupport,
  inspectExistingBackup,
  inspectRawPayload,
  readEpochState,
  REPORTS_EPOCH_KEY,
  REPORTS_STORAGE_KEY,
  runTransactionalMutation,
  runTransactionalReset,
  TransactionFailureCode,
} from '../utils/storageIntegrity';

export { REPORTS_BACKUP_KEY, REPORTS_EPOCH_KEY, REPORTS_STORAGE_KEY } from '../utils/storageIntegrity';

export interface NewReportPayload {
  category: IssueCategory;
  citizenCategoryOverride: boolean;
  description: string;
  location: string;
  district: string;
  imageUrl: string;
  imageAlt: string;
  reporterName: string;
  aiAnalysis: AIAnalysisResult;
}

export type StoreActionResult<T = CivicReport> =
  | { ok: true; report: T; coordinated: boolean }
  | { ok: false; error: string; coordinated?: boolean };

export type StoreResetResult =
  | { ok: true; coordinated: boolean }
  | { ok: false; error: string; coordinated?: boolean };

const UNCOORDINATED_WARNING =
  'Cross-tab coordination (Web Locks API) is unavailable in this browser. Avoid editing reports simultaneously in multiple tabs—concurrent writes are not guaranteed race-free.';

interface InitialLoadResult {
  reports: CivicReport[];
  warnings: string[];
  epoch: number;
  epochPhase: 'resetting' | 'ready';
  coordinated: boolean;
}

function appendUniqueWarning(prev: string[], next: string | null | undefined): string[] {
  const trimmed = next?.trim();
  if (!trimmed) return prev;
  if (prev.includes(trimmed)) return prev;
  return [trimmed, ...prev];
}

function shouldSurfaceFailureWarning(code: TransactionFailureCode): boolean {
  return (
    code === 'write_failed' ||
    code === 'backup_failed' ||
    code === 'read_failed' ||
    code === 'epoch_corrupt' ||
    code === 'reset_in_progress' ||
    code === 'lock_failed' ||
    code === 'stale_epoch'
  );
}

function readInitialState(): InitialLoadResult {
  const warnings: string[] = [];
  const coordinated = hasWebLocksSupport();
  if (!coordinated) {
    warnings.push(UNCOORDINATED_WARNING);
  }

  try {
    const raw = window.localStorage.getItem(REPORTS_STORAGE_KEY);
    const epochState = readEpochState(window.localStorage);
    const inspection = inspectRawPayload(raw, INITIAL_DEMO_REPORTS);
    const backupCheck = inspectExistingBackup(window.localStorage);

    if (inspection.warning) warnings.push(inspection.warning);
    if (backupCheck.warning && !warnings.includes(backupCheck.warning)) {
      warnings.push(backupCheck.warning);
    }

    let epoch = 0;
    let epochPhase: 'resetting' | 'ready' = 'ready';
    if (!epochState.ok) {
      warnings.push(
        `${epochState.reason} Edits and resets are paused until "${REPORTS_EPOCH_KEY}" is inspected or cleared.`
      );
    } else {
      epoch = epochState.epoch;
      epochPhase = epochState.phase;
      if (epochState.phase === 'resetting') {
        warnings.push(
          'A previous dataset reset did not finish updating cross-tab sync state. Showing the demonstration dataset; reload or reset once storage is clear.'
        );
      }
    }

    return {
      reports: epochState.ok && epochState.phase === 'resetting' ? INITIAL_DEMO_REPORTS : inspection.reports,
      warnings,
      epoch,
      epochPhase,
      coordinated,
    };
  } catch {
    warnings.push(
      'Browser storage is unavailable or blocked. Loaded the demonstration dataset without overwriting saved storage.'
    );
    return {
      reports: INITIAL_DEMO_REPORTS,
      warnings,
      epoch: 0,
      epochPhase: 'ready',
      coordinated,
    };
  }
}

export function useReportsStore() {
  const [initialLoad] = useState<InitialLoadResult>(() => readInitialState());

  const [reports, setReports] = useState<CivicReport[]>(initialLoad.reports);
  const reportsRef = useRef<CivicReport[]>(initialLoad.reports);
  const epochRef = useRef<number>(initialLoad.epoch);
  const epochPhaseRef = useRef<'resetting' | 'ready'>(initialLoad.epochPhase);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [storageWarnings, setStorageWarnings] = useState<string[]>(initialLoad.warnings);
  const [isCrossTabCoordinated, setIsCrossTabCoordinated] = useState<boolean>(
    initialLoad.coordinated
  );

  const storageWarning = storageWarnings.length > 0 ? storageWarnings.join(' ') : null;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsLoading(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, []);

  const pushWarning = useCallback((message: string | null | undefined) => {
    setStorageWarnings((prev) => appendUniqueWarning(prev, message));
  }, []);

  const dismissStorageWarning = useCallback(() => {
    setStorageWarnings([]);
  }, []);

  const recordCoordination = useCallback(
    (coordinated: boolean) => {
      setIsCrossTabCoordinated(coordinated);
      if (!coordinated) {
        pushWarning(UNCOORDINATED_WARNING);
      }
    },
    [pushWarning]
  );

  // Cross-tab synchronization: handle resets/resetting epochs/clears by replacing state
  // (never resurrecting deleted records), and handle regular concurrent edits by merging snapshots.
  useEffect(() => {
    const applyResetSnapshot = (nextEpoch: number, phase: 'resetting' | 'ready') => {
      if (phase === 'resetting') {
        epochRef.current = nextEpoch;
        epochPhaseRef.current = 'resetting';
        reportsRef.current = INITIAL_DEMO_REPORTS;
        setReports(INITIAL_DEMO_REPORTS);
        pushWarning(
          'Another tab is resetting the demonstration dataset. This tab was refreshed so deleted reports are not restored.'
        );
        return;
      }

      try {
        const raw = window.localStorage.getItem(REPORTS_STORAGE_KEY);
        const inspection = inspectRawPayload(raw, INITIAL_DEMO_REPORTS);
        epochRef.current = nextEpoch;
        epochPhaseRef.current = 'ready';
        reportsRef.current = inspection.reports;
        setReports(inspection.reports);
        pushWarning(
          inspection.warning ??
            'Another tab reset the demonstration dataset. This tab was refreshed to the latest state.'
        );
      } catch {
        pushWarning('Another tab updated storage, but browser storage could not be read.');
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === REPORTS_EPOCH_KEY) {
        const epochState = readEpochState(window.localStorage);
        if (!epochState.ok) {
          pushWarning(
            `${epochState.reason} Edits and resets are paused until "${REPORTS_EPOCH_KEY}" is inspected or cleared.`
          );
          return;
        }
        if (
          epochState.epoch > epochRef.current ||
          (epochState.epoch === epochRef.current &&
            epochState.phase === 'ready' &&
            epochPhaseRef.current === 'resetting')
        ) {
          applyResetSnapshot(epochState.epoch, epochState.phase);
        }
        return;
      }

      if (event.key !== REPORTS_STORAGE_KEY && event.key !== null) return;

      const epochState = readEpochState(window.localStorage);
      if (!epochState.ok) {
        pushWarning(
          `${epochState.reason} Skipped merging incoming storage updates to avoid restoring stale reports.`
        );
        return;
      }

      if (event.newValue === null) {
        epochRef.current = epochState.epoch;
        reportsRef.current = INITIAL_DEMO_REPORTS;
        setReports(INITIAL_DEMO_REPORTS);
        pushWarning(
          'Saved browser report data was cleared in another tab. Showing the demonstration dataset.'
        );
        return;
      }

      if (epochState.phase === 'resetting' || epochState.epoch > epochRef.current) {
        applyResetSnapshot(epochState.epoch, epochState.phase);
        return;
      }

      const inspection = inspectRawPayload(event.newValue, INITIAL_DEMO_REPORTS);
      if (inspection.warning) {
        pushWarning(inspection.warning);
      }
      if (inspection.state === 'unparseable' || inspection.state === 'fallback') {
        return;
      }

      const merged = mergeReportLists(reportsRef.current, inspection.reports);
      reportsRef.current = merged;
      setReports(merged);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [pushWarning]);

  const addReport = useCallback(
    async (payload: NewReportPayload): Promise<StoreActionResult> => {
      const outcome = await runTransactionalMutation<CivicReport>({
        storage: window.localStorage,
        fallback: INITIAL_DEMO_REPORTS,
        expectedEpoch: epochRef.current,
        buildNext: (latestReports, nowIso) => {
          const id = generateTrackingId(latestReports);
          const coordinates = districtToCoordinates(payload.district, latestReports.length + 1);
          const reporter = payload.reporterName.trim() || 'Neighborhood Resident';

          const newReport: CivicReport = {
            id,
            title: buildShortTitle(payload.category, payload.location),
            category: payload.category,
            citizenCategoryOverride: payload.citizenCategoryOverride,
            description: payload.description.trim(),
            location: payload.location.trim(),
            district: payload.district,
            coordinates,
            imageUrl: payload.imageUrl,
            imageAlt: payload.imageAlt,
            submittedAt: nowIso,
            updatedAt: nowIso,
            reporterName: reporter,
            status: ReportStatus.Submitted,
            aiAnalysis: payload.aiAnalysis,
            statusHistory: [
              {
                id: createHistoryEntryId(id, []),
                status: ReportStatus.Submitted,
                timestamp: nowIso,
                actor: `${reporter} · Citizen Portal`,
                note: payload.citizenCategoryOverride
                  ? 'Report submitted after citizen updated suggested category.'
                  : 'Report submitted with photograph and confirmed category.',
              },
            ],
            adminNotes: [],
          };

          return {
            ok: true,
            nextReports: [newReport, ...latestReports],
            payload: newReport,
          };
        },
      });

      recordCoordination(outcome.coordinated);

      if (!outcome.ok) {
        if (outcome.code === 'stale_epoch' && outcome.latestReports && outcome.latestEpoch !== undefined) {
          epochRef.current = outcome.latestEpoch;
          reportsRef.current = outcome.latestReports;
          setReports(outcome.latestReports);
        }
        if (outcome.warning) {
          pushWarning(outcome.warning);
        } else if (shouldSurfaceFailureWarning(outcome.code)) {
          pushWarning(outcome.error);
        }
        return { ok: false, error: outcome.error, coordinated: outcome.coordinated };
      }

      epochRef.current = outcome.epoch;
      reportsRef.current = outcome.reports;
      setReports(outcome.reports);
      // Keep any existing recovery/corruption warning visible until explicitly acknowledged.
      if (outcome.warning) {
        pushWarning(outcome.warning);
      }
      return { ok: true, report: outcome.payload, coordinated: outcome.coordinated };
    },
    [pushWarning, recordCoordination]
  );

  const updateReportStatus = useCallback(
    async (
      reportId: string,
      nextStatus: ReportStatus,
      options?: StatusUpdateOptions
    ): Promise<StoreActionResult> => {
      const outcome = await runTransactionalMutation<CivicReport>({
        storage: window.localStorage,
        fallback: INITIAL_DEMO_REPORTS,
        expectedEpoch: epochRef.current,
        buildNext: (latestReports, nowIso) => {
          const applied = applyStatusUpdate(latestReports, reportId, nextStatus, {
            ...options,
            timestamp: options?.timestamp ?? nowIso,
          });
          if (!applied.ok) {
            return { ok: false, error: applied.error };
          }
          return {
            ok: true,
            nextReports: applied.reports,
            payload: applied.updatedReport,
          };
        },
      });

      recordCoordination(outcome.coordinated);

      if (!outcome.ok) {
        if (outcome.code === 'stale_epoch' && outcome.latestReports && outcome.latestEpoch !== undefined) {
          epochRef.current = outcome.latestEpoch;
          reportsRef.current = outcome.latestReports;
          setReports(outcome.latestReports);
        }
        if (outcome.warning) {
          pushWarning(outcome.warning);
        } else if (shouldSurfaceFailureWarning(outcome.code)) {
          pushWarning(outcome.error);
        }
        return { ok: false, error: outcome.error, coordinated: outcome.coordinated };
      }

      epochRef.current = outcome.epoch;
      reportsRef.current = outcome.reports;
      setReports(outcome.reports);
      if (outcome.warning) {
        pushWarning(outcome.warning);
      }
      return { ok: true, report: outcome.payload, coordinated: outcome.coordinated };
    },
    [pushWarning, recordCoordination]
  );

  const addAdminNote = useCallback(
    async (reportId: string, note: string): Promise<StoreActionResult> => {
      const trimmed = note.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please enter a note before saving.' };
      }

      const outcome = await runTransactionalMutation<CivicReport>({
        storage: window.localStorage,
        fallback: INITIAL_DEMO_REPORTS,
        expectedEpoch: epochRef.current,
        buildNext: (latestReports, nowIso) => {
          const target = latestReports.find((r) => r.id === reportId);
          if (!target) {
            return { ok: false, error: `Report ${reportId} was not found.` };
          }
          const updatedReport: CivicReport = {
            ...target,
            updatedAt: nowIso,
            adminNotes: [trimmed, ...target.adminNotes],
          };
          return {
            ok: true,
            nextReports: latestReports.map((report) =>
              report.id === reportId ? updatedReport : report
            ),
            payload: updatedReport,
          };
        },
      });

      recordCoordination(outcome.coordinated);

      if (!outcome.ok) {
        if (outcome.code === 'stale_epoch' && outcome.latestReports && outcome.latestEpoch !== undefined) {
          epochRef.current = outcome.latestEpoch;
          reportsRef.current = outcome.latestReports;
          setReports(outcome.latestReports);
        }
        if (outcome.warning) {
          pushWarning(outcome.warning);
        } else if (shouldSurfaceFailureWarning(outcome.code)) {
          pushWarning(outcome.error);
        }
        return { ok: false, error: outcome.error, coordinated: outcome.coordinated };
      }

      epochRef.current = outcome.epoch;
      reportsRef.current = outcome.reports;
      setReports(outcome.reports);
      if (outcome.warning) {
        pushWarning(outcome.warning);
      }
      return { ok: true, report: outcome.payload, coordinated: outcome.coordinated };
    },
    [pushWarning, recordCoordination]
  );

  const resetDemoData = useCallback(async (): Promise<StoreResetResult> => {
    const outcome = await runTransactionalReset({
      storage: window.localStorage,
      fallback: INITIAL_DEMO_REPORTS,
      expectedEpoch: epochRef.current,
    });

    recordCoordination(outcome.coordinated);

    if (!outcome.ok) {
      if (outcome.code === 'stale_epoch' && outcome.latestReports && outcome.latestEpoch !== undefined) {
        epochRef.current = outcome.latestEpoch;
        reportsRef.current = outcome.latestReports;
        setReports(outcome.latestReports);
      }
      if (outcome.warning) {
        pushWarning(outcome.warning);
      } else {
        pushWarning(outcome.error);
      }
      return { ok: false, error: outcome.error, coordinated: outcome.coordinated };
    }

    epochRef.current = outcome.epoch;
    reportsRef.current = outcome.reports;
    setReports(outcome.reports);
    if (outcome.warning) {
      pushWarning(outcome.warning);
    }
    return { ok: true, coordinated: outcome.coordinated };
  }, [pushWarning, recordCoordination]);

  return {
    reports,
    isLoading,
    storageWarning,
    storageWarnings,
    isCrossTabCoordinated,
    dismissStorageWarning,
    addReport,
    updateReportStatus,
    addAdminNote,
    resetDemoData,
  };
}
