import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, Crown, Lock } from 'lucide-react';
import { PDF_TOOLS, TOOL_BY_SLUG } from '../data/tools';
import { ToolBadge } from '../components/ToolIcon';
import { SeoSchema } from '../components/SeoSchema';

type FilterTab =
  | 'All'
  | 'Workflows'
  | 'Organize PDF'
  | 'Optimize PDF'
  | 'Convert PDF'
  | 'Edit PDF'
  | 'PDF Security';

const FILTER_TABS: FilterTab[] = [
  'All',
  'Workflows',
  'Organize PDF',
  'Optimize PDF',
  'Convert PDF',
  'Edit PDF',
  'PDF Security',
];

// Exact homepage grid card order matching the reference layout
const HOME_CARD_ORDER: Array<{ slug: string; displayTitle?: string; displayDesc?: string }> = [
  {
    slug: 'merge-pdf',
    displayDesc: 'Combine PDFs in the order you want with the easiest PDF merger available.',
  },
  {
    slug: 'split-pdf',
    displayDesc: 'Separate one page or a whole set for easy conversion into independent PDF files.',
  },
  {
    slug: 'compress-pdf',
    displayDesc: 'Reduce file size while optimizing for maximal PDF quality.',
  },
  {
    slug: 'pdf-to-word',
    displayTitle: 'PDF to Word',
    displayDesc: 'Easily convert your PDF files into easy to edit DOC and DOCX documents.',
  },
  {
    slug: 'pdf-to-powerpoint',
    displayTitle: 'PDF to PowerPoint',
    displayDesc: 'Turn your PDF files into easy to edit PPT and PPTX slideshows.',
  },
  {
    slug: 'pdf-to-excel',
    displayTitle: 'PDF to Excel',
    displayDesc: 'Pull data straight from PDFs into Excel spreadsheets in a few short seconds.',
  },
  {
    slug: 'word-to-pdf',
    displayTitle: 'Word to PDF',
    displayDesc: 'Make DOC and DOCX files easy to read by converting them to PDF.',
  },
  {
    slug: 'powerpoint-to-pdf',
    displayTitle: 'PowerPoint to PDF',
    displayDesc: 'Make PPT and PPTX slideshows easy to view by converting them to PDF.',
  },
  {
    slug: 'excel-to-pdf',
    displayTitle: 'Excel to PDF',
    displayDesc: 'Make EXCEL spreadsheets easy to read by converting them to PDF.',
  },
  {
    slug: 'edit-pdf',
    displayDesc: 'Add text, annotations, and highlights to a PDF document directly in your browser.',
  },
  {
    slug: 'pdf-to-jpg',
    displayDesc: 'Convert each PDF page into a JPG or extract pages as high-resolution images.',
  },
  {
    slug: 'jpg-to-pdf',
    displayDesc: 'Convert JPG images to PDF in seconds. Easily adjust orientation and margins.',
  },
  {
    slug: 'sign-pdf',
    displayDesc: 'Sign documents yourself by drawing, typing, or uploading your signature.',
  },
  {
    slug: 'watermark-pdf',
    displayTitle: 'Watermark',
    displayDesc: 'Stamp custom text over your PDF in seconds. Choose typography, opacity and position.',
  },
  {
    slug: 'rotate-pdf',
    displayDesc: 'Rotate your PDFs the way you need them. Fix sideways scans in one click.',
  },
  {
    slug: 'html-to-pdf',
    displayDesc: 'Convert webpages or raw HTML markup to formatted PDF documents cleanly.',
  },
  {
    slug: 'unlock-pdf',
    displayDesc: 'Remove PDF password security, giving you the freedom to use your PDFs as you want.',
  },
  {
    slug: 'protect-pdf',
    displayDesc: 'Protect PDF files with a password. Encrypt PDF documents against unauthorized access.',
  },
  {
    slug: 'organize-pdf',
    displayDesc: 'Sort pages of your PDF file however you like. Delete or rotate pages at your convenience.',
  },
  {
    slug: 'pdf-to-pdfa',
    displayDesc: 'Transform your PDF to PDF/A, the ISO-standardized version of PDF for long-term archiving.',
  },
  {
    slug: 'repair-pdf',
    displayDesc: 'Repair a damaged PDF and recover data from corrupt PDF files cleanly.',
  },
  {
    slug: 'add-page-numbers',
    displayTitle: 'Page numbers',
    displayDesc: 'Add page numbers into PDFs with ease. Choose positions, dimensions, and format.',
  },
  {
    slug: 'ocr-pdf',
    displayDesc: 'Easily convert scanned PDF files into searchable and selectable documents.',
  },
  {
    slug: 'compare-pdf',
    displayDesc: 'Show a side-by-side document comparison and spot changes between file versions.',
  },
  {
    slug: 'redact-pdf',
    displayDesc: 'Redact text and sensitive areas to permanently black out confidential information.',
  },
  {
    slug: 'crop-pdf',
    displayDesc: 'Crop margins of PDF documents and apply clean page bounds across your file.',
  },
  {
    slug: 'remove-pages',
    displayTitle: 'Remove pages',
    displayDesc: 'Delete unwanted or blank pages from any PDF document visually.',
  },
  {
    slug: 'extract-pages',
    displayTitle: 'Extract pages',
    displayDesc: 'Pick selected pages from a PDF and export them as a new standalone document.',
  },
];

const TAB_SLUGS: Record<Exclude<FilterTab, 'All'>, Set<string>> = {
  Workflows: new Set(['merge-pdf', 'split-pdf', 'compress-pdf', 'organize-pdf', 'ocr-pdf', 'sign-pdf']),
  'Organize PDF': new Set(['merge-pdf', 'split-pdf', 'remove-pages', 'extract-pages', 'organize-pdf']),
  'Optimize PDF': new Set(['compress-pdf', 'repair-pdf', 'ocr-pdf']),
  'Convert PDF': new Set([
    'jpg-to-pdf',
    'word-to-pdf',
    'powerpoint-to-pdf',
    'excel-to-pdf',
    'html-to-pdf',
    'pdf-to-jpg',
    'pdf-to-word',
    'pdf-to-powerpoint',
    'pdf-to-excel',
    'pdf-to-pdfa',
  ]),
  'Edit PDF': new Set(['rotate-pdf', 'add-page-numbers', 'watermark-pdf', 'crop-pdf', 'edit-pdf']),
  'PDF Security': new Set(['unlock-pdf', 'protect-pdf', 'sign-pdf', 'redact-pdf', 'compare-pdf']),
};

const HOME_FAQS = [
  {
    question: 'Are my PDF documents private when using GiantPDF?',
    answer:
      'Core tools including Merge, Split, Compress, Rotate, Watermark, Sign, Redact, Protect, Unlock, and OCR run directly inside your browser.',
  },
  {
    question: 'Is GiantPDF free to use?',
    answer:
      'Yes. All 28 PDF tools are available free with no watermarks added to your downloaded files.',
  },
];

const HOME_HOW_TO_STEPS = [
  {
    title: 'Choose a PDF Tool',
    description: 'Select any of the 28 PDF tools for organizing, optimizing, converting, or editing PDFs.',
  },
  {
    title: 'Upload & Configure',
    description: 'Drop your document into the workspace to reorder pages, set compression, or apply edits.',
  },
  {
    title: 'Download Result',
    description: 'Export your clean PDF or Office document instantly.',
  },
];

export function HomePage() {
  const [selectedTab, setSelectedTab] = useState<FilterTab>('All');

  const orderedCards = useMemo(() => {
    const items = HOME_CARD_ORDER.map((entry) => {
      const tool = TOOL_BY_SLUG.get(entry.slug) || PDF_TOOLS[0];
      return {
        tool,
        title: entry.displayTitle || tool.name,
        desc: entry.displayDesc || tool.shortDesc,
      };
    });

    if (selectedTab === 'All') return items;
    const allowed = TAB_SLUGS[selectedTab];
    return items.filter((item) => allowed.has(item.tool.slug));
  }, [selectedTab]);

  return (
    <main className="bg-white">
      <SeoSchema
        appName="GiantPDF"
        url="https://giantpdf.com/"
        description="Merge, split, compress, convert, OCR, edit, and sign PDF files online for free with GiantPDF."
        steps={HOME_HOW_TO_STEPS}
        faqs={HOME_FAQS}
      />

      {/* Top Hero + Filter Pills + 5-Column Tool Grid matching reference */}
      <section className="relative overflow-hidden bg-[#F5F5F7] pt-10 sm:pt-14 pb-16">
        {/* Soft pastel diagonal washes behind hero & grid like reference */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full opacity-55 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(253,228,227,0.85) 0%, rgba(245,245,247,0) 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-10 -right-24 w-[520px] h-[520px] rounded-full opacity-55 blur-3xl"
          style={{ background: 'radial-gradient(circle, rgba(252,235,232,0.85) 0%, rgba(245,245,247,0) 70%)' }}
        />

        <div className="relative max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          {/* Clean Centered Hero */}
          <div className="max-w-4xl mx-auto text-center">
            <h1 className="font-display text-3xl sm:text-[42px] font-extrabold tracking-tight text-[#33333B] leading-[1.16] text-balance">
              Everything you need to edit, convert, and manage PDFs
            </h1>
            <p className="mt-3.5 text-base sm:text-[19px] text-[#52525B] leading-[1.55] max-w-[760px] mx-auto">
              Merge, split, compress, convert, sign, and protect your documents directly in the browser—fast, completely free, and effortless from the very first click.
            </p>
          </div>

          {/* Category Filter Pills */}
          <div
            id="tools-directory"
            className="mt-8 mb-9 flex flex-wrap items-center justify-center gap-2.5 max-w-5xl mx-auto scroll-mt-20"
            role="tablist"
            aria-label="Filter PDF tools by category"
          >
            {FILTER_TABS.map((tab) => {
              const active = selectedTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedTab(tab)}
                  className={`px-5 py-2 rounded-full text-[13px] sm:text-sm font-semibold whitespace-nowrap transition-colors border ${
                    active
                      ? 'bg-[#26262C] text-white border-[#26262C]'
                      : 'bg-white text-[#33333B] border-neutral-200 hover:border-[#33333B]'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* 5-Column Tool Card Grid */}
          <div
            className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4"
            data-testid="tool-grid"
          >
            {orderedCards.map(({ tool, title, desc }) => (
              <Link
                key={tool.slug}
                to={`/${tool.slug}`}
                className="group bg-white border border-neutral-200/80 hover:border-[#33333B] hover:shadow-md rounded-lg p-6 transition-all flex flex-col gap-3.5 min-h-[205px]"
              >
                <div>
                  <ToolBadge slug={tool.slug} iconName={tool.iconName} size="md" />
                </div>
                <h2 className="font-display text-[18px] font-bold text-[#33333B] leading-snug">
                  {title}
                </h2>
                <p className="text-[13px] text-[#666670] leading-[1.5]">
                  {desc}
                </p>
              </Link>
            ))}

            {/* Create a workflow card at end when All or Workflows selected */}
            {(selectedTab === 'All' || selectedTab === 'Workflows') && (
              <Link
                to="/organize-pdf"
                className="relative overflow-hidden bg-white border border-neutral-200/80 hover:border-[#E5322D] hover:shadow-md rounded-lg p-6 transition-all flex flex-col justify-between gap-4 min-h-[205px]"
              >
                <div
                  aria-hidden="true"
                  className="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-[#FCEAEA]"
                />
                <div
                  aria-hidden="true"
                  className="absolute -right-6 -bottom-10 w-24 h-24 rounded-full bg-[#FDE4E3]"
                />
                <div className="relative z-10 space-y-2.5">
                  <h2 className="font-display text-[18px] font-bold text-[#33333B] leading-snug">
                    Create a workflow
                  </h2>
                  <p className="text-[13px] text-[#666670] leading-[1.5]">
                    Create custom sequences with your favorite tools, organize pages, and export documents faster.
                  </p>
                </div>
                <div className="relative z-10 inline-flex items-center gap-1.5 text-xs font-bold text-[#E5322D]">
                  <span>Create workflow</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Work your way (3-column section matching reference Page 2) */}
      <section className="bg-white py-16 sm:py-20">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl sm:text-[38px] font-bold text-[#33333B] text-center mb-12">
            Work your way
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
            <Link
              to="/pricing"
              className="group bg-white border border-neutral-200 hover:border-[#33333B] rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="h-44 bg-[#F7ECEB] p-5 flex items-end justify-center overflow-hidden">
                  <div className="w-full h-full bg-white rounded-t-lg border border-neutral-200 shadow-sm p-3 flex flex-col gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#E5322D]" />
                      <span className="w-2 h-2 rounded-full bg-amber-400" />
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    </div>
                    <div className="grid grid-cols-3 gap-2 flex-1 pt-1">
                      <div className="bg-neutral-100 rounded p-2 space-y-1.5">
                        <div className="h-2 w-10 bg-neutral-300 rounded" />
                        <div className="h-2 w-8 bg-[#E5322D]/30 rounded" />
                        <div className="h-2 w-11 bg-neutral-200 rounded" />
                      </div>
                      <div className="col-span-2 border border-neutral-100 rounded p-2.5 flex items-center justify-center text-xs font-bold text-[#33333B]">
                        Exclusivity Agreement
                      </div>
                    </div>
                  </div>
                </div>
                <div className="p-6 pb-3 space-y-2">
                  <h3 className="font-display text-lg font-bold text-[#33333B]">Work offline with Desktop</h3>
                  <p className="text-sm text-[#666670] leading-relaxed">
                    Batch edit and manage documents locally, with no internet and no limits.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-5 flex justify-end text-neutral-500 group-hover:text-[#E5322D] transition-colors">
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </div>
            </Link>

            <Link
              to="/pricing"
              className="group bg-white border border-neutral-200 hover:border-[#33333B] rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="h-44 bg-[#F7ECEB] p-5 pb-0 flex items-end justify-center overflow-hidden">
                  <div className="w-44 h-full bg-white rounded-t-2xl border-4 border-b-0 border-[#26262C] p-3 flex flex-col gap-2">
                    <div className="text-[10px] font-bold text-neutral-400">9:41</div>
                    <div className="bg-[#EAF2FD] rounded p-2 text-[11px] font-bold text-[#2B6CB0]">
                      Modern Architecture
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 flex-1">
                      <div className="bg-neutral-200 rounded-sm" />
                      <div className="bg-neutral-100 rounded-sm" />
                    </div>
                  </div>
                </div>
                <div className="p-6 pb-3 space-y-2">
                  <h3 className="font-display text-lg font-bold text-[#33333B]">On-the-go with Mobile</h3>
                  <p className="text-sm text-[#666670] leading-relaxed">
                    Your favorite tools, right in your pocket. Keep working on your projects anytime, anywhere.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-5 flex justify-end text-neutral-500 group-hover:text-[#E5322D] transition-colors">
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </div>
            </Link>

            <Link
              to="/pricing"
              className="group bg-white border border-neutral-200 hover:border-[#33333B] rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div>
                <div className="h-44 bg-[#F7ECEB] p-5 flex items-center justify-center overflow-hidden">
                  <div className="w-full h-full bg-white rounded-lg border border-neutral-200 shadow-sm grid grid-cols-2 overflow-hidden">
                    <div className="p-3 flex flex-col justify-between border-r border-neutral-100">
                      <div className="flex items-center gap-1">
                        <span className="w-4 h-4 rounded-full bg-[#3B71CA]" />
                        <span className="w-4 h-4 rounded-full bg-[#E5322D] -ml-1.5" />
                      </div>
                      <div className="text-[11px] font-bold text-[#2B6CB0] tracking-wider">INVOICE</div>
                      <div className="text-xs italic font-serif text-[#33333B]">Signed</div>
                    </div>
                    <div className="bg-[#26262C] text-emerald-400 font-mono text-[9px] p-2.5 leading-relaxed">
                      <div>/* API */</div>
                      <div>{`{ "status": "ok",`}</div>
                      <div>{`  "mode": "tls1.3" }`}</div>
                    </div>
                  </div>
                </div>
                <div className="p-6 pb-3 space-y-2">
                  <h3 className="font-display text-lg font-bold text-[#33333B]">Built for business</h3>
                  <p className="text-sm text-[#666670] leading-relaxed">
                    Automate document management, onboard teams easily, and scale with flexible plans.
                  </p>
                </div>
              </div>
              <div className="px-6 pb-5 flex justify-end text-neutral-500 group-hover:text-[#E5322D] transition-colors">
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </div>
            </Link>
          </div>
        </div>
      </section>

      {/* Get more with Premium Banner (matching Page 2 bottom) */}
      <section className="bg-white pb-16 sm:pb-20">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-[#FDF5E2] border border-[#F5E0B0] p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-6">
              <h2 className="font-display text-3xl sm:text-[36px] font-extrabold text-[#33333B]">
                Get more with Premium
              </h2>
              <ul className="space-y-3.5 text-sm sm:text-base text-[#4A4A52]">
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#2E8B57] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Get full access to all tools and work offline with Desktop</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#2E8B57] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Edit PDFs, get multi-language OCR for scanned documents and apply secure e-Signatures</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#2E8B57] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Connect tools and create custom document workflows</span>
                </li>
              </ul>
              <div>
                <Link
                  to="/pricing"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#F2B705] hover:bg-[#DAA404] text-[#26262C] font-bold text-sm transition-colors"
                >
                  <Crown className="w-4 h-4" aria-hidden="true" />
                  <span>Get Premium</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative bg-white rounded-xl border border-neutral-200 shadow-lg p-5 space-y-4">
                <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-3">
                  <div>
                    <div className="text-xs font-bold text-[#33333B]">Interior Design Project</div>
                    <div className="text-[11px] text-neutral-500">Brief Approval</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#FDF5E2] text-[#B7791F] text-[11px] font-bold">
                    Aa
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 items-center">
                  <div className="space-y-1.5">
                    <div className="h-2 w-full bg-neutral-200 rounded" />
                    <div className="h-2 w-5/6 bg-neutral-200 rounded" />
                    <div className="h-2 w-4/6 bg-neutral-200 rounded" />
                    <div className="pt-2 font-serif italic text-lg text-[#33333B]">Signed</div>
                  </div>
                  <div className="rounded-lg overflow-hidden border border-neutral-200 h-28 bg-neutral-100">
                    <img
                      src="/src/assets/images/about_document_studio_1796745655088.jpg"
                      alt="Document approval workspace"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Image conversion block matching Page 3 top */}
      <section className="bg-white pb-16 sm:pb-20">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-12 gap-10 items-center">
          <div className="md:col-span-5">
            <div className="relative p-3 border-2 border-[#3B71CA] rounded-lg bg-[#F5F7FA]">
              <span className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-[#3B71CA]" />
              <span className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-[#3B71CA]" />
              <span className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-[#3B71CA]" />
              <span className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-[#3B71CA]" />
              <img
                src="/src/assets/images/blog_pdf_optimization_1796745653626.jpg"
                alt="High-resolution PDF and JPG image conversion preview"
                referrerPolicy="no-referrer"
                className="w-full h-56 object-cover rounded"
              />
            </div>
          </div>
          <div className="md:col-span-7 space-y-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#33333B]">
              Image conversion made simple
            </h2>
            <p className="text-sm sm:text-base text-[#52525B] leading-relaxed">
              Experience the speed, simplicity, and privacy you expect from GiantPDF tailored for images too. Turn JPG, PNG, and WEBP files into clean PDFs or extract high-resolution page images in seconds.
            </p>
            <div className="pt-1 flex flex-wrap gap-3">
              <Link
                to="/jpg-to-pdf"
                className="inline-flex items-center px-5 py-2.5 rounded-md bg-[#E5322D] hover:bg-[#C92622] text-white text-sm font-bold transition-colors"
              >
                Convert JPG to PDF
              </Link>
              <Link
                to="/pdf-to-jpg"
                className="inline-flex items-center px-5 py-2.5 rounded-md border border-neutral-300 hover:border-[#33333B] text-[#33333B] text-sm font-semibold transition-colors"
              >
                Convert PDF to JPG
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Trust Section leading cleanly into Dark Footer (matching Page 3) */}
      <section className="bg-[#F5F5F7] border-t border-neutral-200 py-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-5">
          <h2 className="font-display text-2xl sm:text-[34px] font-bold text-[#33333B]">
            The PDF software built for everyday productivity
          </h2>
          <p className="text-sm sm:text-base text-[#52525B] max-w-2xl mx-auto leading-relaxed">
            Enjoy all the tools you need to work efficiently with your digital documents while keeping your data safe and secure.
          </p>
          <div className="pt-4 flex flex-wrap items-center justify-center gap-8 sm:gap-12 text-neutral-500">
            <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide uppercase">
              <span className="font-mono text-sm text-[#33333B]">ISO</span>
              <span>27001 Ready</span>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold">
              <Lock className="w-4 h-4 text-[#33333B]" aria-hidden="true" />
              <span>Secure connection HTTPS</span>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wide">
              <span className="text-sm text-[#33333B]">PDF</span>
              <span>Standard Compatible</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
