import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  RotateCcw,
  Search,
} from 'lucide-react';
import { CATEGORY_META, STATUS_META } from '../../data/demoReports';
import {
  CivicReport,
  IssueCategory,
  ReportStatus,
  RouteView,
} from '../../types/civic';
import {
  computeDashboardMetrics,
  defaultTeamForCategory,
  formatShortDate,
  getDuplicatePairs,
} from '../../utils/reportLogic';
import { CityMapPlaceholder } from '../admin/CityMapPlaceholder';
import { DemoBadge } from '../ui/DemoBadge';
import { SeverityText, StatusText } from '../ui/StatusText';

interface AdminDashboardPageProps {
  reports: CivicReport[];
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
  onResetDemoData: () => Promise<{ ok: boolean; error?: string }>;
  onNavigate: (route: RouteView) => void;
}

export function AdminDashboardPage({
  reports,
  onUpdateStatus,
  onResetDemoData,
  onNavigate,
}: AdminDashboardPageProps) {
  const [tableQuery, setTableQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | 'all'>('all');
  const [pendingResolve, setPendingResolve] = useState<{
    reportId: string;
    reportTitle: string;
  } | null>(null);
  const [evidenceInput, setEvidenceInput] = useState<string>('');
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const metrics = useMemo(() => computeDashboardMetrics(reports), [reports]);
  const duplicatePairs = useMemo(() => getDuplicatePairs(reports), [reports]);

  const recentSubmissions = useMemo(
    () =>
      [...reports]
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
        .slice(0, 4),
    [reports]
  );

  const filteredTableReports = useMemo(() => {
    const q = tableQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q)
      );
    });
  }, [reports, tableQuery, categoryFilter]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ type, message });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, type === 'error' ? 5000 : 3200);
  };

  const handleInlineStatusChange = async (report: CivicReport, nextStatus: ReportStatus) => {
    if (nextStatus === ReportStatus.Resolved) {
      setPendingResolve({ reportId: report.id, reportTitle: report.title });
      setEvidenceInput(report.resolutionEvidence ?? '');
      setResolveError(null);
      return;
    }

    const res = await onUpdateStatus(report.id, nextStatus, {
      actor: 'Demo Admin Reviewer',
      assignedTeam:
        nextStatus === ReportStatus.Assigned
          ? report.assignedTeam ?? defaultTeamForCategory(report.category)
          : report.assignedTeam,
    });
    if (res.ok) {
      showToast(`${report.id} updated to ${STATUS_META[nextStatus].label}.`);
    } else {
      showToast(res.error ?? 'Could not save status update to browser storage.', 'error');
    }
  };

  const confirmResolve = async () => {
    if (!pendingResolve) return;
    const res = await onUpdateStatus(pendingResolve.reportId, ReportStatus.Resolved, {
      actor: 'Demo Admin Reviewer',
      note: 'Marked resolved with documented evidence summary.',
      evidenceSummary: evidenceInput,
    });
    if (!res.ok) {
      setResolveError(res.error ?? 'Please enter a valid resolution evidence summary.');
      return;
    }
    showToast(`${pendingResolve.reportId} marked Resolved.`);
    setPendingResolve(null);
    setEvidenceInput('');
    setResolveError(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Administration dashboard
            </h1>
            <DemoBadge label="DEMO DATA" />
          </div>
          <p className="text-ink-muted">
            Triage neighborhood reports, review duplicate warnings, and record verified updates.
          </p>
        </div>

        <button
          type="button"
          onClick={async () => {
            const res = await onResetDemoData();
            if (!res.ok) {
              showToast(res.error ?? 'Could not reset demo data in browser storage.', 'error');
              return;
            }
            setCategoryFilter('all');
            setTableQuery('');
            showToast('Demonstration dataset restored.');
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-ink-muted hover:text-ink bg-white border border-line hover:bg-surface-muted rounded-xl transition-colors self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Reset demo data</span>
        </button>
      </div>

      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-center gap-2 text-sm font-medium rounded-xl px-4 py-3 border ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-green-50 border-green-200 text-green-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-line rounded-2xl p-5 shadow-sm space-y-1">
          <p className="text-xs font-medium text-ink-subtle">Total reports</p>
          <p
            className="font-display text-3xl font-bold text-ink tabular-nums"
            data-testid="kpi-total"
          >
            {metrics.total}
          </p>
          <p className="text-xs text-ink-muted">{metrics.assigned} currently assigned</p>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 shadow-sm space-y-1">
          <p className="text-xs font-medium text-orange-700">Pending reports</p>
          <p
            className="font-display text-3xl font-bold text-ink tabular-nums"
            data-testid="kpi-submitted"
          >
            {metrics.submitted}
          </p>
          <p className="text-xs text-ink-muted">Awaiting initial review</p>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 shadow-sm space-y-1">
          <p className="text-xs font-medium text-blue-700">Reports under review</p>
          <p
            className="font-display text-3xl font-bold text-ink tabular-nums"
            data-testid="kpi-under-review"
          >
            {metrics.underReview}
          </p>
          <p className="text-xs text-ink-muted">Screening & duplicate checks</p>
        </div>

        <div className="bg-white border border-line rounded-2xl p-5 shadow-sm space-y-1">
          <p className="text-xs font-medium text-green-700">Resolved reports</p>
          <p
            className="font-display text-3xl font-bold text-ink tabular-nums"
            data-testid="kpi-resolved"
          >
            {metrics.resolved}
          </p>
          <p className="text-xs text-ink-muted">Closed with evidence notes</p>
        </div>
      </div>

      {/* Main Analytics + Map Row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Map Placeholder */}
        <section className="lg:col-span-7 bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">Neighborhood report map</h2>
              <p className="text-xs text-ink-muted">
                Click any marker to preview the report and jump to full review details.
              </p>
            </div>
            <span className="text-xs font-mono text-ink-subtle tabular-nums">
              {reports.length} pins
            </span>
          </div>
          <CityMapPlaceholder reports={reports} onNavigate={onNavigate} />
        </section>

        {/* Category Breakdown & Recent Submissions */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <section className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">Category breakdown</h2>
              {categoryFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className="text-xs font-semibold text-civic-blue hover:text-blue-700 cursor-pointer"
                >
                  Show all
                </button>
              )}
            </div>
            <div className="space-y-3.5">
              {metrics.categoryCounts.map((item) => {
                const meta = CATEGORY_META[item.category];
                const isSelected = categoryFilter === item.category;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() =>
                      setCategoryFilter((prev) => (prev === item.category ? 'all' : item.category))
                    }
                    className={`w-full text-left space-y-1.5 rounded-lg p-1.5 -mx-1.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-surface-muted' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-ink">{item.label}</span>
                      <span className="font-mono text-ink-muted tabular-nums">
                        {item.count} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${meta.barClass} rounded-full transition-all duration-300`}
                        style={{ width: `${Math.max(item.percentage, item.count > 0 ? 6 : 0)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 space-y-3 flex-1">
            <h2 className="text-lg font-bold text-ink">Recent submissions</h2>
            <ul className="divide-y divide-slate-100">
              {recentSubmissions.map((report) => (
                <li key={report.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'report-detail', reportId: report.id })}
                    className="w-full py-2.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink truncate">{report.title}</p>
                      <p className="text-xs text-ink-subtle font-mono">
                        {report.id} · {formatShortDate(report.submittedAt)}
                      </p>
                    </div>
                    <StatusText status={report.status} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Severity Recommendations & Duplicate Warnings */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink inline-flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-orange-600" aria-hidden="true" />
              <span>Severity recommendations</span>
            </h2>
            <DemoBadge />
          </div>
          {metrics.highPriorityReports.length === 0 ? (
            <p className="text-sm text-ink-muted py-4">
              No open high-severity reports right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {metrics.highPriorityReports.slice(0, 4).map((report) => (
                <li key={report.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityText severity={report.aiAnalysis.suggestedSeverity} />
                      <span className="font-mono text-xs text-ink-subtle">{report.id}</span>
                    </div>
                    <p className="text-sm font-semibold text-ink">{report.title}</p>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {report.aiAnalysis.severityRationale}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'report-detail', reportId: report.id })}
                    className="text-xs font-semibold text-civic-blue hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer pt-1"
                  >
                    Review
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-ink inline-flex items-center gap-2">
              <Copy className="w-5 h-5 text-civic-purple" aria-hidden="true" />
              <span>Duplicate report warnings</span>
            </h2>
            <DemoBadge />
          </div>
          {duplicatePairs.length === 0 ? (
            <p className="text-sm text-ink-muted py-4">
              No potential duplicate pairs detected in the current demo dataset.
            </p>
          ) : (
            <ul className="space-y-3">
              {duplicatePairs.map((pair) => (
                <li
                  key={`${pair.primary.id}-${pair.candidate.id}`}
                  className="bg-orange-50/70 border border-orange-200 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-orange-800">Potential overlap</span>
                    <span className="font-mono font-semibold text-orange-800 tabular-nums">
                      {Math.round(pair.similarityScore * 100)}% simulated match
                    </span>
                  </div>
                  <p className="text-xs text-orange-800 leading-relaxed">{pair.reason}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'report-detail', reportId: pair.primary.id })}
                      className="text-xs font-mono font-semibold text-ink underline hover:text-civic-blue cursor-pointer"
                    >
                      {pair.primary.id}
                    </button>
                    <span className="text-xs text-ink-subtle">and</span>
                    <button
                      type="button"
                      onClick={() => onNavigate({ page: 'report-detail', reportId: pair.candidate.id })}
                      className="text-xs font-mono font-semibold text-ink underline hover:text-civic-blue cursor-pointer"
                    >
                      {pair.candidate.id}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Inline Resolution Evidence Confirmation Dialog */}
      {pendingResolve && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="resolve-dialog-title"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border border-line rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="space-y-1">
              <h2 id="resolve-dialog-title" className="text-lg font-bold text-ink">
                Record resolution evidence
              </h2>
              <p className="text-sm text-ink-muted">
                Before marking <span className="font-mono font-semibold">{pendingResolve.reportId}</span>{' '}
                as Resolved, enter what work was completed and verified.
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="resolve-evidence-input" className="block text-sm font-semibold text-ink">
                Evidence summary
              </label>
              <textarea
                id="resolve-evidence-input"
                rows={3}
                value={evidenceInput}
                onChange={(e) => {
                  setEvidenceInput(e.target.value);
                  if (resolveError) setResolveError(null);
                }}
                placeholder="e.g., Crew patched pothole, cleared loose gravel, and verified on-site."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-line bg-canvas text-ink"
              />
              {resolveError && (
                <p role="alert" className="text-xs text-red-600 font-medium">
                  {resolveError}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingResolve(null);
                  setResolveError(null);
                }}
                className="px-4 py-2 text-sm font-semibold text-ink-muted hover:text-ink bg-surface-muted rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResolve}
                className="px-4 py-2 text-sm font-semibold text-white bg-civic-green hover:bg-green-700 rounded-xl cursor-pointer"
              >
                Confirm resolved
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Management Table */}
      <section className="bg-white border border-line rounded-2xl shadow-sm overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-ink">Report management</h2>
            <p className="text-xs text-ink-muted">
              Update statuses inline or open any record for full evidence and review controls.
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="admin-table-search" className="sr-only">
              Filter management table
            </label>
            <input
              id="admin-table-search"
              type="search"
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              placeholder="Search ID, title, or street…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-line bg-canvas text-ink"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-slate-50 text-xs font-semibold text-ink-subtle">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Issue</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Severity (demo)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredTableReports.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-ink-muted text-sm">
                    No reports match your current filter.
                  </td>
                </tr>
              ) : (
                filteredTableReports.map((report) => {
                  const cat = CATEGORY_META[report.category];
                  return (
                    <tr key={report.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-ink whitespace-nowrap">
                        {report.id}
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        <p className="font-semibold text-ink leading-snug">{report.title}</p>
                        <p className="text-xs text-ink-subtle truncate max-w-xs">
                          {report.location} · {formatShortDate(report.submittedAt)}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`text-xs font-semibold ${cat.textClass}`}>
                          {cat.shortLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SeverityText severity={report.aiAnalysis.suggestedSeverity} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <label htmlFor={`status-select-${report.id}`} className="sr-only">
                          Status for {report.id}
                        </label>
                        <select
                          id={`status-select-${report.id}`}
                          value={report.status}
                          onChange={(e) =>
                            handleInlineStatusChange(report, e.target.value as ReportStatus)
                          }
                          className="text-xs font-medium rounded-lg border border-line bg-white px-2.5 py-1.5 text-ink"
                        >
                          {Object.values(ReportStatus).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate({ page: 'report-detail', reportId: report.id })}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-civic-blue hover:text-blue-700 cursor-pointer"
                        >
                          <span>View</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
