import { Link } from 'react-router-dom';
import { PDF_TOOLS, TOOL_CATEGORIES } from '../data/tools';
import { BrandLogo } from './BrandLogo';

export function Footer() {
  return (
    <footer className="bg-[#0F172A] text-slate-300 border-t border-slate-800 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-10 pb-12 border-b border-slate-800">
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" aria-label="GiantPDF – Online PDF Free" className="inline-flex items-center rounded-lg focus-visible:outline-2">
              <BrandLogo surface="dark" showTagline />
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              High-speed, privacy-first PDF productivity suite. Process, convert, edit, OCR, and secure documents directly inside your browser.
            </p>
            <p className="text-xs text-slate-400">
              TLS 1.3 Encrypted · Client-Side Processing · Auto 1-Hour Server Purge
            </p>
          </div>

          {TOOL_CATEGORIES.slice(0, 3).map((category) => (
            <div key={category} className="space-y-3">
              <h2 className="text-sm font-semibold text-white">{category}</h2>
              <ul className="space-y-2 text-sm">
                {PDF_TOOLS.filter((t) => t.category === category).map((tool) => (
                  <li key={tool.slug}>
                    <Link
                      to={`/${tool.slug}`}
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      {tool.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Company &amp; Legal</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link to="/about" className="text-slate-400 hover:text-white transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="text-slate-400 hover:text-white transition-colors">
                  Pricing &amp; Pro
                </Link>
              </li>
              <li>
                <Link to="/blog" className="text-slate-400 hover:text-white transition-colors">
                  Blog &amp; Guides
                </Link>
              </li>
              <li>
                <Link to="/privacy-policy" className="text-slate-400 hover:text-white transition-colors">
                  Security &amp; Privacy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="text-slate-400 hover:text-white transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to="/cookies" className="text-slate-400 hover:text-white transition-colors">
                  Cookie Policy
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-slate-400 hover:text-white transition-colors">
                  Contact Support
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Remaining Tools Row */}
        <div className="py-8 border-b border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
          {TOOL_CATEGORIES.slice(3).map((category) => (
            <div key={category} className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-300">{category}</h3>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {PDF_TOOLS.filter((t) => t.category === category).map((tool) => (
                  <Link
                    key={tool.slug}
                    to={`/${tool.slug}`}
                    className="text-slate-400 hover:text-white transition-colors"
                  >
                    {tool.name}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} GiantPDF.com. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/sitemap.xml" className="hover:text-white transition-colors">
              Sitemap
            </a>
            <span aria-hidden="true">·</span>
            <Link to="/privacy-policy" className="hover:text-white transition-colors">
              GDPR &amp; CCPA Compliant
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/contact" className="hover:text-white transition-colors">
              support@giantpdf.com
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
