import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { CATEGORY_META, DEPARTMENTS, STATUS_META } from '../../data/demoReports';
import { CivicReport, ReportStatus, RouteView } from '../../types/civic';
import { defaultTeamForCategory, formatDateTime } from '../../utils/reportLogic';
import { CivicImage } from '../ui/CivicImage';
import { DemoBadge } from '../ui/DemoBadge';
import { SeverityText, StatusText } from '../ui/StatusText';

interface ReportDetailsPageProps {
  report: CivicReport | undefined;
  allReports: CivicReport[];
  onUpdateStatus: (
    reportId: string,
    nextStatus: ReportStatus,
    options?: {
      actor?: string;
      note?: string;
      assignedTeam?: string;
      evidenceSummary?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onAddAdminNote: (reportId: string, note: string) => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (route: RouteView) => void;
}

export function ReportDetailsPage({
  report,
  allReports,
  onUpdateStatus,
  onAddAdminNote,
  onNavigate,
}: ReportDetailsPageProps) {
  const [nextStatus, setNextStatus] = useState<ReportStatus>(
    report?.status ?? ReportStatus.Submitted
  );
  const [assignedTeam, setAssignedTeam] = useState<string>(
    report?.assignedTeam ?? defaultTeamForCategory(report?.category)
  );
  const [reviewNote, setReviewNote] = useState<string>('');
  const [evidenceSummary, setEvidenceSummary] = useState<string>(report?.resolutionEvidence ?? '');
  const [internalNote, setInternalNote] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setFeedback(null);
    setReviewNote('');
    setInternalNote('');
  }, [report?.id]);

  useEffect(() => {
    if (report) {
      setNextStatus(report.status);
      setAssignedTeam(report.assignedTeam ?? defaultTeamForCategory(report.category));
      setEvidenceSummary(report.resolutionEvidence ?? '');
    }
  }, [report?.id, report?.status, report?.assignedTeam, report?.category, report?.resolutionEvidence]);

  if (!report) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 mx-auto flex items-center justify-center">
          <AlertCircle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-ink">Report not found</h1>
        <p className="text-ink-muted">
          That demonstration report ID does not exist in your current browser storage.
        </p>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'reports' })}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl cursor-pointer"
        >
          Back to community reports
        </button>
      </div>
    );
  }

  const cat = CATEGORY_META[report.category];
  const aiCat = CATEGORY_META[report.aiAnalysis.suggestedCategory];
  const duplicateReports = report.aiAnalysis.duplicateMatches
    .map((m) => ({
      match: m,
      target: allReports.find((r) => r.id === m.reportId),
    }))
    .filter((entry) => entry.target !== undefined);

  const handleSaveReview = async () => {
    const res = await onUpdateStatus(report.id, nextStatus, {
      actor: 'Demo Admin Reviewer',
      note: reviewNote.trim() || undefined,
      assignedTeam:
        nextStatus === ReportStatus.Assigned || nextStatus === ReportStatus.Resolved
          ? assignedTeam
          : report.assignedTeam,
      evidenceSummary: nextStatus === ReportStatus.Resolved ? evidenceSummary : undefined,
    });

    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Could not update status.' });
      return;
    }

    setReviewNote('');
    setFeedback({
      type: 'success',
      text: `Updated ${report.id} to ${STATUS_META[nextStatus].label} in local demo storage.`,
    });
  };

  const handleSaveInternalNote = async () => {
    if (!internalNote.trim()) return;
    const res = await onAddAdminNote(report.id, internalNote);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error ?? 'Could not save internal reviewer note.' });
      return;
    }
    setInternalNote('');
    setFeedback({ type: 'success', text: 'Internal reviewer note added.' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'reports' })}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to reports</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate({ page: 'track', initialId: report.id })}
          className="text-xs font-semibold text-civic-blue hover:text-blue-700 cursor-pointer"
        >
          Open citizen tracking view
        </button>
      </div>

      {/* Title Header */}
      <div className="bg-white border border-line rounded-2xl shadow-sm p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
            <span className="font-mono font-semibold text-ink">{report.id}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${cat.textClass}`}>{cat.label}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateTime(report.submittedAt)}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">{report.title}</h1>
          <p className="text-sm text-ink-muted inline-flex items-center gap-1.5">
            <MapPin className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden="true" />
            <span>
              {report.location} ({report.district})
            </span>
          </p>
        </div>
        <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
          <StatusText status={report.status} />
          <span className="text-xs text-ink-subtle">Reported by {report.reporterName}</span>
          {report.assignedTeam && (
            <span className="text-xs font-medium text-ink-muted">Team: {report.assignedTeam}</span>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Content */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-line rounded-2xl shadow-sm overflow-hidden">
            <div className="aspect-[16/10] bg-slate-100">
              <CivicImage
                src={report.imageUrl}
                alt={report.imageAlt}
                categoryFallback={report.category}
              />
            </div>
            <div className="p-6 space-y-3">
              <h2 className="text-base font-bold text-ink">Citizen description</h2>
              <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                {report.description}
              </p>
              {report.citizenCategoryOverride && (
                <p className="text-xs text-ink-subtle pt-1">
                  Citizen corrected the suggested category from {aiCat.label} to {cat.label} before
                  submitting.
                </p>
              )}
            </div>
          </div>

          {report.resolutionEvidence && (
            <div className="bg-green-50 border border-green-200 rounded-2xl p-6 space-y-1.5">
              <h2 className="text-sm font-bold text-green-800 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Documented resolution evidence (demo record)</span>
              </h2>
              <p className="text-sm text-green-900 leading-relaxed">{report.resolutionEvidence}</p>
            </div>
          )}

          {/* Status History */}
          <section className="bg-white border border-line rounded-2xl shadow-sm p-6 space-y-5">
            <h2 className="text-lg font-bold text-ink">Status history</h2>
            <ol className="space-y-4 border-l border-slate-200 pl-5 ml-1.5">
              {report.statusHistory.map((entry) => (
                <li key={entry.id} className="relative space-y-1">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full bg-white border-2 border-civic-blue"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusText status={entry.status} />
                    <span className="font-mono text-xs text-ink-subtle">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                  <p className="text-sm text-ink">{entry.note}</p>
                  {entry.evidenceSummary && (
                    <p className="text-xs text-green-800 bg-green-50 rounded-lg p-2.5 mt-1">
                      Evidence: {entry.evidenceSummary}
                    </p>
                  )}
                  <p className="text-xs text-ink-subtle">{entry.actor}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Right Column: AI Analysis + Duplicate Check + Admin Controls */}
        <div className="lg:col-span-5 space-y-6">
          {/* Simulated AI Analysis Card */}
          <section className="bg-white border border-line rounded-2xl shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-civic-purple" aria-hidden="true" />
                <span>AI triage summary</span>
              </h2>
              <DemoBadge />
            </div>

            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <dt className="text-ink-subtle">Suggested category</dt>
                <dd className={`font-semibold ${aiCat.textClass}`}>{aiCat.label}</dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <dt className="text-ink-subtle">Confidence score</dt>
                <dd className="font-mono font-bold text-civic-purple tabular-nums">
                  {Math.round(report.aiAnalysis.confidenceScore * 100)}%
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <dt className="text-ink-subtle">Suggested severity</dt>
                <dd>
                  <SeverityText severity={report.aiAnalysis.suggestedSeverity} />
                </dd>
              </div>
            </dl>

            <div className="bg-surface-muted rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-ink-subtle">Generated summary</p>
              <p className="text-sm text-ink leading-relaxed">
                {report.aiAnalysis.generatedSummary}
              </p>
              <p className="text-xs text-ink-muted">{report.aiAnalysis.severityRationale}</p>
            </div>

            <p className="text-[11px] text-ink-subtle leading-relaxed">
              {report.aiAnalysis.modelNote}
            </p>
          </section>

          {/* Duplicate Warnings */}
          <section className="bg-white border border-line rounded-2xl shadow-sm p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-ink inline-flex items-center gap-1.5">
                <Copy className="w-4 h-4 text-orange-600" aria-hidden="true" />
                <span>Duplicate warnings</span>
              </h2>
              <DemoBadge />
            </div>

            {duplicateReports.length === 0 ? (
              <p className="text-sm text-ink-muted">
                No similar existing reports were flagged for this record.
              </p>
            ) : (
              <ul className="space-y-3">
                {duplicateReports.map(({ match, target }) =>
                  target ? (
                    <li
                      key={match.reportId}
                      className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-orange-800">
                        <span className="font-mono">{match.reportId}</span>
                        <span className="tabular-nums">
                          {Math.round(match.similarityScore * 100)}% simulated match
                        </span>
                      </div>
                      <p className="text-xs text-orange-800">{match.reason}</p>
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'report-detail', reportId: target.id })}
                        className="text-xs font-semibold text-ink underline hover:text-civic-blue cursor-pointer pt-0.5"
                      >
                        Compare with {target.title}
                      </button>
                    </li>
                  ) : null
                )}
              </ul>
            )}
          </section>

          {/* Admin Review Controls */}
          <section className="bg-white border border-line rounded-2xl shadow-sm p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-ink">Admin review controls</h2>
              <p className="text-xs text-ink-muted">
                Changes save locally in this prototype to demonstrate triage workflows.
              </p>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="detail-status" className="block text-xs font-semibold text-ink">
                  Update status
                </label>
                <select
                  id="detail-status"
                  value={nextStatus}
                  onChange={(e) => {
                    setNextStatus(e.target.value as ReportStatus);
                    setFeedback(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-white text-ink"
                >
                  {Object.values(ReportStatus).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              {(nextStatus === ReportStatus.Assigned || nextStatus === ReportStatus.Resolved) && (
                <div className="space-y-1">
                  <label htmlFor="detail-team" className="block text-xs font-semibold text-ink">
                    Assigned team
                  </label>
                  <select
                    id="detail-team"
                    value={assignedTeam}
                    onChange={(e) => setAssignedTeam(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-white text-ink"
                  >
                    {DEPARTMENTS.map((team) => (
                      <option key={team} value={team}>
                        {team}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {nextStatus === ReportStatus.Resolved && (
                <div className="space-y-1">
                  <label htmlFor="detail-evidence" className="block text-xs font-semibold text-ink">
                    Resolution evidence summary (required)
                  </label>
                  <textarea
                    id="detail-evidence"
                    rows={3}
                    value={evidenceSummary}
                    onChange={(e) => setEvidenceSummary(e.target.value)}
                    placeholder="Describe completed work and how it was verified."
                    className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-canvas text-ink"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="detail-review-note" className="block text-xs font-semibold text-ink">
                  Public status update note <span className="font-normal text-ink-subtle">(optional)</span>
                </label>
                <input
                  id="detail-review-note"
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Short note added to the history timeline"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-line bg-canvas text-ink"
                />
              </div>

              {feedback && (
                <p
                  role={feedback.type === 'error' ? 'alert' : 'status'}
                  className={`text-xs font-medium rounded-xl p-3 ${
                    feedback.type === 'error'
                      ? 'text-red-700 bg-red-50 border border-red-200'
                      : 'text-green-800 bg-green-50 border border-green-200'
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <button
                type="button"
                onClick={handleSaveReview}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors cursor-pointer"
              >
                Save status update
              </button>
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <label htmlFor="internal-admin-note" className="block text-xs font-semibold text-ink">
                Internal staff notes
              </label>
              <div className="flex gap-2">
                <input
                  id="internal-admin-note"
                  type="text"
                  value={internalNote}
                  onChange={(e) => setInternalNote(e.target.value)}
                  placeholder="Add an internal note…"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl border border-line bg-canvas text-ink"
                />
                <button
                  type="button"
                  onClick={handleSaveInternalNote}
                  className="px-3.5 py-2 text-xs font-semibold text-ink bg-surface-muted hover:bg-slate-200 rounded-xl shrink-0 cursor-pointer"
                >
                  Add
                </button>
              </div>
              {report.adminNotes.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {report.adminNotes.map((note, idx) => (
                    <li
                      key={`${report.id}-note-${idx}`}
                      className="text-xs text-ink-muted bg-slate-50 rounded-lg px-3 py-2"
                    >
                      {note}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
