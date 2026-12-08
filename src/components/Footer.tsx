import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Globe } from 'lucide-react';

const FOOTER_COLUMNS = [
  {
    title: 'PRODUCT',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Features', to: '/#tools-directory' },
      { label: 'Pricing', to: '/pricing' },
      { label: 'Tools', to: '/#tools-directory' },
      { label: 'FAQ', to: '/#faq' },
    ],
  },
  {
    title: 'RESOURCES',
    links: [
      { label: 'Merge PDF', to: '/merge-pdf' },
      { label: 'Split PDF', to: '/split-pdf' },
      { label: 'Compress PDF', to: '/compress-pdf' },
      { label: 'PDF to Word', to: '/pdf-to-word' },
      { label: 'OCR PDF', to: '/ocr-pdf' },
    ],
  },
  {
    title: 'SOLUTIONS',
    links: [
      { label: 'Business', to: '/pricing' },
      { label: 'Education', to: '/about' },
    ],
  },
  {
    title: 'LEGAL',
    links: [
      { label: 'Security', to: '/privacy-policy' },
      { label: 'Privacy policy', to: '/privacy-policy' },
      { label: 'Terms & conditions', to: '/terms' },
      { label: 'Cookies', to: '/cookies' },
    ],
  },
  {
    title: 'COMPANY',
    links: [
      { label: 'About us', to: '/about' },
      { label: 'Contact us', to: '/contact' },
      { label: 'Blog', to: '/blog' },
      { label: 'Sitemap', to: '/sitemap.xml', external: true },
    ],
  },
];

const LANGUAGES = ['English', 'Español', 'Français', 'Deutsch', 'Bahasa Indonesia'];

export function Footer() {
  const [language, setLanguage] = useState('English');
  const [langOpen, setLangOpen] = useState(false);

  return (
    <footer className="bg-[#2D2D34] text-[#D8D8DF]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-10">
        {/* Top Row: 5 Link Columns + 4 Store Badges matching Image 2 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8 pb-12">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title} className="space-y-4">
              <h2 className="text-sm font-bold tracking-wide text-white uppercase">
                {col.title}
              </h2>
              <ul className="space-y-2.5 text-sm">
                {col.links.map((item) => (
                  <li key={item.label}>
                    {item.external ? (
                      <a
                        href={item.to}
                        className="text-[#D4D4DC] hover:text-white transition-colors"
                      >
                        {item.label}
                      </a>
                    ) : (
                      <Link
                        to={item.to}
                        className="text-[#D4D4DC] hover:text-white transition-colors"
                      >
                        {item.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Right Column: Stacked App & Desktop Platform Badges */}
          <div className="col-span-2 sm:col-span-3 lg:col-span-1 flex flex-col gap-3 lg:items-end">
            <Link
              to="/pricing"
              className="w-full max-w-[185px] flex items-center gap-3 px-3.5 py-2 rounded-lg border border-[#74747E] bg-[#26262C] hover:border-white transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 fill-white" aria-hidden="true">
                <path d="M3.61 1.814L13.793 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.34V3.154c0-.525.23-1.01.61-1.34zM14.854 13.06l2.928 2.928-11.27 6.39 8.342-9.318zM18.926 10.69l2.426 1.375c.86.488.86 1.722 0 2.21l-2.426 1.375-3.218-3.218 3.218-1.742zM6.512 1.622l11.27 6.39-2.928 2.928-8.342-9.318z" />
              </svg>
              <span className="leading-tight text-left">
                <span className="block text-[9px] uppercase tracking-wider text-[#D4D4DC]">GET IT ON</span>
                <span className="block text-sm font-semibold text-white">Google Play</span>
              </span>
            </Link>

            <Link
              to="/pricing"
              className="w-full max-w-[185px] flex items-center gap-3 px-3.5 py-2 rounded-lg border border-[#74747E] bg-[#26262C] hover:border-white transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 fill-white" aria-hidden="true">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.07-.52 2.71-1.3z" />
              </svg>
              <span className="leading-tight text-left">
                <span className="block text-[9px] text-[#D4D4DC]">Download on the</span>
                <span className="block text-sm font-semibold text-white">App Store</span>
              </span>
            </Link>

            <Link
              to="/pricing"
              className="w-full max-w-[185px] flex items-center gap-3 px-3.5 py-2 rounded-lg border border-[#74747E] bg-[#26262C] hover:border-white transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 fill-white" aria-hidden="true">
                <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.05.62-2.71 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.07-.52 2.71-1.3z" />
              </svg>
              <span className="leading-tight text-left">
                <span className="block text-[9px] text-[#D4D4DC]">Download on the</span>
                <span className="block text-sm font-semibold text-white">Mac App Store</span>
              </span>
            </Link>

            <Link
              to="/pricing"
              className="w-full max-w-[185px] flex items-center gap-3 px-3.5 py-2.5 rounded-lg border border-[#74747E] bg-[#26262C] hover:border-white transition-colors"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0 fill-white" aria-hidden="true">
                <path d="M3 3h8.5v8.5H3V3zm9.5 0H21v8.5h-8.5V3zM3 12.5h8.5V21H3v-8.5zm9.5 0H21V21h-8.5v-8.5z" />
              </svg>
              <span className="text-sm font-semibold text-white whitespace-nowrap">Microsoft Store</span>
            </Link>
          </div>
        </div>

        {/* Horizontal Divider */}
        <div className="border-t border-[#4B4B55] pt-8 flex flex-col sm:flex-row items-center justify-between gap-6">
          {/* Left: Language Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              aria-expanded={langOpen}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-md border border-[#6D6D78] bg-[#26262C] text-sm font-medium text-white hover:border-white transition-colors"
            >
              <Globe className="w-4 h-4 text-[#D4D4DC]" aria-hidden="true" />
              <span>{language}</span>
              <ChevronDown className="w-4 h-4 text-[#D4D4DC]" aria-hidden="true" />
            </button>
            {langOpen && (
              <div className="absolute left-0 bottom-12 w-44 bg-[#26262C] border border-[#6D6D78] rounded-md shadow-xl py-1 z-20">
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setLanguage(lang);
                      setLangOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs font-medium transition-colors ${
                      language === lang
                        ? 'bg-[#383842] text-white'
                        : 'text-[#D4D4DC] hover:bg-[#34343E] hover:text-white'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Social Icons + Copyright */}
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-5">
            <div className="flex items-center gap-4 text-[#C4C4CE]">
              <Link to="/contact" aria-label="X (Twitter)" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </Link>
              <Link to="/contact" aria-label="Facebook" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M12 2C6.477 2 2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.879V14.89h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.989C18.343 21.129 22 16.99 22 12c0-5.523-4.477-10-10-10z" />
                </svg>
              </Link>
              <Link to="/contact" aria-label="LinkedIn" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
              </Link>
              <Link to="/contact" aria-label="Instagram" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
                </svg>
              </Link>
              <Link to="/contact" aria-label="TikTok" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                </svg>
              </Link>
              <Link to="/contact" aria-label="Reddit" className="hover:text-white transition-colors">
                <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm5.8 11.33c.02.16.03.33.03.5 0 2.55-2.97 4.62-6.63 4.62-3.66 0-6.63-2.07-6.63-4.62 0-.17.01-.34.04-.5a1.55 1.55 0 0 1-.61-1.23 1.56 1.56 0 0 1 2.66-1.1 7.6 7.6 0 0 1 4.18-1.32l.79-3.72a.35.35 0 0 1 .42-.27l2.62.55a1.1 1.1 0 1 1-.16.71l-2.34-.49-.7 3.31a7.54 7.54 0 0 1 4.1 1.32 1.56 1.56 0 0 1 2.66 1.1c0 .49-.23.94-.63 1.17zM9.25 13.5a1.15 1.15 0 1 0 2.3 0 1.15 1.15 0 0 0-2.3 0zm5.5 0a1.15 1.15 0 1 0-2.3 0 1.15 1.15 0 0 0 2.3 0zm-4.88 2.85c-.12.12-.12.31 0 .42.68.68 1.77.73 2.13.73s1.45-.05 2.13-.73a.3.3 0 0 0-.42-.42c-.47.47-1.27.55-1.71.55-.44 0-1.24-.08-1.71-.55a.3.3 0 0 0-.42 0z" />
                </svg>
              </Link>
            </div>
            <p className="text-xs sm:text-sm text-[#D4D4DC] whitespace-nowrap">
              © GiantPDF {new Date().getFullYear()} ® - Your PDF Editor
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
