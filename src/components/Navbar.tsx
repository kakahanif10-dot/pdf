import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, X } from 'lucide-react';
import { TOOL_BY_SLUG } from '../data/tools';
import { BrandLogo } from './BrandLogo';
import { ToolBadge } from './ToolIcon';

const CONVERT_TO_SLUGS = [
  { slug: 'jpg-to-pdf', label: 'JPG to PDF' },
  { slug: 'word-to-pdf', label: 'WORD to PDF' },
  { slug: 'powerpoint-to-pdf', label: 'POWERPOINT to PDF' },
  { slug: 'excel-to-pdf', label: 'EXCEL to PDF' },
  { slug: 'html-to-pdf', label: 'HTML to PDF' },
];

const CONVERT_FROM_SLUGS = [
  { slug: 'pdf-to-jpg', label: 'PDF to JPG' },
  { slug: 'pdf-to-word', label: 'PDF to WORD' },
  { slug: 'pdf-to-powerpoint', label: 'PDF to POWERPOINT' },
  { slug: 'pdf-to-excel', label: 'PDF to EXCEL' },
  { slug: 'pdf-to-pdfa', label: 'PDF to PDF/A' },
];

const MEGA_MENU_COLUMNS = [
  {
    title: 'ORGANIZE PDF',
    items: [
      { slug: 'merge-pdf', label: 'Merge PDF' },
      { slug: 'split-pdf', label: 'Split PDF' },
      { slug: 'remove-pages', label: 'Remove pages' },
      { slug: 'extract-pages', label: 'Extract pages' },
      { slug: 'organize-pdf', label: 'Organize PDF' },
    ],
  },
  {
    title: 'OPTIMIZE PDF',
    items: [
      { slug: 'compress-pdf', label: 'Compress PDF' },
      { slug: 'repair-pdf', label: 'Repair PDF' },
      { slug: 'ocr-pdf', label: 'OCR PDF' },
    ],
  },
  {
    title: 'CONVERT TO PDF',
    items: CONVERT_TO_SLUGS,
  },
  {
    title: 'CONVERT FROM PDF',
    items: CONVERT_FROM_SLUGS,
  },
  {
    title: 'EDIT PDF',
    items: [
      { slug: 'rotate-pdf', label: 'Rotate PDF' },
      { slug: 'add-page-numbers', label: 'Add page numbers' },
      { slug: 'watermark-pdf', label: 'Add watermark' },
      { slug: 'crop-pdf', label: 'Crop PDF' },
      { slug: 'edit-pdf', label: 'Edit PDF' },
    ],
  },
  {
    title: 'PDF SECURITY',
    items: [
      { slug: 'unlock-pdf', label: 'Unlock PDF' },
      { slug: 'protect-pdf', label: 'Protect PDF' },
      { slug: 'sign-pdf', label: 'Sign PDF' },
      { slug: 'redact-pdf', label: 'Redact PDF' },
      { slug: 'compare-pdf', label: 'Compare PDF' },
    ],
  },
];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'convert' | 'all' | 'apps' | null>(null);
  const [authModal, setAuthModal] = useState<'login' | 'signup' | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const location = useLocation();

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setOpenDropdown(null), 150);
  };

  const openMenu = (menu: 'convert' | 'all' | 'apps') => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setOpenDropdown(menu);
  };

  useEffect(() => {
    setOpenDropdown(null);
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!openDropdown && !authModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenDropdown(null);
        setAuthModal(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [openDropdown, authModal]);

  const directLinks = [
    { label: 'MERGE PDF', to: '/merge-pdf' },
    { label: 'SPLIT PDF', to: '/split-pdf' },
    { label: 'COMPRESS PDF', to: '/compress-pdf' },
  ];

  const isConvertActive = [...CONVERT_TO_SLUGS, ...CONVERT_FROM_SLUGS].some(
    (item) => location.pathname === `/${item.slug}`
  );

  return (
    <header
      ref={headerRef}
      onMouseLeave={() => {
        if (openDropdown === 'all' || openDropdown === 'convert') {
          scheduleClose();
        }
      }}
      className="sticky top-0 z-40 bg-white border-b border-neutral-200 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
    >
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-[60px] flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Brand Logo + Primary Uppercase Menu */}
        <div className="flex items-center gap-4 lg:gap-8 min-w-0">
          <Link
            to="/"
            aria-label="GiantPDF Home"
            className="inline-flex items-center whitespace-nowrap shrink-0 focus-visible:outline-2 rounded-md"
          >
            <BrandLogo surface="light" />
          </Link>

          <nav className="hidden md:flex items-center gap-3.5 lg:gap-7" aria-label="Primary Navigation">
            {directLinks.map((link) => {
              const active = location.pathname === link.to;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={`text-[11px] lg:text-[13px] font-bold tracking-wide whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-[#E5322D]' : 'text-[#33333B] hover:text-[#E5322D]'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}

            {/* CONVERT PDF Dropdown */}
            <div
              className="relative"
              onMouseEnter={() => openMenu('convert')}
              onMouseLeave={scheduleClose}
            >
              <button
                type="button"
                onClick={() => setOpenDropdown((v) => (v === 'convert' ? null : 'convert'))}
                aria-expanded={openDropdown === 'convert'}
                className={`inline-flex items-center gap-1 text-[11px] lg:text-[13px] font-bold tracking-wide whitespace-nowrap shrink-0 py-2 transition-colors ${
                  openDropdown === 'convert' || isConvertActive
                    ? 'text-[#E5322D]'
                    : 'text-[#33333B] hover:text-[#E5322D]'
                }`}
              >
                <span>CONVERT PDF</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    openDropdown === 'convert' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {openDropdown === 'convert' && (
                <div
                  role="region"
                  aria-label="Convert PDF Tools"
                  onMouseEnter={() => openMenu('convert')}
                  className="absolute left-1/2 -translate-x-1/2 top-11 w-[460px] bg-white rounded-lg border border-neutral-200 shadow-2xl p-6 z-50"
                >
                  <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-3.5 h-3.5 bg-white border-l border-t border-neutral-200 rotate-45" />
                  <div className="grid grid-cols-2 gap-6 relative z-10">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-3">
                        CONVERT TO PDF
                      </div>
                      <ul className="space-y-1.5">
                        {CONVERT_TO_SLUGS.map((item) => {
                          const tool = TOOL_BY_SLUG.get(item.slug);
                          return (
                            <li key={item.slug}>
                              <Link
                                to={`/${item.slug}`}
                                onClick={() => setOpenDropdown(null)}
                                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md text-[13px] font-semibold text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D] transition-colors"
                              >
                                <ToolBadge slug={item.slug} iconName={tool?.iconName || 'FileText'} size="sm" />
                                <span>{item.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mb-3">
                        CONVERT FROM PDF
                      </div>
                      <ul className="space-y-1.5">
                        {CONVERT_FROM_SLUGS.map((item) => {
                          const tool = TOOL_BY_SLUG.get(item.slug);
                          return (
                            <li key={item.slug}>
                              <Link
                                to={`/${item.slug}`}
                                onClick={() => setOpenDropdown(null)}
                                className="flex items-center gap-2.5 px-2 py-1.5 rounded-md text-[13px] font-semibold text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D] transition-colors"
                              >
                                <ToolBadge slug={item.slug} iconName={tool?.iconName || 'FileText'} size="sm" />
                                <span>{item.label}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ALL PDF TOOLS Mega-Menu Trigger */}
            <div
              onMouseEnter={() => openMenu('all')}
              onMouseLeave={scheduleClose}
            >
              <button
                type="button"
                onClick={() => setOpenDropdown((v) => (v === 'all' ? null : 'all'))}
                aria-expanded={openDropdown === 'all'}
                aria-controls="giantpdf-mega-menu"
                className={`inline-flex items-center gap-1 text-[11px] lg:text-[13px] font-bold tracking-wide whitespace-nowrap shrink-0 py-2 transition-colors ${
                  openDropdown === 'all' ? 'text-[#E5322D]' : 'text-[#33333B] hover:text-[#E5322D]'
                }`}
              >
                <span>ALL PDF TOOLS</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    openDropdown === 'all' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </nav>
        </div>

        {/* Right: Login, Sign up, 9-Dot App Grid & Mobile Menu Button */}
        <div className="flex items-center gap-2 lg:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => setAuthModal('login')}
            className="hidden sm:inline-flex items-center px-2 py-1.5 text-[12px] lg:text-[13px] font-bold text-[#33333B] hover:text-[#E5322D] transition-colors whitespace-nowrap"
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setAuthModal('signup')}
            className="hidden sm:inline-flex items-center justify-center px-3 lg:px-4 py-1.5 lg:py-2 text-[12px] lg:text-[13px] font-bold text-white bg-[#E5322D] hover:bg-[#C92622] rounded-md transition-colors whitespace-nowrap"
          >
            Sign up
          </button>

          {/* 3x3 Dot Grid Menu Icon */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setOpenDropdown((v) => (v === 'apps' ? null : 'apps'))}
              aria-label="Suite Menu"
              aria-expanded={openDropdown === 'apps'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-md text-[#33333B] hover:bg-neutral-100 transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                <circle cx="5" cy="5" r="1.8" />
                <circle cx="12" cy="5" r="1.8" />
                <circle cx="19" cy="5" r="1.8" />
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
                <circle cx="5" cy="19" r="1.8" />
                <circle cx="12" cy="19" r="1.8" />
                <circle cx="19" cy="19" r="1.8" />
              </svg>
            </button>

            {openDropdown === 'apps' && (
              <div className="absolute right-0 top-11 w-56 bg-white border border-neutral-200 rounded-lg shadow-xl py-2 z-50">
                <Link
                  to="/pricing"
                  onClick={() => setOpenDropdown(null)}
                  className="block px-4 py-2 text-sm font-medium text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D]"
                >
                  Pricing &amp; Business
                </Link>
                <Link
                  to="/about"
                  onClick={() => setOpenDropdown(null)}
                  className="block px-4 py-2 text-sm font-medium text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D]"
                >
                  About Us
                </Link>
                <Link
                  to="/privacy-policy"
                  onClick={() => setOpenDropdown(null)}
                  className="block px-4 py-2 text-sm font-medium text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D]"
                >
                  Security &amp; Privacy
                </Link>
                <Link
                  to="/contact"
                  onClick={() => setOpenDropdown(null)}
                  className="block px-4 py-2 text-sm font-medium text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D]"
                >
                  Contact Support
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#33333B] hover:bg-neutral-100 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Full-Width 6-Column ALL PDF TOOLS Mega-Menu */}
      {openDropdown === 'all' && (
        <div
          id="giantpdf-mega-menu"
          role="region"
          aria-label="All PDF Tools Mega Menu"
          onMouseEnter={() => openMenu('all')}
          onMouseLeave={scheduleClose}
          className="hidden md:block absolute left-0 right-0 top-[60px] bg-white border-b border-neutral-200 shadow-2xl z-50"
        >
          <div className="max-w-[1380px] mx-auto px-4 lg:px-6 py-7 lg:py-8">
            <div className="grid grid-cols-6 gap-3 lg:gap-6">
              {MEGA_MENU_COLUMNS.map((col) => (
                <div key={col.title} className="space-y-2.5 lg:space-y-3 min-w-0">
                  <h2 className="text-[11px] lg:text-xs font-bold uppercase tracking-wider text-neutral-500 pb-1">
                    {col.title}
                  </h2>
                  <ul className="space-y-1.5">
                    {col.items.map((item) => {
                      const tool = TOOL_BY_SLUG.get(item.slug);
                      return (
                        <li key={item.slug}>
                          <Link
                            to={`/${item.slug}`}
                            onClick={() => setOpenDropdown(null)}
                            className="flex items-center gap-2 px-1.5 lg:px-2 py-1.5 rounded-md text-[12px] lg:text-[13px] font-semibold text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D] transition-colors"
                          >
                            <ToolBadge slug={item.slug} iconName={tool?.iconName || 'FileText'} size="sm" />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          className="md:hidden border-t border-neutral-200 bg-white px-4 py-4 space-y-3 max-h-[82vh] overflow-y-auto"
          aria-label="Mobile Navigation"
        >
          <div className="flex items-center gap-2 pb-2 border-b border-neutral-200">
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setAuthModal('login');
              }}
              className="flex-1 py-2 rounded-md border border-neutral-300 text-xs font-bold text-[#33333B]"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setAuthModal('signup');
              }}
              className="flex-1 py-2 rounded-md bg-[#E5322D] text-xs font-bold text-white"
            >
              Sign up
            </button>
          </div>
          {MEGA_MENU_COLUMNS.map((col) => (
            <div key={col.title} className="space-y-1">
              <div className="px-2 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                {col.title}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {col.items.map((item) => {
                  const tool = TOOL_BY_SLUG.get(item.slug);
                  return (
                    <Link
                      key={item.slug}
                      to={`/${item.slug}`}
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-2 px-2 py-2 rounded-md text-xs font-semibold text-[#33333B] hover:bg-neutral-100 hover:text-[#E5322D]"
                    >
                      <ToolBadge slug={item.slug} iconName={tool?.iconName || 'FileText'} size="sm" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      )}

      {/* Lightweight Account / Pro Onboarding Modal */}
      {authModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={authModal === 'login' ? 'Login to GiantPDF' : 'Create GiantPDF Account'}
          onClick={() => setAuthModal(null)}
        >
          <div
            className="bg-white rounded-xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-neutral-200 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <BrandLogo surface="light" />
              <button
                type="button"
                onClick={() => setAuthModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-bold text-[#33333B]">
                {authModal === 'login' ? 'Login to your workspace' : 'Create your free account'}
              </h2>
              <p className="text-sm text-[#52525B]">
                All 28 PDF tools work right away with zero registration required. Need team seats or API quotas?
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <Link
                to="/pricing"
                onClick={() => setAuthModal(null)}
                className="w-full py-2.5 text-center rounded-md bg-[#E5322D] hover:bg-[#C92622] text-white text-sm font-bold transition-colors"
              >
                View Plans &amp; Get Started
              </Link>
              <Link
                to="/contact"
                onClick={() => setAuthModal(null)}
                className="w-full py-2.5 text-center rounded-md border border-neutral-300 hover:bg-neutral-50 text-[#33333B] text-sm font-semibold transition-colors"
              >
                Contact Team Support
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
