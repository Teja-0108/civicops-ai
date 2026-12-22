import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_DEMO_REPORTS } from '../data/demoReports';
import { demoAIProvider } from '../services/aiAnalysisService';
import { IssueCategory, ReportStatus, SeverityLevel } from '../types/civic';
import {
  applyStatusUpdate,
  computeDashboardMetrics,
  createHistoryEntryId,
  defaultTeamForCategory,
  filterAndSortReports,
  generateTrackingId,
  getDuplicatePairs,
  hasExifOrXmpMetadata,
  mergeReportLists,
  normalizeStoredReports,
  validateImageHeader,
  validateStatusTransition,
  validateWizardDetails,
} from './reportLogic';

test('generateTrackingId increments past the highest existing report ID and respects year', () => {
  const nextId = generateTrackingId(INITIAL_DEMO_REPORTS, 2026);
  assert.equal(nextId, 'CIV-2026-1009');
  const nextYearId = generateTrackingId(INITIAL_DEMO_REPORTS, 2027);
  assert.equal(nextYearId, 'CIV-2027-1009');
  assert.equal(generateTrackingId(INITIAL_DEMO_REPORTS), `CIV-${new Date().getFullYear()}-1009`);
});

test('computeDashboardMetrics accurately tallies statuses and category totals', () => {
  const metrics = computeDashboardMetrics(INITIAL_DEMO_REPORTS);
  assert.equal(metrics.total, INITIAL_DEMO_REPORTS.length);
  assert.equal(
    metrics.submitted + metrics.underReview + metrics.assigned + metrics.resolved,
    metrics.total
  );
  assert.equal(metrics.resolved, 2);
  assert.ok(metrics.duplicateReportIds.includes('CIV-2026-1001'));
  assert.ok(metrics.duplicateReportIds.includes('CIV-2026-1005'));
});

test('filterAndSortReports filters by category, status, and natural-language query', () => {
  const roadOnly = filterAndSortReports(INITIAL_DEMO_REPORTS, {
    query: '',
    category: IssueCategory.RoadDamage,
    status: 'all',
    sortBy: 'newest',
  });
  assert.ok(roadOnly.length >= 2);
  assert.ok(roadOnly.every((r) => r.category === IssueCategory.RoadDamage));

  const potholeSearch = filterAndSortReports(INITIAL_DEMO_REPORTS, {
    query: 'pothole cedar',
    category: 'all',
    status: 'all',
    sortBy: 'newest',
  });
  assert.ok(potholeSearch.some((r) => r.id === 'CIV-2026-1001'));

  const resolvedOnly = filterAndSortReports(INITIAL_DEMO_REPORTS, {
    query: '',
    category: 'all',
    status: ReportStatus.Resolved,
    sortBy: 'newest',
  });
  assert.equal(resolvedOnly.length, 2);
});

test('getDuplicatePairs deduplicates symmetric pairs', () => {
  const pairs = getDuplicatePairs(INITIAL_DEMO_REPORTS);
  assert.equal(pairs.length, 1);
  const ids = [pairs[0].primary.id, pairs[0].candidate.id].sort();
  assert.deepEqual(ids, ['CIV-2026-1001', 'CIV-2026-1005']);
});

test('validateStatusTransition requires evidence before marking Resolved', () => {
  assert.equal(validateStatusTransition(ReportStatus.Assigned, '').valid, true);
  assert.equal(validateStatusTransition(ReportStatus.Resolved, '').valid, false);
  assert.equal(validateStatusTransition(ReportStatus.Resolved, 'done').valid, false);
  assert.equal(
    validateStatusTransition(ReportStatus.Resolved, 'Crew patched asphalt and photographed site').valid,
    true
  );
});

test('validateWizardDetails enforces location and description minimums', () => {
  const emptyErrors = validateWizardDetails({ location: 'ab', description: 'short' });
  assert.ok(emptyErrors.location);
  assert.ok(emptyErrors.description);

  const validErrors = validateWizardDetails({
    location: '123 Oak Street',
    description: 'Deep pothole forming right next to the neighborhood bus stop curb.',
  });
  assert.deepEqual(validErrors, {});
});

test('demoAIProvider clearly labels simulated outputs as DEMO DATA and detects category clues', () => {
  const result = demoAIProvider.analyzeSubmission({
    fileName: 'storm_drain_leaves.jpg',
    locationText: '84 Riverfront Drive',
    descriptionText: 'Water pooling at clogged storm drain grate near bike lane.',
    existingReports: INITIAL_DEMO_REPORTS,
  });

  assert.equal(result.isDemoData, true);
  assert.equal(result.suggestedCategory, IssueCategory.DrainageProblems);
  assert.ok(result.confidenceScore > 0.8);
  assert.ok(
    [SeverityLevel.Low, SeverityLevel.Medium, SeverityLevel.High, SeverityLevel.Urgent].includes(
      result.suggestedSeverity
    )
  );
});

test('buildShortTitle avoids cutting words mid-character', async () => {
  const { buildShortTitle } = await import('./reportLogic');
  const title = buildShortTitle(
    IssueCategory.BrokenStreetlights,
    '310 Birch Avenue by Transit Stop near Northgate Plaza Entrance'
  );
  assert.ok(!title.includes('Transi…'));
  assert.ok(title.startsWith('Broken streetlights at 310 Birch Avenue'));
});

test('defaultTeamForCategory maps each issue category to its matching department', () => {
  assert.equal(defaultTeamForCategory(IssueCategory.RoadDamage), 'Road Maintenance Crew A');
  assert.equal(defaultTeamForCategory(IssueCategory.WasteManagement), 'Sanitation Services Unit');
  assert.equal(
    defaultTeamForCategory(IssueCategory.BrokenStreetlights),
    'Street Lighting & Electrical'
  );
  assert.equal(
    defaultTeamForCategory(IssueCategory.DrainageProblems),
    'Stormwater & Drainage Team'
  );
});

test('applyStatusUpdate persists public notes, preserves history and internal notes, and isolates reports', () => {
  const targetId = 'CIV-2026-1001';
  const otherId = 'CIV-2026-1002';
  const originalTarget = INITIAL_DEMO_REPORTS.find((r) => r.id === targetId)!;
  const originalOther = INITIAL_DEMO_REPORTS.find((r) => r.id === otherId)!;
  const publicNote = 'Inspector scheduled for Tuesday morning site visit.';

  const first = applyStatusUpdate(INITIAL_DEMO_REPORTS, targetId, ReportStatus.Assigned, {
    note: publicNote,
    assignedTeam: defaultTeamForCategory(originalTarget.category),
    timestamp: '2026-12-22T09:00:00.000Z',
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;

  // Simulate JSON persistence round-trip (browser refresh).
  const reloaded = normalizeStoredReports(JSON.parse(JSON.stringify(first.reports)), INITIAL_DEMO_REPORTS);
  assert.equal(reloaded.usedFallback, false);
  assert.equal(reloaded.recoveredCount, 0);
  assert.equal(reloaded.rejectedCount, 0);

  const reloadedTarget = reloaded.reports.find((r) => r.id === targetId)!;
  const reloadedOther = reloaded.reports.find((r) => r.id === otherId)!;

  assert.equal(reloadedTarget.statusHistory.length, originalTarget.statusHistory.length + 1);
  assert.equal(reloadedTarget.statusHistory.at(-1)?.note, publicNote);
  assert.deepEqual(reloadedTarget.adminNotes, originalTarget.adminNotes);
  assert.ok(!reloadedTarget.adminNotes.includes(publicNote));
  assert.deepEqual(reloadedOther.statusHistory, originalOther.statusHistory);

  // Evidence is required and saved inline on Resolved history entries.
  const missingEvidence = applyStatusUpdate(reloaded.reports, targetId, ReportStatus.Resolved, {
    note: 'Trying to resolve without evidence',
    evidenceSummary: 'short',
  });
  assert.equal(missingEvidence.ok, false);

  const resolved = applyStatusUpdate(reloaded.reports, targetId, ReportStatus.Resolved, {
    note: 'Pothole repair verified.',
    evidenceSummary: 'Crew filled pothole with hot asphalt and photographed cured patch.',
    timestamp: '2026-12-22T10:00:00.000Z',
  });
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.updatedReport.statusHistory.length, originalTarget.statusHistory.length + 2);
  assert.equal(
    resolved.updatedReport.statusHistory.at(-1)?.evidenceSummary,
    'Crew filled pothole with hot asphalt and photographed cured patch.'
  );
  assert.equal(
    resolved.updatedReport.resolutionEvidence,
    'Crew filled pothole with hot asphalt and photographed cured patch.'
  );
  // Original array must stay unmutated.
  assert.equal(originalTarget.statusHistory.length, 2);
});

test('rapid consecutive status updates in the same millisecond produce unique history IDs', () => {
  const fixedTs = '2026-12-22T12:00:00.000Z';
  let current = INITIAL_DEMO_REPORTS;
  for (let i = 0; i < 10; i += 1) {
    const res = applyStatusUpdate(current, 'CIV-2026-1003', ReportStatus.UnderReview, {
      note: `Rapid update ${i + 1}`,
      timestamp: fixedTs,
    });
    assert.equal(res.ok, true);
    if (!res.ok) return;
    current = res.reports;
  }

  const report = current.find((r) => r.id === 'CIV-2026-1003')!;
  assert.equal(report.statusHistory.length, 11);
  const uniqueIds = new Set(report.statusHistory.map((e) => e.id));
  assert.equal(uniqueIds.size, 11);
  assert.ok(createHistoryEntryId('CIV-2026-1003', report.statusHistory).startsWith('h-CIV-2026-1003-'));
});

test('normalizeStoredReports preserves valid reports, recovers repairable ones, and reports rejections', () => {
  const validUserReport = {
    ...INITIAL_DEMO_REPORTS[0],
    id: 'CIV-2026-1099',
    title: 'User-created report',
  };
  const recoverableReport = {
    id: 'CIV-2026-1100',
    category: IssueCategory.WasteManagement,
    status: ReportStatus.Submitted,
    location: '90 Pine Street',
    description: 'Overflowing bin near transit stop.',
    imageUrl: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    // missing title, district, coordinates, statusHistory, adminNotes, aiAnalysis
  };
  const unrecoverableNull = null;
  const unrecoverableNoId = {
    category: IssueCategory.RoadDamage,
    status: ReportStatus.Submitted,
    location: '1 Main Street',
  };

  const result = normalizeStoredReports(
    [validUserReport, recoverableReport, unrecoverableNull, unrecoverableNoId],
    INITIAL_DEMO_REPORTS
  );

  assert.equal(result.usedFallback, false);
  assert.equal(result.reports.length, 2);
  assert.equal(result.recoveredCount, 1);
  assert.equal(result.rejectedCount, 2);
  assert.ok(result.warning?.includes('1 recovered'));
  assert.ok(result.warning?.includes('2 rejected'));
  assert.equal(result.reports[0].id, 'CIV-2026-1099');
  const recovered = result.reports.find((r) => r.id === 'CIV-2026-1100')!;
  assert.ok(recovered.imageUrl.startsWith('/src/assets/images/'));
  assert.equal(recovered.statusHistory.length, 1);
  assert.deepEqual(recovered.adminNotes, []);
  assert.equal(recovered.aiAnalysis.isDemoData, true);

  const nonArray = normalizeStoredReports({ broken: true }, INITIAL_DEMO_REPORTS);
  assert.equal(nonArray.usedFallback, true);
  assert.ok(nonArray.warning);
});

test('mergeReportLists preserves newer updates and unions concurrent statusHistory and adminNotes', () => {
  const base = INITIAL_DEMO_REPORTS.slice(0, 2);
  const tabA = applyStatusUpdate(base, 'CIV-2026-1001', ReportStatus.Assigned, {
    note: 'Tab A assignment note',
    assignedTeam: 'Road Maintenance Crew A',
    timestamp: '2026-12-22T10:00:00.000Z',
  });
  assert.equal(tabA.ok, true);
  if (!tabA.ok) return;

  const tabB = applyStatusUpdate(base, 'CIV-2026-1001', ReportStatus.UnderReview, {
    note: 'Tab B earlier review note',
    timestamp: '2026-12-22T09:55:00.000Z',
  });
  assert.equal(tabB.ok, true);
  if (!tabB.ok) return;

  const merged = mergeReportLists(tabA.reports, tabB.reports);
  const mergedReport = merged.find((r) => r.id === 'CIV-2026-1001')!;

  // Newer status from Tab A must not be overwritten by older Tab B snapshot.
  assert.equal(mergedReport.status, ReportStatus.Assigned);
  assert.equal(mergedReport.assignedTeam, 'Road Maintenance Crew A');
  // Both concurrent history entries must survive.
  assert.ok(mergedReport.statusHistory.some((e) => e.note === 'Tab A assignment note'));
  assert.ok(mergedReport.statusHistory.some((e) => e.note === 'Tab B earlier review note'));
});

test('validateImageHeader accepts real raster headers and rejects SVG, markup, and spoofed files', () => {
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  const spoofedText = new TextEncoder().encode('not really a jpeg file at all');

  assert.equal(validateImageHeader(jpegBytes, 'image/jpeg').valid, true);
  assert.equal(validateImageHeader(pngBytes, 'image/png').valid, true);
  assert.equal(validateImageHeader(webpBytes, 'image/webp').valid, true);

  // Reject SVG even if MIME is spoofed as PNG.
  assert.equal(validateImageHeader(svgBytes, 'image/svg+xml').valid, false);
  assert.equal(validateImageHeader(svgBytes, 'image/png').valid, false);
  // Reject MIME mismatch (PNG bytes claiming to be JPEG).
  assert.equal(validateImageHeader(pngBytes, 'image/jpeg').valid, false);
  // Reject random text pretending to be JPEG.
  assert.equal(validateImageHeader(spoofedText, 'image/jpeg').valid, false);
});

test('hasExifOrXmpMetadata detects EXIF/GPS APP1, PNG eXIf/tEXt, and WebP EXIF chunks', () => {
  // JPEG with APP1 (0xFFE1) Exif segment containing fake GPS tag
  const jpegWithExif = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // APP1 Exif
    0xff, 0xda, 0x00, 0x02, // SOS
    0xff, 0xd9, // EOI
  ]);
  const jpegClean = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46, // APP0 JFIF
    0xff, 0xda, 0x00, 0x02, // SOS
    0xff, 0xd9, // EOI
  ]);
  assert.equal(hasExifOrXmpMetadata(jpegWithExif), true);
  assert.equal(hasExifOrXmpMetadata(jpegClean), false);

  // PNG with eXIf chunk
  const pngWithExif = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x02, 0x65, 0x58, 0x49, 0x66, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
  ]);
  const pngClean = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0x00, 0x00, 0x00, 0x00,
  ]);
  assert.equal(hasExifOrXmpMetadata(pngWithExif), true);
  assert.equal(hasExifOrXmpMetadata(pngClean), false);

  // WebP with EXIF chunk
  const webpWithExif = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x14, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x45, 0x58, 0x49, 0x46, 0x04, 0x00, 0x00, 0x00, 0x45, 0x78, 0x69, 0x66,
  ]);
  const webpClean = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x0c, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x00, 0x00, 0x00, 0x00,
  ]);
  assert.equal(hasExifOrXmpMetadata(webpWithExif), true);
  assert.equal(hasExifOrXmpMetadata(webpClean), false);
});

