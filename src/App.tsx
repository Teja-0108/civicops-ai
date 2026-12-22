import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/layout/Footer';
import { Navbar } from './components/layout/Navbar';
import { AdminDashboardPage } from './components/pages/AdminDashboardPage';
import { CommunityReportsPage } from './components/pages/CommunityReportsPage';
import { LandingPage } from './components/pages/LandingPage';
import { ReportDetailsPage } from './components/pages/ReportDetailsPage';
import { ReportWizardPage } from './components/pages/ReportWizardPage';
import { TrackReportPage } from './components/pages/TrackReportPage';
import { useReportsStore } from './hooks/useReportsStore';
import { IssueCategory, RouteView } from './types/civic';

function parseHashRoute(): RouteView {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'landing' };

  const [segment, param] = raw.split('/');
  if (segment === 'report') return { page: 'report' };
  if (segment === 'reports' && param) {
    return { page: 'report-detail', reportId: decodeURIComponent(param) };
  }
  if (segment === 'reports') return { page: 'reports' };
  if (segment === 'track') {
    return { page: 'track', initialId: param ? decodeURIComponent(param) : undefined };
  }
  if (segment === 'admin') return { page: 'admin' };
  return { page: 'landing' };
}

function routeToHash(route: RouteView): string {
  switch (route.page) {
    case 'landing':
      return '#/';
    case 'report':
      return '#/report';
    case 'reports':
      return '#/reports';
    case 'report-detail':
      return `#/reports/${encodeURIComponent(route.reportId)}`;
    case 'track':
      return route.initialId ? `#/track/${encodeURIComponent(route.initialId)}` : '#/track';
    case 'admin':
      return '#/admin';
  }
}

export default function App() {
  const {
    reports,
    isLoading,
    storageWarning,
    storageWarnings,
    dismissStorageWarning,
    addReport,
    updateReportStatus,
    addAdminNote,
    resetDemoData,
  } = useReportsStore();

  const [route, setRoute] = useState<RouteView>(() => parseHashRoute());
  const [exploreInitialCategory, setExploreInitialCategory] = useState<IssueCategory | 'all'>('all');

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute: RouteView) => {
    if (nextRoute.page === 'reports') {
      setExploreInitialCategory('all');
    }
    const nextHash = routeToHash(nextRoute);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleExploreCategory = useCallback((category: IssueCategory) => {
    setExploreInitialCategory(category);
    const nextHash = routeToHash({ page: 'reports' });
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setRoute({ page: 'reports' });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const activeReport =
    route.page === 'report-detail'
      ? reports.find((r) => r.id.toUpperCase() === route.reportId.toUpperCase())
      : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      <Navbar currentRoute={route} onNavigate={navigate} />

      {storageWarning && (
        <div
          key={storageWarning}
          role="alert"
          className="sticky top-[65px] z-30 bg-orange-50 border-b border-orange-200 text-orange-800 text-xs px-4 py-2 flex flex-wrap items-center justify-center gap-3"
        >
          <div className="max-w-4xl text-center leading-relaxed space-y-1">
            {storageWarnings.map((msg, idx) => (
              <p key={`${idx}-${msg.slice(0, 24)}`}>{msg}</p>
            ))}
          </div>
          <button
            type="button"
            onClick={dismissStorageWarning}
            className="px-2.5 py-1 text-[11px] font-semibold text-orange-900 bg-orange-100 hover:bg-orange-200 rounded-md shrink-0 cursor-pointer"
          >
            Acknowledge
          </button>
        </div>
      )}

      <main className="flex-1">
        {route.page === 'landing' && (
          <LandingPage
            reports={reports}
            onNavigate={navigate}
            onExploreCategory={handleExploreCategory}
          />
        )}

        {route.page === 'report' && (
          <ReportWizardPage
            existingReports={reports}
            onSubmitReport={addReport}
            onNavigate={navigate}
          />
        )}

        {route.page === 'reports' && (
          <CommunityReportsPage
            key={exploreInitialCategory}
            reports={reports}
            isLoading={isLoading}
            initialCategory={exploreInitialCategory}
            onNavigate={navigate}
          />
        )}

        {route.page === 'report-detail' && (
          <ReportDetailsPage
            report={activeReport}
            allReports={reports}
            onUpdateStatus={updateReportStatus}
            onAddAdminNote={addAdminNote}
            onNavigate={navigate}
          />
        )}

        {route.page === 'track' && (
          <TrackReportPage
            reports={reports}
            initialId={route.initialId}
            onNavigate={navigate}
          />
        )}

        {route.page === 'admin' && (
          <AdminDashboardPage
            reports={reports}
            onUpdateStatus={updateReportStatus}
            onResetDemoData={resetDemoData}
            onNavigate={navigate}
          />
        )}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
