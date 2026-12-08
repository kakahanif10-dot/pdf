import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Lock, Search, ShieldCheck, Zap } from 'lucide-react';
import { PDF_TOOLS, TOOL_CATEGORIES, ToolCategory } from '../data/tools';
import { ToolIcon } from '../components/ToolIcon';
import { SeoSchema } from '../components/SeoSchema';

const HOME_FAQS = [
  {
    question: 'Are my PDF documents private when using GiantPDF?',
    answer:
      'Yes. Core tools including Merge, Split, Compress, Rotate, Watermark, Sign, Redact, and OCR run directly inside your browser via WebAssembly and JavaScript. Files never need to leave your device.',
  },
  {
    question: 'Is GiantPDF completely free to use?',
    answer:
      'Yes. All 28 PDF tools are available free with zero forced account creation and zero branding watermarks added to your downloaded files.',
  },
  {
    question: 'What happens if I use server-assisted Office conversions?',
    answer:
      'All server conversion routes use TLS 1.3 encryption in transit, process documents in volatile memory, and enforce automatic deletion within 1 hour.',
  },
  {
    question: 'Does GiantPDF work on Mac, Windows, Linux, and mobile?',
    answer:
      'Yes. Because GiantPDF runs in standard modern web browsers, it works seamlessly across macOS, Windows, Linux, Chromebooks, iOS, and Android.',
  },
];

const HOME_HOW_TO_STEPS = [
  {
    title: 'Choose a PDF Tool',
    description: 'Select any of the 28 GiantPDF tools for organizing, optimizing, converting, or editing PDFs.',
  },
  {
    title: 'Upload & Configure Locally',
    description: 'Drop your document into the workspace to reorder pages, set compression, or apply edits.',
  },
  {
    title: 'Download Result Instantly',
    description: 'Export your clean PDF or Office document with zero watermarks added.',
  },
];

export function HomePage() {
  const [selectedCategory, setSelectedCategory] = useState<'All' | ToolCategory>('All');
  const [query, setQuery] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PDF_TOOLS.filter((t) => {
      const catMatch = selectedCategory === 'All' || t.category === selectedCategory;
      const textMatch =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.shortDesc.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [selectedCategory, query]);

  return (
    <main>
      <SeoSchema
        appName="GiantPDF"
        url="https://giantpdf.com/"
        description="Merge, split, compress, convert, OCR, edit, and sign PDF files online for free with GiantPDF."
        steps={HOME_HOW_TO_STEPS}
        faqs={HOME_FAQS}
      />
      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold text-[#1E3A8A] mb-3">
              Online PDF Free · 28 Browser-Local &amp; Cloud Tools · Zero Watermarks
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-[#0F172A] leading-[1.1] text-balance">
              Every PDF tool you need in one fast, private workspace.
            </h1>
            <p className="mt-5 text-lg text-slate-600 leading-relaxed max-w-2xl">
              Merge, split, compress, convert, OCR, edit, and sign PDF documents directly in your browser. Built for speed, visual accuracy, and strict document privacy.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a
                href="#tools-directory"
                className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#EF4444] hover:bg-[#DC2626] text-white font-semibold text-sm rounded-xl transition-colors"
              >
                Explore All 28 Tools
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
              <Link
                to="/merge-pdf"
                className="inline-flex items-center gap-2 px-5 py-3.5 bg-white border border-slate-300 hover:border-[#1E3A8A] text-[#0F172A] font-semibold text-sm rounded-xl transition-colors"
              >
                Merge PDF Now
              </Link>
              <Link
                to="/compress-pdf"
                className="inline-flex items-center gap-2 px-5 py-3.5 bg-white border border-slate-300 hover:border-[#1E3A8A] text-[#0F172A] font-semibold text-sm rounded-xl transition-colors"
              >
                Compress PDF
              </Link>
            </div>
          </div>

          {/* Adjacent Proof / Trust Bar */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="flex items-start gap-3">
              <Zap className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-display text-sm font-bold text-[#0F172A]">Sub-Second Local Execution</div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Zero upload queue wait times for merging, splitting, rotating, and page numbering.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-display text-sm font-bold text-[#0F172A]">Privacy-First Architecture</div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Browser-local processing keeps confidential contracts on your device; server buffers purge within 1 hour.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#1E3A8A] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-display text-sm font-bold text-[#0F172A]">ISO &amp; Enterprise Standards</div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Supports PDF/A-2b archiving, OOXML (.docx/.xlsx/.pptx) exports, and local Tesseract OCR.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Tool Directory */}
      <section id="tools-directory" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-xl w-fit" role="tablist" aria-label="Filter PDF tools by category">
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'All'}
              onClick={() => setSelectedCategory('All')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedCategory === 'All'
                  ? 'bg-white text-[#1E3A8A] shadow-sm'
                  : 'text-slate-600 hover:text-[#0F172A]'
              }`}
            >
              All Tools (28)
            </button>
            {TOOL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  selectedCategory === cat
                    ? 'bg-white text-[#1E3A8A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PDF tools (e.g. OCR, Split)..."
              aria-label="Search PDF tools"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:border-[#1E3A8A]"
            />
          </div>
        </div>

        {/* Categorized Tool Grid */}
        {filteredTools.length === 0 ? (
          <div className="p-12 bg-white border border-slate-200 rounded-2xl text-center space-y-3">
            <p className="font-display text-lg font-semibold text-[#0F172A]">No tools matched "{query}"</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedCategory('All');
              }}
              className="px-4 py-2 bg-[#1E3A8A] text-white text-xs font-semibold rounded-lg"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" data-testid="tool-grid">
            {filteredTools.map((tool) => (
              <Link
                key={tool.slug}
                to={`/${tool.slug}`}
                className="group p-6 bg-white border border-slate-200 hover:border-[#1E3A8A] rounded-xl transition-colors flex flex-col justify-between gap-4"
              >
                <div>
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${
                      tool.accent === 'coral'
                        ? 'bg-[#EF4444]/10 text-[#EF4444]'
                        : 'bg-[#1E3A8A]/10 text-[#1E3A8A]'
                    }`}
                  >
                    <ToolIcon name={tool.iconName} className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-base font-bold text-[#0F172A] group-hover:text-[#1E3A8A] transition-colors">
                    {tool.name}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{tool.shortDesc}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>{tool.category}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#1E3A8A] transition-colors" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Why Choose GiantPDF */}
      <section className="bg-white border-t border-b border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <h2 className="font-display text-3xl font-bold text-[#0F172A] text-balance">
                Why Legal, Finance, and Engineering Teams Trust GiantPDF
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Traditional PDF utilities force you to upload confidential tax returns or board decks to unknown servers just to delete a page or rotate a scan. GiantPDF runs core PDF assembly directly inside your browser memory while offering clean server API endpoints when heavy Office rendering is needed.
              </p>
              <div className="grid grid-cols-2 gap-6 pt-2">
                <div>
                  <div className="font-mono text-2xl font-bold text-[#1E3A8A] tabular-nums">28 Tools</div>
                  <div className="text-xs text-slate-600 mt-1">Unified document suite</div>
                </div>
                <div>
                  <div className="font-mono text-2xl font-bold text-[#EF4444] tabular-nums">&lt; 1 Hour</div>
                  <div className="text-xs text-slate-600 mt-1">Auto-purge guarantee for API jobs</div>
                </div>
              </div>
              <div className="pt-2">
                <Link
                  to="/about"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#1E3A8A] hover:underline"
                >
                  Read our engineering &amp; security story
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/about_document_studio_1796745655088.jpg"
                  alt="Modern document engineering workspace"
                  referrerPolicy="no-referrer"
                  className="w-full h-72 sm:h-80 object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Global FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] mb-6">
          Frequently Asked Questions
        </h2>
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 px-6">
          {HOME_FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full py-5 flex items-center justify-between gap-4 text-left"
                >
                  <span className="font-display text-base font-semibold text-[#0F172A]">{item.question}</span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-[#1E3A8A]' : ''}`}
                  />
                </button>
                {isOpen && <p className="pb-5 text-sm text-slate-600 leading-relaxed">{item.answer}</p>}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
