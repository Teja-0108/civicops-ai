import { ArrowRight, Camera, CheckCircle2, MapPin, Search } from 'lucide-react';
import { CATEGORY_LIST, CATEGORY_META, HERO_CITY_IMAGE } from '../../data/demoReports';
import { CivicReport, IssueCategory, RouteView } from '../../types/civic';
import { formatShortDate } from '../../utils/reportLogic';
import { CivicImage } from '../ui/CivicImage';
import { CategoryIcon } from '../ui/Icons';
import { StatusText } from '../ui/StatusText';

interface LandingPageProps {
  reports: CivicReport[];
  onNavigate: (route: RouteView) => void;
  onExploreCategory: (category: IssueCategory) => void;
}

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Snap and share a photo',
    description:
      'Upload a picture of a pothole, dark streetlight, overflowing bin, or blocked storm drain in seconds.',
    accent: 'text-civic-blue bg-civic-blue-soft',
    icon: Camera,
  },
  {
    number: '02',
    title: 'Review the category preview',
    description:
      'See a simulated AI suggestion with confidence and duplicate checks, then confirm or choose the right category.',
    accent: 'text-civic-purple bg-civic-purple-soft',
    icon: Search,
  },
  {
    number: '03',
    title: 'Add location and track progress',
    description:
      'Drop in the street or landmark, submit to receive a tracking ID, and follow status updates through resolution.',
    accent: 'text-civic-green bg-civic-green-soft',
    icon: CheckCircle2,
  },
];

export function LandingPage({ reports, onNavigate, onExploreCategory }: LandingPageProps) {
  const recentReports = [...reports]
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
    .slice(0, 3);

  const resolvedCount = reports.filter((r) => r.status === 'resolved').length;
  const activeCount = reports.length - resolvedCount;

  return (
    <div className="bg-canvas">
      {/* Hero Section */}
      <section className="bg-white border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-sm font-medium text-civic-blue">
                  Making cities better, one report at a time.
                </p>
                <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight leading-[1.08] text-ink text-balance">
                  Report problems. Improve your city.
                </h1>
                <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-xl">
                  CivicOps AI makes it easy for neighbors to flag everyday street issues with a
                  photo and helps local teams review, group duplicates, and prioritize repairs.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'report' })}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Report an issue</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'reports' })}
                  className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold text-ink bg-surface-muted hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore reports
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-sm text-ink-subtle">
                <span className="tabular-nums">
                  <strong className="font-semibold text-ink">{reports.length}</strong> sample reports
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  <strong className="font-semibold text-ink">{activeCount}</strong> open locally
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  <strong className="font-semibold text-ink">{resolvedCount}</strong> resolved with notes
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-64 sm:h-80 lg:h-full min-h-[340px] rounded-2xl overflow-hidden shadow-sm border border-line bg-slate-100">
                <CivicImage
                  src={HERO_CITY_IMAGE}
                  alt="Sunlit modern city street with crosswalks, green trees, cyclists, and pedestrians"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Four Issue Categories */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              What you can report
            </h2>
            <p className="text-ink-muted">
              Select a category to browse existing neighborhood reports or start a new one.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'reports' })}
            className="text-sm font-semibold text-civic-blue hover:text-blue-700 inline-flex items-center gap-1 self-start sm:self-auto whitespace-nowrap cursor-pointer"
          >
            <span>View all categories</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {CATEGORY_LIST.map((cat) => {
            const count = reports.filter((r) => r.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onExploreCategory(cat.id)}
                className="group text-left bg-white rounded-2xl overflow-hidden border border-line shadow-sm hover:shadow-md transition-shadow flex flex-col cursor-pointer"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                  <CivicImage
                    src={cat.defaultImage}
                    alt={cat.defaultImageAlt}
                    categoryFallback={cat.id}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg ${cat.bgSoftClass} ${cat.textClass}`}
                      >
                        <CategoryIcon category={cat.id} className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-medium text-ink-subtle tabular-nums">
                        {count} {count === 1 ? 'report' : 'reports'}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-ink">{cat.label}</h3>
                    <p className="text-sm text-ink-muted leading-relaxed">{cat.description}</p>
                  </div>
                  <span className={`text-xs font-semibold ${cat.textClass} inline-flex items-center gap-1`}>
                    <span>Browse {cat.shortLabel.toLowerCase()}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section className="bg-white border-y border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
          <div className="max-w-2xl mb-10 space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              How it works
            </h2>
            <p className="text-ink-muted">
              A guided flow designed so anyone can file a helpful report in under a minute.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {HOW_IT_WORKS_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.number} className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={`inline-flex items-center justify-center w-10 h-10 rounded-xl ${step.accent}`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-sm font-semibold text-ink-subtle">
                      Step {step.number}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-ink pt-1">{step.title}</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">{step.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Community Reports */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Recent community reports
            </h2>
            <p className="text-ink-muted">
              Demonstration neighborhood entries stored locally in your browser.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'track' })}
              className="text-sm font-medium text-ink-muted hover:text-ink whitespace-nowrap cursor-pointer"
            >
              Track by ID
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'reports' })}
              className="text-sm font-semibold text-civic-blue hover:text-blue-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Explore all reports</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {recentReports.map((report) => {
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
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-subtle">
                    <span className="font-mono">{report.id}</span>
                    <StatusText status={report.status} />
                  </div>
                  <h3 className="text-base font-bold text-ink leading-snug">{report.title}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-ink-muted mt-auto pt-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-ink-subtle" aria-hidden="true" />
                    <span className="truncate">{report.location}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-ink-subtle pt-1 border-t border-slate-100">
                    <span className={`font-medium ${cat.textClass}`}>{cat.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatShortDate(report.submittedAt)}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Prototype transparency strip */}
        <div className="mt-12 bg-white border border-line rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <h3 className="text-lg font-bold text-ink">Ready to try the full reporting flow?</h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              Submit a test report using your own photo or one of our built-in street examples,
              then watch it appear immediately in Community Reports and the Admin Dashboard.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'report' })}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              Report an issue
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'admin' })}
              className="px-5 py-2.5 text-sm font-semibold text-ink bg-surface-muted hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              Open admin view
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
