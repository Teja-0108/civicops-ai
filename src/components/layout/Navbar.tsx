import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { RouteView } from '../../types/civic';

interface NavbarProps {
  currentRoute: RouteView;
  onNavigate: (route: RouteView) => void;
}

const NAV_ITEMS: Array<{ label: string; route: RouteView; matchPages: RouteView['page'][] }> = [
  { label: 'Home', route: { page: 'landing' }, matchPages: ['landing'] },
  { label: 'Explore', route: { page: 'reports' }, matchPages: ['reports', 'report-detail'] },
  { label: 'Track', route: { page: 'track' }, matchPages: ['track'] },
  { label: 'Admin', route: { page: 'admin' }, matchPages: ['admin'] },
];

export function Navbar({ currentRoute, onNavigate }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (route: RouteView) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            handleNav({ page: 'landing' });
          }}
          className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
        >
          CivicOps AI
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const active = item.matchPages.includes(currentRoute.page);
            return (
              <a
                key={item.label}
                href={`#/${item.route.page === 'landing' ? '' : item.route.page}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.route);
                }}
                aria-current={active ? 'page' : undefined}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  active
                    ? 'text-civic-blue border-civic-blue'
                    : 'text-ink-muted border-transparent hover:text-ink hover:border-slate-300'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Primary action + mobile toggle */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleNav({ page: 'report' })}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Report an issue
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="md:hidden absolute left-0 right-0 top-full z-50 bg-white border-b border-line px-4 pt-2 pb-4 shadow-sm">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = item.matchPages.includes(currentRoute.page);
              return (
                <a
                  key={item.label}
                  href={`#/${item.route.page === 'landing' ? '' : item.route.page}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item.route);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active ? 'bg-civic-blue-soft text-civic-blue' : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <button
              type="button"
              onClick={() => handleNav({ page: 'report' })}
              className="mt-2 w-full py-2.5 px-4 text-sm font-semibold text-white bg-civic-blue hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              Report an issue
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
