export interface BlogArticle {
  slug: string;
  title: string;
  category: string;
  publishedAt: string;
  readTime: string;
  excerpt: string;
  image?: string;
  relatedToolSlug: string;
  sections: { heading: string; paragraphs: string[] }[];
}

export interface PricingTier {
  id: 'free' | 'pro' | 'enterprise';
  audience: string;
  name: string;
  monthlyPrice: string;
  annualPrice: string;
  monthlyCadence: string;
  annualCadence: string;
  cta: string;
  highlighted: boolean;
  limits: { label: string; value: string }[];
}

export interface StaticFaqItem {
  question: string;
  answer: string;
}

export const BLOG_ARTICLES: BlogArticle[] = [
  {
    slug: 'how-to-reduce-pdf-size-without-losing-quality',
    title: 'How to Reduce PDF Size Without Losing Visual Quality',
    category: 'Optimization',
    publishedAt: 'November 18, 2026',
    readTime: '5 min read',
    excerpt:
      'Learn how DPI downsampling, JPEG quality curves, and PDF object streams work together to shrink bloated 25 MB documents down to email-ready sizes.',
    image: '/src/assets/images/blog_pdf_optimization_1796745653626.jpg',
    relatedToolSlug: 'compress-pdf',
    sections: [
      {
        heading: 'Why PDF Files Become Unexpectedly Large',
        paragraphs: [
          'Most oversized PDFs are caused by uncompressed scanner bitmaps (often saved at 300–600 DPI), redundant embedded font subsets, or unoptimized image layers exported from design suites.',
          'Before compressing blindly, identify whether your document is primarily vector text or raster photography. Vector text occupies mere kilobytes, whereas a single full-bleed 600 DPI scan can consume 8 MB.',
        ],
      },
      {
        heading: 'Choosing the Right Compression Preset',
        paragraphs: [
          'Screen reading only requires 120–144 DPI. By targeting GiantPDF’s Recommended Compression preset (130 DPI with 72% JPEG chroma quality), sharp typography and charts stay crisp while dropping total file weight by 60%–75%.',
          'Reserve Less Compression (180 DPI) for print proofs and Extreme Compression (96 DPI) when strict government or HR portals impose a 2 MB ceiling.',
        ],
      },
      {
        heading: 'Object Stream Packing for Clean Vector Files',
        paragraphs: [
          'Modern PDF 1.5+ object streams pack cross-reference tables and internal dictionaries tightly. GiantPDF automatically selects whichever output produces the smallest clean file without bloating lightweight text PDFs.',
        ],
      },
    ],
  },
  {
    slug: 'client-side-pdf-security-and-zero-retention',
    title: 'Why Client-Side PDF Processing Matters for Legal & HR Teams',
    category: 'Security',
    publishedAt: 'November 04, 2026',
    readTime: '6 min read',
    excerpt:
      'Discover how browser-native WebAssembly processing keeps confidential contracts, payroll tables, and medical forms off third-party storage buckets.',
    image: '/src/assets/images/blog_document_security_1796745655383.jpg',
    relatedToolSlug: 'protect-pdf',
    sections: [
      {
        heading: 'Eliminating Unnecessary Cloud Transfers',
        paragraphs: [
          'Legacy online PDF converters upload every document to remote queues before returning a link. For compliance officers bound by GDPR, HIPAA, or NDA obligations, uploading raw client contracts introduces needless risk.',
          'GiantPDF flips the default: merging, splitting, rotating, watermarking, redacting, signing, and OCR execute directly inside your browser sandbox.',
        ],
      },
      {
        heading: 'Automatic 1-Hour Purge on Server Conversions',
        paragraphs: [
          'When specialized server-side Office rendering is used, files travel exclusively over TLS 1.3 and expire automatically within 60 minutes with zero manual retention.',
        ],
      },
    ],
  },
  {
    slug: 'pdf-a-archival-standard-explained',
    title: 'PDF vs. PDF/A: When You Need ISO-Standardized Archiving',
    category: 'Compliance',
    publishedAt: 'October 22, 2026',
    readTime: '4 min read',
    excerpt:
      'Understand the technical rules behind ISO 19005 PDF/A-2b and why courts, universities, and regulated industries mandate archival PDFs.',
    relatedToolSlug: 'pdf-to-pdfa',
    sections: [
      {
        heading: 'Built for 50-Year Readability',
        paragraphs: [
          'Standard PDFs allow external font links, JavaScript actions, and encrypted streams that can break decades later. PDF/A eliminates external dependencies so a legal filing opens identically in 2076.',
          'Before converting to PDF/A, remove password locks with Unlock PDF and confirm all scanned pages are readable using OCR PDF.',
        ],
      },
    ],
  },
  {
    slug: 'make-scanned-pdfs-searchable-with-ocr',
    title: 'How to Make Any Scanned PDF Searchable in Under 15 Seconds',
    category: 'Workflows',
    publishedAt: 'October 09, 2026',
    readTime: '4 min read',
    excerpt:
      'Turn flat paper scans into indexed, copyable PDF documents using local Tesseract WebAssembly OCR.',
    relatedToolSlug: 'ocr-pdf',
    sections: [
      {
        heading: 'Adding an Invisible Text Layer Over Scans',
        paragraphs: [
          'When a document scanner saves a paper invoice, it creates a flat image—Ctrl+F finds nothing. Optical Character Recognition inspects each character glyph and lays down an aligned transparent text layer.',
          'For best accuracy, rotate sideways pages upright first with Rotate PDF, then run GiantPDF OCR in your document’s primary language.',
        ],
      },
    ],
  },
];

export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'free',
    audience: 'For everyday individuals',
    name: 'GiantPDF Free',
    monthlyPrice: '$0',
    annualPrice: '$0',
    monthlyCadence: 'Free forever · no account required',
    annualCadence: 'Free forever · no account required',
    cta: 'Start Using Free Tools',
    highlighted: false,
    limits: [
      { label: 'Core 28 PDF tools', value: 'Included' },
      { label: 'Client-side browser privacy', value: '100% Local' },
      { label: 'Files per batch', value: 'Up to 5 files' },
      { label: 'Max file size', value: '50 MB per file' },
      { label: 'OCR recognition', value: 'Up to 10 pages / job' },
      { label: 'Watermarks on exports', value: 'Never added' },
    ],
  },
  {
    id: 'pro',
    audience: 'For power users & teams',
    name: 'GiantPDF Pro',
    monthlyPrice: '$12',
    annualPrice: '$9',
    monthlyCadence: 'per month, billed monthly',
    annualCadence: 'per month, billed annually ($108/yr)',
    cta: 'Start 7-Day Pro Trial',
    highlighted: true,
    limits: [
      { label: 'Core 28 PDF tools', value: 'Included' },
      { label: 'Client-side + priority cloud workers', value: 'Dedicated' },
      { label: 'Files per batch', value: 'Unlimited batch queue' },
      { label: 'Max file size', value: '2 GB per file' },
      { label: 'OCR recognition', value: 'Unlimited pages + 40 languages' },
      { label: 'Workspace experience', value: 'Zero ads & priority SLA' },
    ],
  },
  {
    id: 'enterprise',
    audience: 'For legal, finance & IT orgs',
    name: 'Enterprise & API',
    monthlyPrice: '$49',
    annualPrice: '$39',
    monthlyCadence: 'per seat / month, billed monthly',
    annualCadence: 'per seat / month, billed annually',
    cta: 'Contact Enterprise Sales',
    highlighted: false,
    limits: [
      { label: 'REST Conversion API (/api/convert)', value: '100k calls / mo' },
      { label: 'Zero-retention HIPAA / SOC2 BAA', value: 'Included' },
      { label: 'Files per batch', value: 'Unlimited + Automated CLI' },
      { label: 'Max file size', value: '5 GB per file' },
      { label: 'SSO & SAML team seats', value: 'Unlimited teams' },
      { label: 'Dedicated Gotenberg workers', value: '99.95% Uptime SLA' },
    ],
  },
];

export const PRICING_COMPARISON_ROWS = [
  { feature: 'All 28 Organize, Convert & Edit Tools', free: 'Included', pro: 'Included', enterprise: 'Included' },
  { feature: 'Client-Side Browser Processing', free: '100% Local', pro: '100% Local', enterprise: 'Local + Private VPC' },
  { feature: 'Files per Batch Operation', free: '5 files', pro: 'Unlimited', enterprise: 'Unlimited' },
  { feature: 'Maximum File Size', free: '50 MB', pro: '2 GB', enterprise: '5 GB' },
  { feature: 'Tesseract OCR Page Limit', free: '10 pages / job', pro: 'Unlimited', enterprise: 'Unlimited + Priority' },
  { feature: 'Server-Side Office & HTML Retention', free: 'Purged <= 1 hr', pro: 'Purged immediately', enterprise: 'Zero-retention BAA' },
  { feature: 'Forced Watermarks or Trial Stamps', free: 'Never added', pro: 'Never added', enterprise: 'Never added' },
  { feature: 'REST API & Gotenberg Worker Access', free: 'Web UI only', pro: '2,500 calls / mo', enterprise: '100,000+ calls / mo' },
  { feature: 'Support Response SLA', free: '< 24 hours', pro: '< 4 business hours', enterprise: '1 hr Dedicated' },
];

export const PRICING_FAQS: StaticFaqItem[] = [
  {
    question: 'Do I need to create an account or enter a credit card for GiantPDF Free?',
    answer:
      'No. All 28 core PDF utilities work immediately in your browser without registration, subscriptions, or watermarks on your exported documents.',
  },
  {
    question: 'Can I switch between Monthly and Annual Pro billing or cancel anytime?',
    answer:
      'Yes. You can cancel or change your billing interval from your workspace billing link at any time with zero cancellation fees. Annual plans save 25% compared to monthly billing.',
  },
  {
    question: 'Does GiantPDF Pro change how document privacy works?',
    answer:
      'Client-side tools continue executing 100% in your local browser memory. For heavy Office-to-PDF or bulk API jobs on Pro and Enterprise, payloads run on isolated volatile workers with immediate post-download purging.',
  },
  {
    question: 'How does Enterprise API and Gotenberg worker licensing work?',
    answer:
      'Enterprise plans include dedicated REST endpoints under /api/convert, SAML/SSO seat management, custom throughput quotas, and signed Data Processing Agreements (DPA/BAA).',
  },
];

export const PRIVACY_FAQS: StaticFaqItem[] = [
  {
    question: 'Are my PDFs uploaded to GiantPDF servers when I use Merge, Split, Compress, or Rotate?',
    answer:
      'No. Core tools built with pdf-lib and pdfjs-dist process every byte strictly inside your browser memory. Your documents never touch external storage.',
  },
  {
    question: 'How long are files kept when using server-side Office or HTML conversion endpoints?',
    answer:
      'Temporary payloads sent to /api/convert endpoints are encrypted via TLS 1.3, processed in volatile RAM buffers, and purged immediately upon response or within a strict maximum of 60 minutes.',
  },
  {
    question: 'Does GiantPDF train AI models or scan document contents for advertising?',
    answer:
      'Never. We maintain a zero-inspection policy: GiantPDF does not read, index, mine, sell, or train models on any user document.',
  },
  {
    question: 'How can I submit a GDPR or CCPA data deletion request?',
    answer:
      'Because documents are not retained, no file archive exists to delete. For any voluntary support ticket submitted via /contact, email privacy@giantpdf.com for immediate export or erasure.',
  },
];
