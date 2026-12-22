import { CATEGORY_META, DEPARTMENTS, SEVERITY_META } from '../data/demoReports';
import { demoAIProvider } from '../services/aiAnalysisService';
import {
  AIAnalysisResult,
  CivicReport,
  DuplicateMatch,
  IssueCategory,
  ReportFilterState,
  ReportStatus,
  SeverityLevel,
  StatusHistoryEntry,
} from '../types/civic';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];
export const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024;

export interface DashboardMetrics {
  total: number;
  submitted: number;
  underReview: number;
  assigned: number;
  resolved: number;
  categoryCounts: Array<{
    category: IssueCategory;
    label: string;
    count: number;
    percentage: number;
  }>;
  duplicateReportIds: string[];
  highPriorityReports: CivicReport[];
}

export function defaultTeamForCategory(category?: IssueCategory): string {
  switch (category) {
    case IssueCategory.WasteManagement:
      return DEPARTMENTS[1];
    case IssueCategory.BrokenStreetlights:
      return DEPARTMENTS[2];
    case IssueCategory.DrainageProblems:
      return DEPARTMENTS[3];
    default:
      return DEPARTMENTS[0];
  }
}

export function createHistoryEntryId(
  reportId: string,
  existingHistory: ReadonlyArray<{ id: string }> = []
): string {
  const existingIds = new Set(existingHistory.map((entry) => entry.id));
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    const candidate = `h-${reportId}-${cryptoObj.randomUUID()}`;
    if (!existingIds.has(candidate)) return candidate;
  }

  let seq = existingHistory.length + 1;
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 8);
  let candidate = `h-${reportId}-${stamp}-${seq}-${rand}`;
  while (existingIds.has(candidate)) {
    seq += 1;
    candidate = `h-${reportId}-${stamp}-${seq}-${rand}`;
  }
  return candidate;
}

export function generateTrackingId(
  existingReports: CivicReport[],
  year: number = new Date().getFullYear()
): string {
  let maxNumber = 1000;

  for (const report of existingReports) {
    const match = report.id.match(/(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNumber) {
        maxNumber = num;
      }
    }
  }

  return `CIV-${year}-${maxNumber + 1}`;
}

export function filterAndSortReports(
  reports: CivicReport[],
  filters: ReportFilterState
): CivicReport[] {
  const filtered = reports.filter((report) => {
    if (filters.category !== 'all' && report.category !== filters.category) {
      return false;
    }
    if (filters.status !== 'all' && report.status !== filters.status) {
      return false;
    }
    if (filters.query.trim().length > 0) {
      const score = demoAIProvider.scoreNaturalLanguageQuery(filters.query, report);
      if (score === 0) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sortBy === 'oldest') {
      return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
    }
    if (filters.sortBy === 'severity') {
      const diff =
        SEVERITY_META[b.aiAnalysis.suggestedSeverity].rank -
        SEVERITY_META[a.aiAnalysis.suggestedSeverity].rank;
      if (diff !== 0) return diff;
    }
    return new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime();
  });
}

export function computeDashboardMetrics(reports: CivicReport[]): DashboardMetrics {
  const total = reports.length;
  const submitted = reports.filter((r) => r.status === ReportStatus.Submitted).length;
  const underReview = reports.filter((r) => r.status === ReportStatus.UnderReview).length;
  const assigned = reports.filter((r) => r.status === ReportStatus.Assigned).length;
  const resolved = reports.filter((r) => r.status === ReportStatus.Resolved).length;

  const categories = Object.values(IssueCategory);
  const categoryCounts = categories.map((category) => {
    const count = reports.filter((r) => r.category === category).length;
    return {
      category,
      label: CATEGORY_META[category].label,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    };
  });

  const duplicateIds = new Set<string>();
  for (const report of reports) {
    if (report.aiAnalysis.duplicateMatches.length > 0) {
      duplicateIds.add(report.id);
      for (const match of report.aiAnalysis.duplicateMatches) {
        duplicateIds.add(match.reportId);
      }
    }
  }

  const highPriorityReports = [...reports]
    .filter(
      (r) =>
        r.status !== ReportStatus.Resolved &&
        (r.aiAnalysis.suggestedSeverity === SeverityLevel.Urgent ||
          r.aiAnalysis.suggestedSeverity === SeverityLevel.High)
    )
    .sort(
      (a, b) =>
        SEVERITY_META[b.aiAnalysis.suggestedSeverity].rank -
        SEVERITY_META[a.aiAnalysis.suggestedSeverity].rank
    );

  return {
    total,
    submitted,
    underReview,
    assigned,
    resolved,
    categoryCounts,
    duplicateReportIds: Array.from(duplicateIds),
    highPriorityReports,
  };
}

export interface DuplicatePair {
  primary: CivicReport;
  candidate: CivicReport;
  similarityScore: number;
  reason: string;
}

export function getDuplicatePairs(reports: CivicReport[]): DuplicatePair[] {
  const byId = new Map(reports.map((r) => [r.id, r]));
  const seenKeys = new Set<string>();
  const pairs: DuplicatePair[] = [];

  for (const report of reports) {
    for (const match of report.aiAnalysis.duplicateMatches) {
      const other = byId.get(match.reportId);
      if (!other || other.id === report.id) continue;
      const key = [report.id, other.id].sort().join('::');
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      pairs.push({
        primary: report,
        candidate: other,
        similarityScore: match.similarityScore,
        reason: match.reason,
      });
    }
  }

  return pairs.sort((a, b) => b.similarityScore - a.similarityScore);
}

export interface StatusTransitionValidation {
  valid: boolean;
  error?: string;
}

export function validateStatusTransition(
  nextStatus: ReportStatus,
  evidenceText?: string
): StatusTransitionValidation {
  if (nextStatus === ReportStatus.Resolved) {
    const trimmed = (evidenceText ?? '').trim();
    if (trimmed.length < 10) {
      return {
        valid: false,
        error:
          'Resolution requires a short evidence summary (at least 10 characters) describing what was completed and verified.',
      };
    }
  }
  return { valid: true };
}

export interface WizardValidationErrors {
  image?: string;
  location?: string;
  description?: string;
  reporterName?: string;
}

export function validateWizardDetails(input: {
  location: string;
  description: string;
  reporterName?: string;
}): WizardValidationErrors {
  const errors: WizardValidationErrors = {};
  if (input.location.trim().length < 5) {
    errors.location = 'Please enter a street address, intersection, or nearby landmark (at least 5 characters).';
  }
  if (input.description.trim().length < 15) {
    errors.description = 'Please describe the problem briefly so a reviewer can locate and assess it (at least 15 characters).';
  }
  if (input.reporterName !== undefined && input.reporterName.trim().length === 1) {
    errors.reporterName = 'Please enter at least 2 characters or leave blank to report as Neighborhood Resident.';
  }
  return errors;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function buildShortTitle(category: IssueCategory, location: string): string {
  const cleanLoc = location.split(',')[0].trim();
  const maxLen = 48;
  if (cleanLoc.length <= maxLen) {
    return `${CATEGORY_META[category].label} at ${cleanLoc}`;
  }
  const sliced = cleanLoc.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const shortLoc = (lastSpace > 18 ? sliced.slice(0, lastSpace) : sliced).trim();
  return `${CATEGORY_META[category].label} at ${shortLoc}…`;
}

export function districtToCoordinates(district: string, seedOffset: number): { x: number; y: number; district: string } {
  const baseMap: Record<string, { x: number; y: number }> = {
    Northside: { x: 30, y: 26 },
    'Civic Center': { x: 48, y: 46 },
    Riverside: { x: 74, y: 31 },
    'Elm Park': { x: 66, y: 60 },
    Westgate: { x: 22, y: 64 },
    'Market Square': { x: 50, y: 74 },
  };
  const base = baseMap[district] ?? { x: 50, y: 50 };
  const dx = ((seedOffset * 7) % 13) - 6;
  const dy = ((seedOffset * 11) % 11) - 5;
  return {
    x: Math.max(10, Math.min(90, base.x + dx)),
    y: Math.max(12, Math.min(88, base.y + dy)),
    district,
  };
}

export interface StatusUpdateOptions {
  actor?: string;
  note?: string;
  assignedTeam?: string;
  evidenceSummary?: string;
  timestamp?: string;
}

export type ApplyStatusUpdateResult =
  | {
      ok: true;
      reports: CivicReport[];
      updatedReport: CivicReport;
    }
  | {
      ok: false;
      error: string;
    };

export function applyStatusUpdate(
  reports: CivicReport[],
  reportId: string,
  nextStatus: ReportStatus,
  options?: StatusUpdateOptions
): ApplyStatusUpdateResult {
  const validation = validateStatusTransition(nextStatus, options?.evidenceSummary);
  if (!validation.valid) {
    return {
      ok: false,
      error: validation.error ?? 'Status transition is invalid.',
    };
  }

  const target = reports.find((report) => report.id === reportId);
  if (!target) {
    return {
      ok: false,
      error: `Report ${reportId} was not found.`,
    };
  }

  const now = options?.timestamp ?? new Date().toISOString();
  const trimmedNote = options?.note?.trim();
  const trimmedEvidence = options?.evidenceSummary?.trim();
  const resolvedTeam =
    options?.assignedTeam !== undefined ? options.assignedTeam : target.assignedTeam;

  const entryNote =
    trimmedNote ||
    (nextStatus === ReportStatus.Resolved
      ? 'Resolved with documented evidence summary.'
      : nextStatus === ReportStatus.Assigned && resolvedTeam
        ? `Assigned to ${resolvedTeam}.`
        : `Status changed to ${nextStatus.replace('_', ' ')}.`);

  const newEntry: StatusHistoryEntry = {
    id: createHistoryEntryId(reportId, target.statusHistory),
    status: nextStatus,
    timestamp: now,
    actor: options?.actor?.trim() || 'Demo Admin Reviewer',
    note: entryNote,
    evidenceSummary: nextStatus === ReportStatus.Resolved ? trimmedEvidence : undefined,
  };

  const updatedReport: CivicReport = {
    ...target,
    status: nextStatus,
    updatedAt: now,
    assignedTeam: resolvedTeam,
    resolutionEvidence:
      nextStatus === ReportStatus.Resolved ? trimmedEvidence : target.resolutionEvidence,
    statusHistory: [...target.statusHistory, newEntry],
    adminNotes: [...target.adminNotes],
  };

  return {
    ok: true,
    reports: reports.map((report) => (report.id === reportId ? updatedReport : report)),
    updatedReport,
  };
}

export interface NormalizationReport {
  reports: CivicReport[];
  recoveredCount: number;
  rejectedCount: number;
  reasons: string[];
  usedFallback: boolean;
  warning: string | null;
}

const VALID_CATEGORIES = new Set<string>(Object.values(IssueCategory));
const VALID_STATUSES = new Set<string>(Object.values(ReportStatus));
const VALID_SEVERITIES = new Set<string>(Object.values(SeverityLevel));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeIsoDate(value: unknown, fallbackIso: string): { value: string; repaired: boolean } {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return { value, repaired: false };
    }
  }
  return { value: fallbackIso, repaired: true };
}

function normalizeSafeImageUrl(
  value: unknown,
  category: IssueCategory
): { value: string; repaired: boolean } {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const isRelativeAsset = trimmed.startsWith('/');
    const isRasterDataUrl =
      trimmed.startsWith('data:image/jpeg;base64,') ||
      trimmed.startsWith('data:image/png;base64,') ||
      trimmed.startsWith('data:image/webp;base64,');
    const isHttpUrl = /^https?:\/\//i.test(trimmed);
    if (isRelativeAsset || isRasterDataUrl || isHttpUrl) {
      return { value: trimmed, repaired: false };
    }
  }
  return { value: CATEGORY_META[category].defaultImage, repaired: true };
}

function normalizeDuplicateMatches(value: unknown): {
  matches: DuplicateMatch[];
  repaired: boolean;
} {
  if (!Array.isArray(value)) {
    return { matches: [], repaired: value !== undefined };
  }
  let repaired = false;
  const matches: DuplicateMatch[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      repaired = true;
      continue;
    }
    const reportId = asNonEmptyString(item.reportId);
    const reason = asNonEmptyString(item.reason);
    const score =
      typeof item.similarityScore === 'number' && Number.isFinite(item.similarityScore)
        ? Math.max(0, Math.min(1, item.similarityScore))
        : null;
    if (!reportId || score === null) {
      repaired = true;
      continue;
    }
    matches.push({
      reportId,
      similarityScore: score,
      reason: reason ?? 'Similar report flagged in local demo data.',
    });
    if (!reason) repaired = true;
  }
  return { matches, repaired };
}

function normalizeAIAnalysis(
  value: unknown,
  category: IssueCategory
): { value: AIAnalysisResult; repaired: boolean } {
  if (!isRecord(value)) {
    return {
      repaired: true,
      value: {
        isDemoData: true,
        suggestedCategory: category,
        confidenceScore: 0.7,
        generatedSummary: 'Recovered demonstration report without original simulated AI details.',
        suggestedSeverity: SeverityLevel.Medium,
        severityRationale: 'Default severity assigned during local storage recovery.',
        duplicateMatches: [],
        detectedKeywords: [],
        modelNote: 'Simulated vision and text classification output for prototype demonstration only.',
      },
    };
  }

  let repaired = false;
  const suggestedCategory =
    typeof value.suggestedCategory === 'string' && VALID_CATEGORIES.has(value.suggestedCategory)
      ? (value.suggestedCategory as IssueCategory)
      : (() => {
          repaired = true;
          return category;
        })();

  const confidenceScore =
    typeof value.confidenceScore === 'number' && Number.isFinite(value.confidenceScore)
      ? Math.max(0, Math.min(1, value.confidenceScore))
      : (() => {
          repaired = true;
          return 0.7;
        })();

  const suggestedSeverity =
    typeof value.suggestedSeverity === 'string' && VALID_SEVERITIES.has(value.suggestedSeverity)
      ? (value.suggestedSeverity as SeverityLevel)
      : (() => {
          repaired = true;
          return SeverityLevel.Medium;
        })();

  const dup = normalizeDuplicateMatches(value.duplicateMatches);
  if (dup.repaired) repaired = true;

  const detectedKeywords = Array.isArray(value.detectedKeywords)
    ? value.detectedKeywords.filter((k): k is string => typeof k === 'string')
    : (() => {
        repaired = value.detectedKeywords !== undefined;
        return [];
      })();

  const generatedSummary =
    asNonEmptyString(value.generatedSummary) ??
    (() => {
      repaired = true;
      return 'Recovered demonstration report summary.';
    })();

  const severityRationale =
    asNonEmptyString(value.severityRationale) ??
    (() => {
      repaired = true;
      return 'Default rationale restored during local storage recovery.';
    })();

  const modelNote =
    asNonEmptyString(value.modelNote) ??
    (() => {
      repaired = true;
      return 'Simulated vision and text classification output for prototype demonstration only.';
    })();

  if (value.isDemoData !== true) repaired = true;

  return {
    repaired,
    value: {
      isDemoData: true,
      suggestedCategory,
      confidenceScore,
      generatedSummary,
      suggestedSeverity,
      severityRationale,
      duplicateMatches: dup.matches,
      detectedKeywords,
      modelNote,
    },
  };
}

function normalizeStatusHistory(
  value: unknown,
  reportId: string,
  status: ReportStatus,
  submittedAt: string,
  reporterName: string,
  resolutionEvidence?: string
): { entries: StatusHistoryEntry[]; repaired: boolean } {
  if (!Array.isArray(value)) {
    return {
      repaired: true,
      entries: [
        {
          id: createHistoryEntryId(reportId, []),
          status,
          timestamp: submittedAt,
          actor: `${reporterName} · Recovered Record`,
          note: 'Status history was missing and reconstructed from the saved report status.',
          evidenceSummary: status === ReportStatus.Resolved ? resolutionEvidence : undefined,
        },
      ],
    };
  }

  let repaired = false;
  const entries: StatusHistoryEntry[] = [];
  const seenIds = new Set<string>();

  for (const item of value) {
    if (!isRecord(item)) {
      repaired = true;
      continue;
    }
    const entryStatus =
      typeof item.status === 'string' && VALID_STATUSES.has(item.status)
        ? (item.status as ReportStatus)
        : null;
    if (!entryStatus) {
      repaired = true;
      continue;
    }
    const ts = normalizeIsoDate(item.timestamp, submittedAt);
    if (ts.repaired) repaired = true;

    let id = asNonEmptyString(item.id);
    if (!id || seenIds.has(id)) {
      id = createHistoryEntryId(reportId, entries);
      repaired = true;
    }
    seenIds.add(id);

    const actor = asNonEmptyString(item.actor) ?? 'Demo System';
    if (!asNonEmptyString(item.actor)) repaired = true;

    const note = asNonEmptyString(item.note) ?? `Status recorded as ${entryStatus.replace('_', ' ')}.`;
    if (!asNonEmptyString(item.note)) repaired = true;

    const evidenceSummary =
      typeof item.evidenceSummary === 'string' && item.evidenceSummary.trim().length > 0
        ? item.evidenceSummary.trim()
        : undefined;

    entries.push({
      id,
      status: entryStatus,
      timestamp: ts.value,
      actor,
      note,
      ...(evidenceSummary ? { evidenceSummary } : {}),
    });
  }

  if (entries.length === 0) {
    repaired = true;
    entries.push({
      id: createHistoryEntryId(reportId, []),
      status,
      timestamp: submittedAt,
      actor: `${reporterName} · Recovered Record`,
      note: 'Status history was rebuilt from the saved report state.',
      evidenceSummary: status === ReportStatus.Resolved ? resolutionEvidence : undefined,
    });
  }

  return { entries, repaired };
}

export function normalizeStoredReports(
  raw: unknown,
  fallback: CivicReport[]
): NormalizationReport {
  if (!Array.isArray(raw)) {
    return {
      reports: fallback,
      recoveredCount: 0,
      rejectedCount: 0,
      reasons: ['Stored report payload was not an array.'],
      usedFallback: true,
      warning:
        'Saved browser data was unreadable (not a valid report list), so the demonstration dataset was loaded temporarily.',
    };
  }

  if (raw.length === 0) {
    return {
      reports: fallback,
      recoveredCount: 0,
      rejectedCount: 0,
      reasons: ['Stored report list was empty.'],
      usedFallback: true,
      warning:
        'Saved browser report list was empty, so the demonstration dataset was loaded.',
    };
  }

  const reasons: string[] = [];
  let recoveredCount = 0;
  let rejectedCount = 0;
  const byId = new Map<string, CivicReport>();
  const nowFallback = new Date().toISOString();

  raw.forEach((entry, index) => {
    const label = `Entry ${index + 1}`;
    if (!isRecord(entry)) {
      rejectedCount += 1;
      reasons.push(`${label} rejected: record is not an object.`);
      return;
    }

    const id = asNonEmptyString(entry.id);
    if (!id) {
      rejectedCount += 1;
      reasons.push(`${label} rejected: missing required report id.`);
      return;
    }

    const rawCategory = entry.category;
    const aiSuggested =
      isRecord(entry.aiAnalysis) &&
      typeof entry.aiAnalysis.suggestedCategory === 'string' &&
      VALID_CATEGORIES.has(entry.aiAnalysis.suggestedCategory)
        ? (entry.aiAnalysis.suggestedCategory as IssueCategory)
        : null;

    let repaired = false;
    const entryIssues: string[] = [];

    let category: IssueCategory | null = null;
    if (typeof rawCategory === 'string' && VALID_CATEGORIES.has(rawCategory)) {
      category = rawCategory as IssueCategory;
    } else if (aiSuggested) {
      category = aiSuggested;
      repaired = true;
      entryIssues.push('recovered category from aiAnalysis');
    }

    if (!category) {
      rejectedCount += 1;
      reasons.push(`${label} (${id}) rejected: invalid or missing category.`);
      return;
    }

    const rawStatus = entry.status;
    let status: ReportStatus | null = null;
    if (typeof rawStatus === 'string' && VALID_STATUSES.has(rawStatus)) {
      status = rawStatus as ReportStatus;
    } else if (Array.isArray(entry.statusHistory) && entry.statusHistory.length > 0) {
      const last = entry.statusHistory[entry.statusHistory.length - 1];
      if (isRecord(last) && typeof last.status === 'string' && VALID_STATUSES.has(last.status)) {
        status = last.status as ReportStatus;
        repaired = true;
        entryIssues.push('recovered status from statusHistory');
      }
    }

    if (!status) {
      rejectedCount += 1;
      reasons.push(`${label} (${id}) rejected: invalid or missing status.`);
      return;
    }

    const rawLocation = asNonEmptyString(entry.location);
    const rawDescription = asNonEmptyString(entry.description);
    const rawTitle = asNonEmptyString(entry.title);

    if (!rawLocation && !rawDescription && !rawTitle) {
      rejectedCount += 1;
      reasons.push(`${label} (${id}) rejected: missing title, location, and description.`);
      return;
    }

    const location = rawLocation ?? 'Location unavailable (recovered record)';
    if (!rawLocation) {
      repaired = true;
      entryIssues.push('defaulted missing location');
    }

    const description = rawDescription ?? 'Description unavailable (recovered record).';
    if (!rawDescription) {
      repaired = true;
      entryIssues.push('defaulted missing description');
    }

    const title = rawTitle ?? buildShortTitle(category, location);
    if (!rawTitle) {
      repaired = true;
      entryIssues.push('rebuilt missing title');
    }

    const district = asNonEmptyString(entry.district) ?? 'Civic Center';
    if (!asNonEmptyString(entry.district)) {
      repaired = true;
      entryIssues.push('defaulted missing district');
    }

    let coordinates: CivicReport['coordinates'];
    if (
      isRecord(entry.coordinates) &&
      typeof entry.coordinates.x === 'number' &&
      Number.isFinite(entry.coordinates.x) &&
      typeof entry.coordinates.y === 'number' &&
      Number.isFinite(entry.coordinates.y)
    ) {
      coordinates = {
        x: Math.max(0, Math.min(100, entry.coordinates.x)),
        y: Math.max(0, Math.min(100, entry.coordinates.y)),
        district: asNonEmptyString(entry.coordinates.district) ?? district,
      };
    } else {
      coordinates = districtToCoordinates(district, index + 1);
      repaired = true;
      entryIssues.push('rebuilt coordinates');
    }

    const submitted = normalizeIsoDate(entry.submittedAt, nowFallback);
    if (submitted.repaired) {
      repaired = true;
      entryIssues.push('repaired submittedAt');
    }

    const updated = normalizeIsoDate(entry.updatedAt, submitted.value);
    if (updated.repaired) {
      repaired = true;
      entryIssues.push('repaired updatedAt');
    }

    const reporterName = asNonEmptyString(entry.reporterName) ?? 'Neighborhood Resident';
    if (!asNonEmptyString(entry.reporterName)) {
      repaired = true;
      entryIssues.push('defaulted reporterName');
    }

    const img = normalizeSafeImageUrl(entry.imageUrl, category);
    if (img.repaired) {
      repaired = true;
      entryIssues.push('replaced unsupported imageUrl');
    }

    const imageAlt = asNonEmptyString(entry.imageAlt) ?? CATEGORY_META[category].defaultImageAlt;
    if (!asNonEmptyString(entry.imageAlt)) {
      repaired = true;
      entryIssues.push('defaulted imageAlt');
    }

    const resolutionEvidence =
      typeof entry.resolutionEvidence === 'string' && entry.resolutionEvidence.trim().length > 0
        ? entry.resolutionEvidence.trim()
        : undefined;

    const assignedTeam =
      typeof entry.assignedTeam === 'string' && entry.assignedTeam.trim().length > 0
        ? entry.assignedTeam.trim()
        : undefined;

    const ai = normalizeAIAnalysis(entry.aiAnalysis, category);
    if (ai.repaired) {
      repaired = true;
      entryIssues.push('repaired aiAnalysis');
    }

    const history = normalizeStatusHistory(
      entry.statusHistory,
      id,
      status,
      submitted.value,
      reporterName,
      resolutionEvidence
    );
    if (history.repaired) {
      repaired = true;
      entryIssues.push('repaired statusHistory');
    }

    let adminNotes: string[];
    if (Array.isArray(entry.adminNotes)) {
      const validNotes = entry.adminNotes.filter(
        (n): n is string => typeof n === 'string' && n.trim().length > 0
      );
      if (validNotes.length !== entry.adminNotes.length) {
        repaired = true;
        entryIssues.push('cleaned invalid adminNotes');
      }
      adminNotes = validNotes;
    } else {
      adminNotes = [];
      if (entry.adminNotes !== undefined) {
        repaired = true;
        entryIssues.push('rebuilt adminNotes');
      }
    }

    const citizenCategoryOverride =
      typeof entry.citizenCategoryOverride === 'boolean'
        ? entry.citizenCategoryOverride
        : category !== ai.value.suggestedCategory;
    if (typeof entry.citizenCategoryOverride !== 'boolean') {
      repaired = true;
      entryIssues.push('repaired citizenCategoryOverride');
    }

    const normalized: CivicReport = {
      id,
      title,
      category,
      citizenCategoryOverride,
      description,
      location,
      district,
      coordinates,
      imageUrl: img.value,
      imageAlt,
      submittedAt: submitted.value,
      updatedAt: updated.value,
      reporterName,
      status,
      assignedTeam,
      resolutionEvidence,
      aiAnalysis: ai.value,
      statusHistory: history.entries,
      adminNotes,
    };

    if (repaired) {
      recoveredCount += 1;
      reasons.push(`${label} (${id}) recovered: ${entryIssues.join(', ')}.`);
    }

    const existing = byId.get(id);
    if (existing) {
      rejectedCount += 1;
      const existingTs = Date.parse(existing.updatedAt) || 0;
      const nextTs = Date.parse(normalized.updatedAt) || 0;
      if (nextTs >= existingTs) {
        reasons.push(`${label} (${id}) deduplicated: kept newer record.`);
        byId.set(id, mergeSingleReport(existing, normalized));
      } else {
        reasons.push(`${label} (${id}) deduplicated: kept existing newer record.`);
        byId.set(id, mergeSingleReport(normalized, existing));
      }
    } else {
      byId.set(id, normalized);
    }
  });

  const normalizedReports = Array.from(byId.values());

  if (normalizedReports.length === 0) {
    return {
      reports: fallback,
      recoveredCount,
      rejectedCount,
      reasons,
      usedFallback: true,
      warning: `All ${rejectedCount} stored report record${rejectedCount === 1 ? '' : 's'} were unusable (${reasons[0] ?? 'unknown corruption'}). Loaded the demonstration dataset without overwriting saved storage.`,
    };
  }

  let warning: string | null = null;
  if (recoveredCount > 0 || rejectedCount > 0) {
    const parts: string[] = [];
    if (recoveredCount > 0) {
      parts.push(`${recoveredCount} recovered`);
    }
    if (rejectedCount > 0) {
      parts.push(`${rejectedCount} rejected`);
    }
    const detail = reasons.slice(0, 2).join(' ');
    warning = `Stored data check: ${parts.join(', ')}. ${detail}${reasons.length > 2 ? ` (+${reasons.length - 2} more)` : ''}`;
  }

  return {
    reports: normalizedReports,
    recoveredCount,
    rejectedCount,
    reasons,
    usedFallback: false,
    warning,
  };
}

function mergeSingleReport(a: CivicReport, b: CivicReport): CivicReport {
  const aTime = Date.parse(a.updatedAt) || 0;
  const bTime = Date.parse(b.updatedAt) || 0;
  const newer = bTime >= aTime ? b : a;
  const older = bTime >= aTime ? a : b;

  // Union statusHistory by id so no public note or status change from either tab is lost.
  const historyMap = new Map<string, StatusHistoryEntry>();
  for (const entry of older.statusHistory) {
    historyMap.set(entry.id, entry);
  }
  for (const entry of newer.statusHistory) {
    historyMap.set(entry.id, entry);
  }
  const mergedHistory = Array.from(historyMap.values()).sort((x, y) => {
    const tx = Date.parse(x.timestamp) || 0;
    const ty = Date.parse(y.timestamp) || 0;
    return tx - ty;
  });

  // Preserve unique internal admin notes from both versions (newer first).
  const notesSet = new Set<string>();
  const mergedNotes: string[] = [];
  for (const note of [...newer.adminNotes, ...older.adminNotes]) {
    if (!notesSet.has(note)) {
      notesSet.add(note);
      mergedNotes.push(note);
    }
  }

  return {
    ...newer,
    assignedTeam: newer.assignedTeam ?? older.assignedTeam,
    resolutionEvidence: newer.resolutionEvidence ?? older.resolutionEvidence,
    statusHistory: mergedHistory,
    adminNotes: mergedNotes,
  };
}

export function mergeReportLists(
  localReports: CivicReport[],
  incomingReports: CivicReport[]
): CivicReport[] {
  const merged = new Map<string, CivicReport>();
  for (const report of incomingReports) {
    merged.set(report.id, report);
  }
  for (const local of localReports) {
    const incoming = merged.get(local.id);
    if (!incoming) {
      merged.set(local.id, local);
    } else {
      merged.set(local.id, mergeSingleReport(local, incoming));
    }
  }
  return Array.from(merged.values()).sort((a, b) => {
    const ta = Date.parse(a.submittedAt) || 0;
    const tb = Date.parse(b.submittedAt) || 0;
    return tb - ta;
  });
}

export interface ImageHeaderValidation {
  valid: boolean;
  detectedMimeType?: AllowedImageMimeType;
  error?: string;
}

function startsWithAscii(bytes: Uint8Array, prefix: string): boolean {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

export function validateImageHeader(
  bytes: Uint8Array,
  declaredMimeType?: string
): ImageHeaderValidation {
  const mime = (declaredMimeType ?? '').toLowerCase();
  if (mime === 'image/svg+xml') {
    return {
      valid: false,
      error: 'SVG files are not supported. Please upload a JPG, PNG, or WebP photograph.',
    };
  }

  if (bytes.length < 12) {
    return {
      valid: false,
      error: 'This file is too short to be a valid JPG, PNG, or WebP image.',
    };
  }

  // Strip optional UTF-8 BOM and leading whitespace to detect disguised SVG/XML/HTML text.
  let textStart = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    textStart = 3;
  }
  while (
    textStart < bytes.length &&
    (bytes[textStart] === 0x20 ||
      bytes[textStart] === 0x09 ||
      bytes[textStart] === 0x0a ||
      bytes[textStart] === 0x0d)
  ) {
    textStart += 1;
  }
  const headText = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(textStart, Math.min(bytes.length, textStart + 256)))
    .toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype') ||
    headText.startsWith('<html') ||
    headText.includes('<svg')
  ) {
    return {
      valid: false,
      error: 'SVG and markup files are not supported. Please upload a JPG, PNG, or WebP photograph.',
    };
  }

  let detected: AllowedImageMimeType | null = null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detected = 'image/jpeg';
  } else if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    detected = 'image/png';
  } else if (
    startsWithAscii(bytes, 'RIFF') &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    detected = 'image/webp';
  }

  if (!detected) {
    return {
      valid: false,
      error: 'File content does not match a supported JPG, PNG, or WebP image format.',
    };
  }

  if (mime && ALLOWED_IMAGE_MIME_TYPES.includes(mime as AllowedImageMimeType) && mime !== detected) {
    return {
      valid: false,
      error: `File signature (${detected}) does not match the declared file type (${mime}).`,
    };
  }

  return {
    valid: true,
    detectedMimeType: detected,
  };
}

/**
 * Checks whether a JPEG, PNG, or WebP byte buffer contains EXIF/XMP/GPS or text metadata segments.
 */
export function hasExifOrXmpMetadata(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;

  // JPEG: walk markers before SOS (0xFFDA) looking for APP1 (0xFFE1: Exif/XMP) or APP13 (0xFFED: IPTC)
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      offset += 2;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker >= 0xd0 && marker <= 0xd7) continue; // RST markers
      if (offset + 1 >= bytes.length) break;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2) break;
      if (marker === 0xe1 || marker === 0xed) {
        return true;
      }
      offset += segmentLength;
    }
    return false;
  }

  // PNG: walk chunks looking for eXIf, tEXt, iTXt, zTXt
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    let offset = 8;
    while (offset + 8 <= bytes.length) {
      const length =
        ((bytes[offset] << 24) >>> 0) +
        (bytes[offset + 1] << 16) +
        (bytes[offset + 2] << 8) +
        bytes[offset + 3];
      const type = String.fromCharCode(
        bytes[offset + 4],
        bytes[offset + 5],
        bytes[offset + 6],
        bytes[offset + 7]
      );
      if (type === 'eXIf' || type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        return true;
      }
      if (type === 'IEND') break;
      offset += 12 + length;
    }
    return false;
  }

  // WebP: walk RIFF chunks looking for EXIF or XMP 
  if (
    startsWithAscii(bytes, 'RIFF') &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const fourCC = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      const size =
        bytes[offset + 4] |
        (bytes[offset + 5] << 8) |
        (bytes[offset + 6] << 16) |
        ((bytes[offset + 7] << 24) >>> 0);
      if (fourCC === 'EXIF' || fourCC === 'XMP ') {
        return true;
      }
      offset += 8 + size + (size % 2);
    }
    return false;
  }

  return false;
}

