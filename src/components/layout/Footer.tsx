import { RouteView } from '../../types/civic';

interface FooterProps {
  onNavigate: (route: RouteView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const linkClass =
    'text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer whitespace-nowrap';

  return (
    <footer className="bg-white border-t border-line mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
          <div className="max-w-md space-y-2">
            <p className="font-display text-base font-bold text-ink">CivicOps AI</p>
            <p className="text-sm text-ink-muted">Making cities better, one report at a time.</p>
            <p className="text-xs text-ink-subtle leading-relaxed pt-1">
              Interactive prototype only. Reports are stored locally in your browser and are not
              sent to any real municipal authority. All AI suggestions, confidence scores, and
              duplicate checks are simulated demo data.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-8 gap-y-3 items-center">
            <button type="button" onClick={() => onNavigate({ page: 'landing' })} className={linkClass}>
              Home
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'report' })} className={linkClass}>
              Report an issue
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'reports' })} className={linkClass}>
              Community reports
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'track' })} className={linkClass}>
              Track a report
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'admin' })} className={linkClass}>
              Admin dashboard
            </button>
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-ink-subtle">
          <span>CivicOps AI Prototype · 2026</span>
          <span>Sample neighborhood records and simulated triage workflows</span>
        </div>
      </div>
    </footer>
  );
}
