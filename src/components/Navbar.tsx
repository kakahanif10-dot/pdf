import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, X } from 'lucide-react';
import { PDF_TOOLS, TOOL_CATEGORIES } from '../data/tools';
import { BrandLogo } from './BrandLogo';
import { ToolIcon } from './ToolIcon';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const location = useLocation();

  const navLinks = [
    { label: 'Merge PDF', to: '/merge-pdf' },
    { label: 'Compress', to: '/compress-pdf' },
    { label: 'Convert', to: '/pdf-to-word' },
    { label: 'Pricing', to: '/pricing' },
    { label: 'Blog', to: '/blog' },
  ];

  // Close menus on route change
  useEffect(() => {
    setMegaMenuOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  // Close mega-menu on Escape or outside click
  useEffect(() => {
    if (!megaMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMegaMenuOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMegaMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [megaMenuOpen]);

  return (
    <header ref={headerRef} className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Iconic logo + GiantPDF wordmark */}
        <Link
          to="/"
          aria-label="GiantPDF Home"
          className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-2 rounded-lg"
        >
          <BrandLogo surface="light" />
        </Link>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary Navigation">
          {navLinks.map((link) => {
            const active = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ${
                  active
                    ? 'text-[#1E3A8A] underline decoration-2 underline-offset-8'
                    : 'text-slate-600 hover:text-[#0F172A] hover:underline hover:decoration-slate-300 underline-offset-8'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action toggling All PDF Tools Mega-Menu + mobile drawer trigger */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMegaMenuOpen((v) => !v)}
            aria-expanded={megaMenuOpen}
            aria-controls="giantpdf-mega-menu"
            className="hidden md:inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#EF4444] hover:bg-[#DC2626] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <span>All PDF Tools</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${megaMenuOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Desktop Mega-Menu Panel (All 28 Tools Across 5 Categories) */}
      {megaMenuOpen && (
        <div
          id="giantpdf-mega-menu"
          role="region"
          aria-label="All PDF Tools Mega Menu"
          className="hidden md:block absolute left-0 right-0 top-16 bg-white border-b border-slate-200 shadow-lg"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="grid grid-cols-5 gap-6">
              {TOOL_CATEGORIES.map((category) => {
                const categoryTools = PDF_TOOLS.filter((t) => t.category === category);
                return (
                  <div key={category} className="space-y-3">
                    <h2 className="text-xs font-bold tracking-wide text-[#1E3A8A] pb-2 border-b border-slate-200">
                      {category}
                    </h2>
                    <ul className="space-y-1">
                      {categoryTools.map((tool) => (
                        <li key={tool.slug}>
                          <Link
                            to={`/${tool.slug}`}
                            onClick={() => setMegaMenuOpen(false)}
                            className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-[#1E3A8A] transition-colors"
                          >
                            <span
                              className={
                                tool.accent === 'coral' ? 'text-[#EF4444]' : 'text-[#1E3A8A]'
                              }
                            >
                              <ToolIcon name={tool.iconName} className="w-3.5 h-3.5" />
                            </span>
                            <span className="truncate">{tool.name}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto"
          aria-label="Mobile Navigation"
        >
          {navLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-[#1E3A8A]"
            >
              {link.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-slate-200 space-y-3">
            {TOOL_CATEGORIES.map((category) => (
              <div key={category} className="space-y-1">
                <div className="px-3 text-xs font-bold text-[#1E3A8A]">{category}</div>
                <div className="grid grid-cols-2 gap-1">
                  {PDF_TOOLS.filter((t) => t.category === category).map((tool) => (
                    <Link
                      key={tool.slug}
                      to={`/${tool.slug}`}
                      onClick={() => setMobileOpen(false)}
                      className="px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {tool.name}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
