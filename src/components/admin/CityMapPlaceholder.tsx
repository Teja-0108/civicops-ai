import { useState } from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { CATEGORY_META } from '../../data/demoReports';
import { CivicReport, RouteView } from '../../types/civic';
import { StatusText } from '../ui/StatusText';

interface CityMapPlaceholderProps {
  reports: CivicReport[];
  onNavigate: (route: RouteView) => void;
}

const DISTRICT_LABELS = [
  { name: 'Northside', x: 20, y: 12 },
  { name: 'Riverside', x: 79, y: 14 },
  { name: 'Civic Center', x: 48, y: 31 },
  { name: 'Elm Park', x: 76, y: 51 },
  { name: 'Westgate', x: 18, y: 78 },
  { name: 'Market Square', x: 52, y: 88 },
];

export function CityMapPlaceholder({ reports, onNavigate }: CityMapPlaceholderProps) {
  const [selectedId, setSelectedId] = useState<string>(reports[0]?.id ?? '');
  const selectedReport = reports.find((r) => r.id === selectedId) ?? reports[0];

  return (
    <div className="flex flex-col gap-3 flex-1">
      <div className="relative rounded-xl overflow-hidden border border-line bg-[#edf3f8] h-[300px] lg:flex-1 lg:min-h-[380px]">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full"
        >
          {/* Park & river zones */}
          <path
            d="M 60 5 C 72 12, 82 22, 98 30 L 98 16 C 85 10, 77 4, 72 0 L 60 0 Z"
            fill="#cfe4f7"
          />
          <rect x="61" y="48" width="24" height="22" rx="4" fill="#d9f0dc" />
          <rect x="10" y="14" width="16" height="12" rx="3" fill="#e2efe5" />

          {/* Road grid */}
          <g stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round">
            <line x1="0" y1="28" x2="100" y2="28" />
            <line x1="0" y1="48" x2="100" y2="48" />
            <line x1="0" y1="68" x2="100" y2="68" />
            <line x1="25" y1="0" x2="25" y2="100" />
            <line x1="48" y1="0" x2="48" y2="100" />
            <line x1="72" y1="0" x2="72" y2="100" />
          </g>
          {/* Secondary streets */}
          <g stroke="#f6f9fc" strokeWidth="0.7">
            <line x1="0" y1="16" x2="100" y2="16" />
            <line x1="0" y1="38" x2="100" y2="38" />
            <line x1="0" y1="58" x2="100" y2="58" />
            <line x1="0" y1="80" x2="100" y2="80" />
            <line x1="14" y1="0" x2="14" y2="100" />
            <line x1="36" y1="0" x2="36" y2="100" />
            <line x1="60" y1="0" x2="60" y2="100" />
            <line x1="86" y1="0" x2="86" y2="100" />
          </g>
          {/* Diagonal avenue */}
          <line x1="8" y1="90" x2="90" y2="18" stroke="#ffffff" strokeWidth="1.8" />
        </svg>

        {/* District Labels */}
        {DISTRICT_LABELS.map((d) => (
          <span
            key={d.name}
            style={{
              left: `${d.x}%`,
              top: `${d.y}%`,
              textShadow: '0 1px 3px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.9)',
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 text-[10px] sm:text-[11px] font-semibold text-slate-600 pointer-events-none select-none whitespace-nowrap"
          >
            {d.name}
          </span>
        ))}

        {/* Interactive Report Pins */}
        {reports.map((report) => {
          const cat = CATEGORY_META[report.category];
          const isSelected = selectedReport?.id === report.id;
          return (
            <button
              key={report.id}
              type="button"
              onClick={() => setSelectedId(report.id)}
              aria-label={`Inspect ${report.id}: ${report.title}`}
              aria-pressed={isSelected}
              style={{
                left: `${report.coordinates.x}%`,
                top: `${report.coordinates.y}%`,
                backgroundColor: cat.accentHex,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md transition-transform cursor-pointer flex items-center justify-center ${
                isSelected ? 'w-7 h-7 scale-110 z-20 ring-4 ring-slate-900/15' : 'w-5 h-5 hover:scale-110 z-10'
              }`}
            >
              <span className="sr-only">{cat.label}</span>
            </button>
          );
        })}

        {/* Legend label */}
        <div className="absolute bottom-2.5 left-2.5 bg-white/95 backdrop-blur border border-line rounded-lg px-2.5 py-1 text-[11px] text-ink-muted">
          Interactive map placeholder (demo grid)
        </div>
      </div>

      {/* Selected Pin Preview */}
      {selectedReport && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-muted rounded-xl p-3.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-semibold text-ink">{selectedReport.id}</span>
              <span aria-hidden="true">·</span>
              <StatusText status={selectedReport.status} />
            </div>
            <p className="text-sm font-semibold text-ink truncate">{selectedReport.title}</p>
            <p className="text-xs text-ink-muted inline-flex items-center gap-1 truncate">
              <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{selectedReport.location}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'report-detail', reportId: selectedReport.id })}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
          >
            <span>Open report</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Color Key */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
        {Object.values(CATEGORY_META).map((cat) => (
          <span key={cat.id} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: cat.accentHex }}
            />
            <span>{cat.shortLabel}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
