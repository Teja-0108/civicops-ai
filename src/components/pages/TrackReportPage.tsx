import { FormEvent, useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, MapPin, Search } from 'lucide-react';
import { CATEGORY_META, STATUS_META } from '../../data/demoReports';
import { CivicReport, ReportStatus, RouteView } from '../../types/civic';
import { formatDateTime, formatShortDate } from '../../utils/reportLogic';
import { CivicImage } from '../ui/CivicImage';
import { StatusText } from '../ui/StatusText';

interface TrackReportPageProps {
  reports: CivicReport[];
  initialId?: string;
  onNavigate: (route: RouteView) => void;
}

const TIMELINE_STEPS: ReportStatus[] = [
  ReportStatus.Submitted,
  ReportStatus.UnderReview,
  ReportStatus.Assigned,
  ReportStatus.Resolved,
];

export function TrackReportPage({ reports, initialId, onNavigate }: TrackReportPageProps) {
  const [inputId, setInputId] = useState<string>(initialId ?? 'CIV-2026-1001');
  const [searchedId, setSearchedId] = useState<string>(initialId ?? 'CIV-2026-1001');
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    if (initialId) {
      setInputId(initialId);
      setSearchedId(initialId);
      setInputError(null);
    }
  }, [initialId]);

  const foundReport = reports.find(
    (r) => r.id.toUpperCase() === searchedId.trim().toUpperCase()
  );

  const quickDemoIds = reports.slice(0, 4).map((r) => r.id);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = inputId.trim().toUpperCase();
    if (!cleaned) {
      setInputError('Please enter a tracking ID such as CIV-2026-1001.');
      return;
    }
    setInputError(null);
    setSearchedId(cleaned);
  };

  const currentStageIndex = foundReport ? STATUS_META[foundReport.status].order : -1;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">Track a report</h1>
        <p className="text-ink-muted">
          Enter a demonstration tracking ID to inspect its current status, timeline, and recorded
          updates.
        </p>
      </div>

      {/* Lookup Form */}
      <div className="bg-white border border-line rounded-2xl shadow-sm p-5 sm:p-6 space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="tracking-id-input" className="sr-only">
              Tracking ID
            </label>
            <input
              id="tracking-id-input"
              type="text"
              value={inputId}
              onChange={(e) => {
                setInputId(e.target.value);
                if (inputError) setInputError(null);
              }}
              placeholder="e.g., CIV-2026-1001"
              className="w-full pl-10 pr-4 py-2.5 text-sm font-mono rounded-xl border border-line bg-canvas text-ink placeholder:text-slate-400"
            />
          </div>
          <button
            type="submit"
            className="px-6 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            Look up report
          </button>
        </form>

        {inputError && (
          <p role="alert" className="text-xs text-red-600 font-medium">
            {inputError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
          <span>Try a demo ID:</span>
          {quickDemoIds.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setInputId(id);
                setSearchedId(id);
                setInputError(null);
              }}
              className={`font-mono px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                searchedId.toUpperCase() === id.toUpperCase()
                  ? 'bg-civic-blue-soft text-civic-blue font-semibold'
                  : 'bg-surface-muted text-ink-muted hover:text-ink'
              }`}
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {/* Not Found State */}
      {!foundReport && searchedId && (
        <div
          role="status"
          className="bg-white border border-line rounded-2xl p-10 text-center space-y-3"
        >
          <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-bold text-ink">
            No report found for <span className="font-mono">{searchedId}</span>
          </h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto">
            Check the spelling of your tracking ID or pick one of the demonstration IDs listed
            above.
          </p>
        </div>
      )}

      {/* Found Report Result */}
      {foundReport && (
        <div className="bg-white border border-line rounded-2xl shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-line space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="font-mono text-xs font-semibold text-ink-subtle">
                  {foundReport.id} · Submitted {formatShortDate(foundReport.submittedAt)}
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-ink">{foundReport.title}</h2>
                <p className="text-sm text-ink-muted inline-flex items-center gap-1.5 pt-0.5">
                  <MapPin className="w-4 h-4 shrink-0 text-ink-subtle" aria-hidden="true" />
                  <span>
                    {foundReport.location} ({foundReport.district})
                  </span>
                </p>
              </div>
              <div className="flex flex-col sm:items-end gap-2 shrink-0">
                <StatusText status={foundReport.status} />
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'report-detail', reportId: foundReport.id })}
                  className="text-xs font-semibold text-civic-blue hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Open full details</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 4-Stage Visual Progression */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {TIMELINE_STEPS.map((st, idx) => {
                const isDone = idx <= currentStageIndex;
                const isCurrent = idx === currentStageIndex;
                return (
                  <div key={st} className="space-y-2">
                    <div
                      className={`h-2 rounded-full ${
                        isDone ? 'bg-civic-blue' : 'bg-slate-200'
                      } ${st === ReportStatus.Resolved && isDone ? '!bg-civic-green' : ''}`}
                    />
                    <div className="space-y-0.5">
                      <p
                        className={`text-xs font-bold ${
                          isCurrent
                            ? 'text-ink'
                            : isDone
                              ? 'text-ink-muted'
                              : 'text-slate-400'
                        }`}
                      >
                        {STATUS_META[st].label}
                      </p>
                      <p className="text-[11px] text-ink-subtle leading-snug">
                        {STATUS_META[st].description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid md:grid-cols-12 gap-6 p-6 sm:p-8">
            <div className="md:col-span-5 space-y-3">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-line bg-slate-100">
                <CivicImage
                  src={foundReport.imageUrl}
                  alt={foundReport.imageAlt}
                  categoryFallback={foundReport.category}
                />
              </div>
              <div className="text-xs text-ink-subtle flex items-center gap-2">
                <span className={`font-semibold ${CATEGORY_META[foundReport.category].textClass}`}>
                  {CATEGORY_META[foundReport.category].label}
                </span>
                <span aria-hidden="true">·</span>
                <span>Reported by {foundReport.reporterName}</span>
              </div>
              {foundReport.resolutionEvidence && (
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 space-y-1">
                  <p className="text-xs font-bold text-green-800 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Recorded resolution evidence (demo)</span>
                  </p>
                  <p className="text-xs text-green-800 leading-relaxed">
                    {foundReport.resolutionEvidence}
                  </p>
                </div>
              )}
            </div>

            <div className="md:col-span-7 space-y-4">
              <h3 className="text-base font-bold text-ink">Status history</h3>
              <ol className="space-y-4 border-l border-slate-200 pl-5 ml-1.5">
                {foundReport.statusHistory.map((entry) => (
                  <li key={entry.id} className="relative space-y-1">
                    <span
                      aria-hidden="true"
                      className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full bg-white border-2 border-civic-blue"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <StatusText status={entry.status} />
                      <span className="font-mono text-[11px] text-ink-subtle">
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
