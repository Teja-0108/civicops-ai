import { useMemo, useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { CATEGORY_LIST, CATEGORY_META, STATUS_META } from '../../data/demoReports';
import {
  CivicReport,
  IssueCategory,
  ReportFilterState,
  ReportStatus,
  RouteView,
} from '../../types/civic';
import { filterAndSortReports, formatShortDate } from '../../utils/reportLogic';
import { CivicImage } from '../ui/CivicImage';
import { StatusText } from '../ui/StatusText';

interface CommunityReportsPageProps {
  reports: CivicReport[];
  isLoading: boolean;
  initialCategory?: IssueCategory | 'all';
  onNavigate: (route: RouteView) => void;
}

export function CommunityReportsPage({
  reports,
  isLoading,
  initialCategory = 'all',
  onNavigate,
}: CommunityReportsPageProps) {
  const [filters, setFilters] = useState<ReportFilterState>({
    query: '',
    category: initialCategory,
    status: 'all',
    sortBy: 'newest',
  });

  const filteredReports = useMemo(
    () => filterAndSortReports(reports, filters),
    [reports, filters]
  );

  const hasActiveFilters =
    filters.query.trim().length > 0 || filters.category !== 'all' || filters.status !== 'all';

  const resetFilters = () => {
    setFilters({ query: '', category: 'all', status: 'all', sortBy: 'newest' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Community reports
          </h1>
          <p className="text-ink-muted">
            Browse demonstration reports by neighborhood, category, or status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ page: 'report' })}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors self-start sm:self-auto whitespace-nowrap cursor-pointer"
        >
          Report an issue
        </button>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-line rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="community-search" className="sr-only">
              Search community reports
            </label>
            <input
              id="community-search"
              type="search"
              value={filters.query}
              onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
              placeholder="Search street, ID, or phrase (e.g., pothole cedar)"
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-line bg-canvas text-ink placeholder:text-slate-400"
            />
          </div>

          <div className="flex gap-3">
            <label htmlFor="status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="status-filter"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  status: e.target.value as ReportStatus | 'all',
                }))
              }
              className="px-3.5 py-2.5 text-sm rounded-xl border border-line bg-white text-ink"
            >
              <option value="all">All statuses</option>
              {Object.values(ReportStatus).map((st) => (
                <option key={st} value={st}>
                  {STATUS_META[st].label}
                </option>
              ))}
            </select>

            <label htmlFor="sort-reports" className="sr-only">
              Sort reports
            </label>
            <select
              id="sort-reports"
              value={filters.sortBy}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  sortBy: e.target.value as ReportFilterState['sortBy'],
                }))
              }
              className="px-3.5 py-2.5 text-sm rounded-xl border border-line bg-white text-ink"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="severity">Highest priority</option>
            </select>
          </div>
        </div>

        {/* Category segmented buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div
            role="group"
            aria-label="Filter by issue category"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => setFilters((prev) => ({ ...prev, category: 'all' }))}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filters.category === 'all'
                  ? 'bg-ink text-white'
                  : 'bg-surface-muted text-ink-muted hover:text-ink'
              }`}
            >
              All categories
            </button>
            {CATEGORY_LIST.map((cat) => {
              const active = filters.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, category: cat.id }))}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? `${cat.bgSoftClass} ${cat.textClass} ring-1 ring-current`
                      : 'bg-surface-muted text-ink-muted hover:text-ink'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs text-ink-subtle tabular-nums">
            <span>
              Showing <strong className="text-ink">{filteredReports.length}</strong> of{' '}
              {reports.length}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-civic-blue hover:text-blue-700 font-semibold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Loading skeleton */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="bg-white border border-line rounded-2xl overflow-hidden animate-pulse">
              <div className="aspect-[4/3] bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-3 bg-slate-200 rounded w-1/3" />
                <div className="h-5 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-200 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && filteredReports.length === 0 && (
        <div className="bg-white border border-line rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-surface-muted text-ink-subtle mx-auto flex items-center justify-center">
            <Search className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink">No matching reports found</h2>
            <p className="text-sm text-ink-muted max-w-md mx-auto">
              Try a broader search term or reset your active filters to see all community reports.
            </p>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="px-4 py-2 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      )}

      {/* Report Grid */}
      {!isLoading && filteredReports.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredReports.map((report) => {
            const cat = CATEGORY_META[report.category];
            return (
              <button
                key={report.id}
                type="button"
                onClick={() => onNavigate({ page: 'report-detail', reportId: report.id })}
                className="group text-left bg-white rounded-2xl overflow-hidden border border-line shadow-sm hover:shadow-md transition-shadow flex flex-col cursor-pointer"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  <CivicImage
                    src={report.imageUrl}
                    alt={report.imageAlt}
                    categoryFallback={report.category}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-ink-subtle">{report.id}</span>
                    <StatusText status={report.status} />
                  </div>
                  <h2 className="text-base font-bold text-ink leading-snug">{report.title}</h2>
                  <p className="text-sm text-ink-muted line-clamp-2 leading-relaxed">
                    {report.description}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-ink-muted mt-auto pt-2">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <span className="truncate">{report.location}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-subtle pt-2 border-t border-slate-100">
                    <span className={`font-semibold ${cat.textClass}`}>{cat.label}</span>
                    <span className="tabular-nums">{formatShortDate(report.submittedAt)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
