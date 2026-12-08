export type ToolCategory =
  | 'Organize PDF'
  | 'Optimize PDF'
  | 'Convert TO PDF'
  | 'Convert FROM PDF'
  | 'Edit & Security PDF';

export interface ToolFaqItem {
  question: string;
  answer: string;
}

export interface ToolStepItem {
  title: string;
  description: string;
}

export interface ToolFeatureItem {
  title: string;
  description: string;
}

export interface PdfToolDefinition {
  slug: string;
  name: string;
  shortDesc: string;
  category: ToolCategory;
  accent: 'royal' | 'coral';
  iconName: string;
  accept: string;
  multiple: boolean;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  heroLead: string;
  actionLabel: string;
  steps: [ToolStepItem, ToolStepItem, ToolStepItem];
  features: [
    ToolFeatureItem,
    ToolFeatureItem,
    ToolFeatureItem,
    ToolFeatureItem,
    ToolFeatureItem,
    ToolFeatureItem
  ];
  faqs: ToolFaqItem[];
  relatedSlugs: string[];
}

export const TOOL_CATEGORIES: ToolCategory[] = [
  'Organize PDF',
  'Optimize PDF',
  'Convert TO PDF',
  'Convert FROM PDF',
  'Edit & Security PDF',
];

interface RawToolSeed {
  slug: string;
  name: string;
  shortDesc: string;
  category: ToolCategory;
  accent: 'royal' | 'coral';
  iconName: string;
  accept: string;
  multiple: boolean;
  h1: string;
  heroLead: string;
  actionLabel: string;
  step2: string;
  step3: string;
  customFaqs: ToolFaqItem[];
  relatedSlugs: string[];
}

const RAW_SEEDS: RawToolSeed[] = [
  // 1. Organize PDF
  {
    slug: 'merge-pdf',
    name: 'Merge PDF',
    shortDesc: 'Combine multiple PDFs and reorder pages in seconds.',
    category: 'Organize PDF',
    accent: 'coral',
    iconName: 'Layers',
    accept: '.pdf,application/pdf',
    multiple: true,
    h1: 'Merge PDF Files Online – Fast & Free',
    heroLead: 'Combine contracts, reports, and invoices into one clean PDF document with visual page sorting.',
    actionLabel: 'Merge PDF',
    step2: 'Drag thumbnails into your preferred sequence or rotate individual pages before combining.',
    step3: 'Click Merge PDF and download your unified document immediately with zero quality loss.',
    customFaqs: [
      {
        question: 'Is it safe to merge confidential PDFs on GiantPDF?',
        answer: 'Yes. GiantPDF processes your PDF files directly inside your browser using local WebAssembly and JavaScript memory, so sensitive contracts never need to stay on external servers.',
      },
      {
        question: 'Does merging PDFs reduce document or image quality?',
        answer: 'No. Page streams, embedded fonts, and vector graphics are copied losslessly into the merged PDF container without re-sampling.',
      },
      {
        question: 'How many PDF files can I combine at once?',
        answer: 'You can queue dozens of PDF files in a single merge session and reorder individual pages across files before exporting.',
      },
      {
        question: 'Can I reorder pages from different PDFs before merging?',
        answer: 'Yes. Once uploaded, every page renders as a thumbnail so you can move pages up, down, or rotate them prior to generating the output file.',
      },
      {
        question: 'Will hyperlinks and bookmarks stay intact after merging?',
        answer: 'Internal page geometry, vector text, and standard annotations remain crisp and selectable inside the combined output PDF.',
      },
    ],
    relatedSlugs: ['split-pdf', 'organize-pdf', 'compress-pdf', 'remove-pages', 'extract-pages', 'add-page-numbers'],
  },
  {
    slug: 'split-pdf',
    name: 'Split PDF',
    shortDesc: 'Extract specific page ranges or split every page into separate PDFs.',
    category: 'Organize PDF',
    accent: 'coral',
    iconName: 'Scissors',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Split PDF Pages Online – Extract Ranges Instantly',
    heroLead: 'Separate a multi-page PDF into custom page ranges or individual single-page PDF files.',
    actionLabel: 'Split PDF',
    step2: 'Choose custom page ranges (such as 1-3, 5) or select Split Every Page for a ZIP bundle.',
    step3: 'Click Split PDF to download your extracted PDF or ZIP archive in milliseconds.',
    customFaqs: [
      {
        question: 'How do I split every page of a PDF into separate files?',
        answer: 'Select the "Split Every Page" mode in the workspace. GiantPDF exports each page as a numbered PDF packaged inside a single convenient ZIP file.',
      },
      {
        question: 'Can I extract non-consecutive pages like 1-3 and 8?',
        answer: 'Yes. Enter comma-separated ranges such as 1-3, 8, 10-12 and GiantPDF validates the range against your document length automatically.',
      },
      {
        question: 'Does splitting a PDF alter fonts or formatting?',
        answer: 'No. Splitting copies the exact page objects and embedded font subsets into the new PDF files.',
      },
      {
        question: 'Is there a page limit for splitting PDFs?',
        answer: 'Standard documents up to several hundred pages split smoothly right inside your browser memory.',
      },
      {
        question: 'Can I preview thumbnails before deciding which pages to split?',
        answer: 'Yes. Every page displays a live thumbnail with its page number so you never guess range boundaries.',
      },
    ],
    relatedSlugs: ['merge-pdf', 'extract-pages', 'remove-pages', 'organize-pdf', 'compress-pdf', 'pdf-to-jpg'],
  },
  {
    slug: 'remove-pages',
    name: 'Remove Pages',
    shortDesc: 'Delete unwanted pages visually via thumbnails.',
    category: 'Organize PDF',
    accent: 'coral',
    iconName: 'Trash2',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Remove Pages from PDF Online – Visual Page Deleter',
    heroLead: 'Click any blank, duplicate, or outdated page thumbnail to strip it cleanly from your PDF.',
    actionLabel: 'Remove Selected Pages',
    step2: 'Click the page thumbnails you want to remove—highlighted cards will be excluded from export.',
    step3: 'Click Remove Selected Pages to download a clean, trimmed PDF document.',
    customFaqs: [
      {
        question: 'How do I delete blank pages from a scanned PDF?',
        answer: 'Upload your PDF, inspect the visual page thumbnails, click each blank page to mark it for removal, and export the remaining pages.',
      },
      {
        question: 'Will my original PDF file be modified?',
        answer: 'Never. GiantPDF creates a brand-new trimmed PDF download while leaving your original source file untouched on your device.',
      },
      {
        question: 'Can I remove multiple non-adjacent pages at once?',
        answer: 'Yes. Select as many individual pages as needed across the document before clicking Remove Selected Pages.',
      },
      {
        question: 'What happens to page numbering after deleting pages?',
        answer: 'Viewer page indices automatically re-sequence cleanly; if you need printed footer numbers updated, run Add Page Numbers afterward.',
      },
      {
        question: 'Are deleted pages permanently gone from the output file?',
        answer: 'Yes. Removed pages are completely omitted when constructing the new PDF structure.',
      },
    ],
    relatedSlugs: ['extract-pages', 'split-pdf', 'organize-pdf', 'merge-pdf', 'compress-pdf', 'redact-pdf'],
  },
  {
    slug: 'extract-pages',
    name: 'Extract Pages',
    shortDesc: 'Save selected pages as a brand-new PDF document.',
    category: 'Organize PDF',
    accent: 'royal',
    iconName: 'FileOutput',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Extract PDF Pages Online – Save Selected Pages',
    heroLead: 'Pick only the pages you need from large manuals or reports and export them as a new PDF.',
    actionLabel: 'Extract Pages',
    step2: 'Click the specific page thumbnails you want to keep in your new PDF document.',
    step3: 'Click Extract Pages and download a focused PDF containing only your chosen pages.',
    customFaqs: [
      {
        question: 'What is the difference between Extract Pages and Split PDF?',
        answer: 'Extract Pages lets you visually click individual thumbnails to bundle into a new PDF, while Split PDF supports typed range syntax and splitting every page into a ZIP.',
      },
      {
        question: 'Does extracting pages preserve original resolution?',
        answer: 'Yes. Extracted pages retain full original vector typography, embedded graphics, and page dimensions.',
      },
      {
        question: 'Can I extract a single signature page from a 50-page contract?',
        answer: 'Yes. Select just that single thumbnail and export it as a standalone 1-page PDF in under a second.',
      },
      {
        question: 'Is my document uploaded to a cloud storage bucket?',
        answer: 'No. Page selection and extraction execute locally inside your browser session.',
      },
      {
        question: 'Can I extract pages on iPhone, Android, or Mac?',
        answer: 'Yes. GiantPDF works on all modern desktop and mobile browsers without installing software.',
      },
    ],
    relatedSlugs: ['split-pdf', 'remove-pages', 'merge-pdf', 'organize-pdf', 'sign-pdf', 'compress-pdf'],
  },
  {
    slug: 'organize-pdf',
    name: 'Organize PDF',
    shortDesc: 'Sort, rotate, and delete pages in one unified workspace.',
    category: 'Organize PDF',
    accent: 'royal',
    iconName: 'LayoutGrid',
    accept: '.pdf,application/pdf',
    multiple: true,
    h1: 'Organize PDF Pages Online – Reorder, Rotate & Delete',
    heroLead: 'Take complete control of page order, orientation, and cleanup in one visual grid.',
    actionLabel: 'Save Organized PDF',
    step2: 'Move pages left or right, rotate sideways scans 90°, or delete unwanted pages.',
    step3: 'Click Save Organized PDF to export your perfectly structured document.',
    customFaqs: [
      {
        question: 'Can I both rotate and reorder pages in Organize PDF?',
        answer: 'Yes. Every page card includes quick controls to move earlier/later, rotate 90 degrees, or remove the page before saving.',
      },
      {
        question: 'Can I upload multiple PDFs into Organize PDF?',
        answer: 'Yes. You can add multiple PDF documents and arrange pages across all uploaded files in one unified grid.',
      },
      {
        question: 'Does Organize PDF preserve vector sharpness?',
        answer: 'Yes. Reordering and rotation modify page references and rotation matrices without rasterizing text.',
      },
      {
        question: 'How fast does page reorganization run?',
        answer: 'Because page assembly runs locally via pdf-lib, even 50-page documents export almost instantaneously.',
      },
      {
        question: 'Can I undo a page deletion before exporting?',
        answer: 'Yes. Resetting or re-adding pages keeps your source file safe until you export the final PDF.',
      },
    ],
    relatedSlugs: ['merge-pdf', 'rotate-pdf', 'remove-pages', 'split-pdf', 'add-page-numbers', 'compress-pdf'],
  },

  // 2. Optimize PDF
  {
    slug: 'compress-pdf',
    name: 'Compress PDF',
    shortDesc: 'Reduce PDF file size with Extreme, Recommended, or Less Compression.',
    category: 'Optimize PDF',
    accent: 'coral',
    iconName: 'Minimize2',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Compress PDF Online – Reduce File Size Without Losing Quality',
    heroLead: 'Shrink bulky PDF attachments for email, portals, and fast web downloads with 3 precision presets.',
    actionLabel: 'Compress PDF',
    step2: 'Select Extreme, Recommended, or Less Compression depending on your target file size and clarity.',
    step3: 'Click Compress PDF and review the exact KB saved before downloading your optimized file.',
    customFaqs: [
      {
        question: 'Which PDF compression level should I choose?',
        answer: 'Recommended Compression (130 DPI) delivers the best balance for everyday business documents. Choose Extreme for strict email upload limits or Less for print-ready clarity.',
      },
      {
        question: 'How much smaller will my PDF become?',
        answer: 'Image-heavy scans typically shrink by 50% to 80%, while compact text-only PDFs are rebuilt with object streams for lean structure.',
      },
      {
        question: 'Does GiantPDF show exact before-and-after file sizes?',
        answer: 'Yes. After compression finishes, you see the original size, compressed size, and exact percentage reduction.',
      },
      {
        question: 'Is Compress PDF free with no watermark added?',
        answer: 'Yes. GiantPDF never stamps watermarks onto compressed documents.',
      },
      {
        question: 'Are my files kept private during compression?',
        answer: 'Yes. Compression runs locally inside your browser using canvas resampling and pdf-lib object stream packing.',
      },
    ],
    relatedSlugs: ['merge-pdf', 'repair-pdf', 'ocr-pdf', 'pdf-to-jpg', 'jpg-to-pdf', 'pdf-to-pdfa'],
  },
  {
    slug: 'repair-pdf',
    name: 'Repair PDF',
    shortDesc: 'Recover pages and rebuild structure from damaged PDFs.',
    category: 'Optimize PDF',
    accent: 'royal',
    iconName: 'Wrench',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Repair Corrupted PDF Online – Recover Damaged Documents',
    heroLead: 'Rebuild broken cross-reference tables and recover readable pages from corrupted PDF files.',
    actionLabel: 'Repair PDF',
    step2: 'GiantPDF parses your document with tolerant object recovery and inspects intact page streams.',
    step3: 'Click Repair PDF to export a freshly structured, standards-compliant PDF file.',
    customFaqs: [
      {
        question: 'What kinds of PDF corruption can Repair PDF fix?',
        answer: 'It repairs malformed cross-reference (xref) tables, missing EOF markers, broken metadata headers, and partial stream wrappers.',
      },
      {
        question: 'Will repairing a PDF recover all pages?',
        answer: 'All intact page dictionaries and embedded resources are copied into a brand-new clean PDF container.',
      },
      {
        question: 'Why do PDFs become corrupted?',
        answer: 'Interrupted downloads, faulty email attachments, or incomplete scanner writes often leave PDF xref tables out of sync.',
      },
      {
        question: 'Does Repair PDF work on password-protected files?',
        answer: 'If owner restrictions block editing, Repair PDF ignores non-encrypting flags; encrypted files should first be opened with Unlock PDF.',
      },
      {
        question: 'Is there any risk to my original file?',
        answer: 'No. Your source file is read-only and never overwritten.',
      },
    ],
    relatedSlugs: ['compress-pdf', 'ocr-pdf', 'pdf-to-pdfa', 'unlock-pdf', 'organize-pdf', 'merge-pdf'],
  },
  {
    slug: 'ocr-pdf',
    name: 'OCR PDF',
    shortDesc: 'Make scanned PDFs searchable and extract selectable text.',
    category: 'Optimize PDF',
    accent: 'royal',
    iconName: 'ScanText',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'OCR PDF Online – Convert Scanned PDFs to Searchable Text',
    heroLead: 'Run browser-based optical character recognition to turn flat scans into searchable, copyable PDFs.',
    actionLabel: 'Run OCR on PDF',
    step2: 'Choose the primary document language and let Tesseract OCR analyze each scanned page.',
    step3: 'Download your searchable PDF with an embedded text layer and copy extracted text directly.',
    customFaqs: [
      {
        question: 'How does GiantPDF OCR work without uploading my scans?',
        answer: 'GiantPDF runs Tesseract.js WebAssembly directly inside your browser, recognizing characters locally on your CPU.',
      },
      {
        question: 'Which languages are supported for OCR PDF?',
        answer: 'You can select English, Spanish, French, German, Portuguese, or Italian prior to running optical recognition.',
      },
      {
        question: 'Can I copy and search text in the output PDF?',
        answer: 'Yes. Recognized lines are embedded as an invisible searchable text layer aligned to each page, and also displayed for instant copy-paste.',
      },
      {
        question: 'Does OCR work on multi-page scanned contracts?',
        answer: 'Yes. Each page is rendered at high resolution, recognized sequentially with live progress tracking, and reassembled into one PDF.',
      },
      {
        question: 'How can I improve OCR accuracy on blurry scans?',
        answer: 'Ensure scanned pages are rotated upright using Rotate PDF first for crisp horizontal text recognition.',
      },
    ],
    relatedSlugs: ['rotate-pdf', 'compress-pdf', 'pdf-to-word', 'pdf-to-excel', 'repair-pdf', 'pdf-to-pdfa'],
  },

  // 3. Convert TO PDF
  {
    slug: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortDesc: 'Convert JPG, PNG, and WEBP images to PDF with margin & orientation controls.',
    category: 'Convert TO PDF',
    accent: 'coral',
    iconName: 'ImagePlus',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    multiple: true,
    h1: 'JPG to PDF Converter Online – Images to PDF Free',
    heroLead: 'Combine photos, receipts, and PNG screenshots into a properly sized A4 or Letter PDF.',
    actionLabel: 'Convert Images to PDF',
    step2: 'Pick page size (A4, US Letter, or Fit Image), orientation, and page margins.',
    step3: 'Click Convert Images to PDF to download your polished multi-page PDF.',
    customFaqs: [
      {
        question: 'Which image formats can I convert to PDF?',
        answer: 'GiantPDF accepts JPG, JPEG, PNG, and WEBP images and can mix multiple formats inside a single PDF.',
      },
      {
        question: 'Can I control margins and portrait vs. landscape layout?',
        answer: 'Yes. Choose Portrait or Landscape orientation, A4 or US Letter paper size, and Small, Normal, or Zero margins.',
      },
      {
        question: 'Will my photos be stretched or distorted?',
        answer: 'Never. GiantPDF computes exact aspect-ratio scaling so every image fits proportionally inside your selected page margins.',
      },
      {
        question: 'Can I combine multiple receipt photos into one expense PDF?',
        answer: 'Yes. Upload as many images as needed and reorder them before exporting a single PDF.',
      },
      {
        question: 'Does JPG to PDF work offline-first in the browser?',
        answer: 'Yes. Image decoding and PDF embedding happen locally in browser memory.',
      },
    ],
    relatedSlugs: ['pdf-to-jpg', 'merge-pdf', 'compress-pdf', 'rotate-pdf', 'watermark-pdf', 'sign-pdf'],
  },
  {
    slug: 'word-to-pdf',
    name: 'WORD to PDF',
    shortDesc: 'Convert DOC and DOCX documents into universal PDFs.',
    category: 'Convert TO PDF',
    accent: 'royal',
    iconName: 'FileText',
    accept: '.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    multiple: false,
    h1: 'Word to PDF Converter – Turn DOCX into Clean PDF',
    heroLead: 'Convert Microsoft Word DOCX documents into reliable, universally readable PDF files.',
    actionLabel: 'Convert Word to PDF',
    step2: 'Review the detected document structure and confirm conversion pipeline options.',
    step3: 'Click Convert Word to PDF and download your formatted PDF immediately.',
    customFaqs: [
      {
        question: 'Does Word to PDF support modern .docx files?',
        answer: 'Yes. GiantPDF parses OOXML .docx paragraphs cleanly and also exposes a dedicated /api/convert/word-to-pdf worker endpoint for enterprise LibreOffice pipelines.',
      },
      {
        question: 'Why convert Word files to PDF before sending?',
        answer: 'PDF locks layout and typography across Windows, macOS, and mobile viewers so recipients never see shifted line breaks.',
      },
      {
        question: 'Are my Word documents stored after conversion?',
        answer: 'No. Temporary conversion buffers are cleared immediately after your response completes.',
      },
      {
        question: 'Can I merge the converted PDF with other PDFs right away?',
        answer: 'Yes. Download your PDF and drop it straight into Merge PDF or Sign PDF.',
      },
      {
        question: 'Can I convert resumes and cover letters safely?',
        answer: 'Yes. All formatting and paragraph text are converted cleanly with crisp standard typography.',
      },
    ],
    relatedSlugs: ['pdf-to-word', 'excel-to-pdf', 'powerpoint-to-pdf', 'merge-pdf', 'protect-pdf', 'sign-pdf'],
  },
  {
    slug: 'powerpoint-to-pdf',
    name: 'POWERPOINT to PDF',
    shortDesc: 'Convert PPT and PPTX slide decks to crisp PDF handouts.',
    category: 'Convert TO PDF',
    accent: 'coral',
    iconName: 'Presentation',
    accept: '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    multiple: false,
    h1: 'PowerPoint to PDF Converter – PPTX Slides to PDF',
    heroLead: 'Turn PowerPoint presentations into lightweight, shareable PDF slide handouts.',
    actionLabel: 'Convert PowerPoint to PDF',
    step2: 'Confirm your uploaded PPT/PPTX deck in the workspace queue.',
    step3: 'Click Convert PowerPoint to PDF to generate a portable PDF copy of your slides.',
    customFaqs: [
      {
        question: 'Does PowerPoint to PDF support .pptx slide decks?',
        answer: 'Yes. GiantPDF extracts slide text and structure from .pptx OOXML archives and supports Gotenberg/LibreOffice server rendering.',
      },
      {
        question: 'Why share a presentation as PDF instead of PPTX?',
        answer: 'PDF files open reliably on phones and browsers without missing fonts, accidental edits, or huge media file sizes.',
      },
      {
        question: 'Can I compress the resulting PDF afterward?',
        answer: 'Yes. Run your exported presentation through Compress PDF to reduce size for email distribution.',
      },
      {
        question: 'Can I add a Confidential watermark to my pitch deck PDF?',
        answer: 'Yes. Use Add Watermark right after conversion to stamp investor or client watermarks across every slide.',
      },
      {
        question: 'Is PowerPoint to PDF free to use?',
        answer: 'Yes. Core conversions are free with no account signup required.',
      },
    ],
    relatedSlugs: ['pdf-to-powerpoint', 'word-to-pdf', 'excel-to-pdf', 'compress-pdf', 'watermark-pdf', 'protect-pdf'],
  },
  {
    slug: 'excel-to-pdf',
    name: 'EXCEL to PDF',
    shortDesc: 'Convert XLS, XLSX, and CSV spreadsheets to PDF tables.',
    category: 'Convert TO PDF',
    accent: 'royal',
    iconName: 'Table',
    accept: '.xls,.xlsx,.csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv',
    multiple: false,
    h1: 'Excel to PDF Converter – Spreadsheets to Clean PDF',
    heroLead: 'Transform XLSX workbooks and CSV financial sheets into locked, print-ready PDF tables.',
    actionLabel: 'Convert Excel to PDF',
    step2: 'Verify your uploaded spreadsheet file and table parsing readiness.',
    step3: 'Click Convert Excel to PDF to download your neatly paginated PDF.',
    customFaqs: [
      {
        question: 'Which spreadsheet formats work with Excel to PDF?',
        answer: 'GiantPDF supports .xlsx, .xls, and .csv files for instant PDF conversion.',
      },
      {
        question: 'Why convert spreadsheets to PDF before sharing?',
        answer: 'PDF prevents accidental formula changes and guarantees your financial figures render consistently on every screen.',
      },
      {
        question: 'Does GiantPDF preserve numeric values accurately?',
        answer: 'Yes. Cell text and numeric values are extracted accurately into clean, readable PDF rows.',
      },
      {
        question: 'Can I add page numbers to multi-page ledger PDFs?',
        answer: 'Yes. Use Add Page Numbers after exporting to number every financial schedule page.',
      },
      {
        question: 'Are financial spreadsheets transmitted safely?',
        answer: 'Yes. Client-side OOXML parsing keeps data local, and server worker routes operate over encrypted TLS with zero retention.',
      },
    ],
    relatedSlugs: ['pdf-to-excel', 'word-to-pdf', 'powerpoint-to-pdf', 'add-page-numbers', 'protect-pdf', 'merge-pdf'],
  },
  {
    slug: 'html-to-pdf',
    name: 'HTML to PDF',
    shortDesc: 'Convert webpages or raw HTML markup directly into PDF.',
    category: 'Convert TO PDF',
    accent: 'coral',
    iconName: 'Code2',
    accept: '.html,.htm,text/html',
    multiple: false,
    h1: 'HTML to PDF Converter – Webpages & Markup to PDF',
    heroLead: 'Upload an HTML file or paste raw HTML code to generate a clean multi-page PDF document.',
    actionLabel: 'Convert HTML to PDF',
    step2: 'Upload an .html file or paste your HTML markup directly into the live code editor.',
    step3: 'Click Convert HTML to PDF to export your structured PDF document.',
    customFaqs: [
      {
        question: 'Can I paste raw HTML code instead of uploading a file?',
        answer: 'Yes. Switch to the HTML code editor tab, paste your markup or template, and click Convert HTML to PDF.',
      },
      {
        question: 'Are HTML entities and script tags cleaned up safely?',
        answer: 'Yes. GiantPDF strips unsafe script blocks and decodes HTML entities into crisp readable PDF paragraphs.',
      },
      {
        question: 'What page size does HTML to PDF use?',
        answer: 'Output pages use standard A4 dimensions (595 × 842 pt) with automatic multi-page text pagination.',
      },
      {
        question: 'Can developers automate HTML to PDF via API?',
        answer: 'Yes. GiantPDF includes an /api/convert/html-to-pdf endpoint structure designed for headless rendering workers.',
      },
      {
        question: 'Is HTML to PDF free with unlimited runs?',
        answer: 'Yes, browser-based HTML conversion runs locally at zero cost.',
      },
    ],
    relatedSlugs: ['word-to-pdf', 'pdf-to-pdfa', 'merge-pdf', 'compress-pdf', 'watermark-pdf', 'add-page-numbers'],
  },

  // 4. Convert FROM PDF
  {
    slug: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortDesc: 'Export every PDF page as crisp high-resolution JPG images.',
    category: 'Convert FROM PDF',
    accent: 'coral',
    iconName: 'Image',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'PDF to JPG Converter Online – High-Resolution Image Export',
    heroLead: 'Render every page of your PDF into sharp JPG images packaged in an instant ZIP download.',
    actionLabel: 'Convert PDF to JPG',
    step2: 'Pick standard (150 DPI) or high-resolution (250 DPI) rendering quality.',
    step3: 'Click Convert PDF to JPG to preview rendered images and download the full ZIP archive.',
    customFaqs: [
      {
        question: 'What resolution are the exported JPG images?',
        answer: 'Choose between Standard (150 DPI) for fast web sharing or High Resolution (250 DPI) for sharp presentations and print.',
      },
      {
        question: 'How do I download all converted JPG pages at once?',
        answer: 'GiantPDF bundles every rendered page (page-001.jpg, page-002.jpg, etc.) into a single ZIP file and displays previews right in the browser.',
      },
      {
        question: 'Does PDF to JPG support multi-page documents?',
        answer: 'Yes. Every page in your PDF is rendered sequentially via PDF.js canvas rendering.',
      },
      {
        question: 'Will transparent backgrounds become white in JPG?',
        answer: 'Yes. PDF pages render onto a crisp white canvas before JPEG encoding so dark text stays legible.',
      },
      {
        question: 'Can I convert JPGs back into a PDF later?',
        answer: 'Yes, using our JPG to PDF tool with custom margin and page size controls.',
      },
    ],
    relatedSlugs: ['jpg-to-pdf', 'split-pdf', 'compress-pdf', 'pdf-to-word', 'pdf-to-powerpoint', 'crop-pdf'],
  },
  {
    slug: 'pdf-to-word',
    name: 'PDF to WORD',
    shortDesc: 'Convert PDF documents into editable Microsoft Word (.docx) files.',
    category: 'Convert FROM PDF',
    accent: 'royal',
    iconName: 'FileType',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'PDF to Word Converter – Free Editable DOCX Export',
    heroLead: 'Extract paragraphs and structure from any PDF into an authentic, editable .docx Word file.',
    actionLabel: 'Convert PDF to Word',
    step2: 'GiantPDF parses text coordinates across every page to reconstruct readable lines and sections.',
    step3: 'Click Convert PDF to Word to download a genuine OOXML .docx document.',
    customFaqs: [
      {
        question: 'Does GiantPDF generate a real .docx Word file?',
        answer: 'Yes. GiantPDF builds a valid OpenXML .docx archive containing your extracted page headings and paragraphs ready for Microsoft Word or Google Docs.',
      },
      {
        question: 'What if my PDF is a flat scanned image?',
        answer: 'For scanned PDFs without embedded text, run OCR PDF first to recognize text, or use OCR before exporting to Word.',
      },
      {
        question: 'Are multi-page PDFs preserved in order?',
        answer: 'Yes. Each PDF page is clearly sectioned in sequence inside the generated Word document.',
      },
      {
        question: 'Can I preview extracted text before opening Word?',
        answer: 'Yes. The result panel displays an instant text preview alongside the .docx download button.',
      },
      {
        question: 'Is PDF to Word private?',
        answer: 'Yes. Text extraction and OOXML packaging execute entirely in your browser.',
      },
    ],
    relatedSlugs: ['word-to-pdf', 'ocr-pdf', 'pdf-to-excel', 'pdf-to-powerpoint', 'compare-pdf', 'edit-pdf'],
  },
  {
    slug: 'pdf-to-powerpoint',
    name: 'PDF to POWERPOINT',
    shortDesc: 'Turn PDF pages into editable PowerPoint (.pptx) slides.',
    category: 'Convert FROM PDF',
    accent: 'coral',
    iconName: 'MonitorPlay',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'PDF to PowerPoint Converter – PDF to Editable PPTX',
    heroLead: 'Transform PDF decks and handouts into editable Microsoft PowerPoint (.pptx) presentations.',
    actionLabel: 'Convert PDF to PowerPoint',
    step2: 'GiantPDF maps each PDF page to an individual slide inside an OOXML presentation deck.',
    step3: 'Click Convert PDF to PowerPoint to download your .pptx file ready for editing.',
    customFaqs: [
      {
        question: 'Does each PDF page become a separate PowerPoint slide?',
        answer: 'Yes. Every page in your uploaded PDF maps 1-to-1 to a slide inside the exported .pptx file.',
      },
      {
        question: 'Can I edit the slide text in PowerPoint or Google Slides?',
        answer: 'Yes. Extracted text runs are placed inside standard DrawingML text boxes so you can edit them directly.',
      },
      {
        question: 'How fast is PDF to PowerPoint conversion?',
        answer: 'Client-side OOXML assembly typically finishes in under 2 seconds.',
      },
      {
        question: 'Can I convert specific slides only?',
        answer: 'Use Split PDF or Extract Pages first if you only want a subset of slides converted.',
      },
      {
        question: 'Is any watermark added to the exported PPTX?',
        answer: 'No. Your PowerPoint presentation downloads completely clean.',
      },
    ],
    relatedSlugs: ['powerpoint-to-pdf', 'pdf-to-word', 'pdf-to-jpg', 'split-pdf', 'compress-pdf', 'merge-pdf'],
  },
  {
    slug: 'pdf-to-excel',
    name: 'PDF to EXCEL',
    shortDesc: 'Extract tabular data from PDFs into Excel (.xlsx) spreadsheets.',
    category: 'Convert FROM PDF',
    accent: 'royal',
    iconName: 'FileSpreadsheet',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'PDF to Excel Converter – Extract Tables to XLSX',
    heroLead: 'Pull rows, columns, and financial line items out of PDFs into a real .xlsx Excel workbook.',
    actionLabel: 'Convert PDF to Excel',
    step2: 'GiantPDF scans page lines and column spacing to map rows into spreadsheet cells.',
    step3: 'Click Convert PDF to Excel to download an editable .xlsx spreadsheet.',
    customFaqs: [
      {
        question: 'Does PDF to Excel create a genuine .xlsx spreadsheet?',
        answer: 'Yes. GiantPDF generates a valid OpenXML .xlsx workbook readable by Microsoft Excel, LibreOffice Calc, and Google Sheets.',
      },
      {
        question: 'How are table columns separated from PDF text?',
        answer: 'Line items separated by spacing, pipes, or tabs are split across spreadsheet columns with page numbers tracked in Column A.',
      },
      {
        question: 'Can I extract data from multi-page bank or invoice PDFs?',
        answer: 'Yes. All pages are parsed sequentially into one unified worksheet.',
      },
      {
        question: 'What if my PDF invoice is a scanned image?',
        answer: 'Run OCR PDF first so character recognition creates selectable text lines for Excel extraction.',
      },
      {
        question: 'Is sensitive financial data uploaded to third parties?',
        answer: 'No. Extraction happens locally inside your browser session.',
      },
    ],
    relatedSlugs: ['excel-to-pdf', 'pdf-to-word', 'ocr-pdf', 'extract-pages', 'compare-pdf', 'protect-pdf'],
  },
  {
    slug: 'pdf-to-pdfa',
    name: 'PDF to PDF/A',
    shortDesc: 'Convert documents into ISO-standardized long-term archival PDF/A.',
    category: 'Convert FROM PDF',
    accent: 'royal',
    iconName: 'Archive',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'PDF to PDF/A Converter – ISO Archival Format Online',
    heroLead: 'Prepare contracts, legal filings, and records for long-term compliance with PDF/A-2b metadata.',
    actionLabel: 'Convert to PDF/A',
    step2: 'GiantPDF strips non-archival stream compression and embeds ISO 19005 archival metadata.',
    step3: 'Click Convert to PDF/A and download your archival-grade PDF document.',
    customFaqs: [
      {
        question: 'What is PDF/A and why is it required for archiving?',
        answer: 'PDF/A (ISO 19005) is a standardized subset of PDF designed so documents render identically decades from now without external dependencies.',
      },
      {
        question: 'Which PDF/A standard does GiantPDF target?',
        answer: 'GiantPDF targets PDF/A-2b compatibility with standardized document metadata and explicit uncompressed object structure.',
      },
      {
        question: 'Do courts and government portals require PDF/A?',
        answer: 'Yes. Many legal e-filing systems, libraries, and enterprise compliance archives mandate PDF/A submissions.',
      },
      {
        question: 'Should I remove passwords before converting to PDF/A?',
        answer: 'Yes. ISO PDF/A prohibits document encryption—use Unlock PDF first if your file has a password.',
      },
      {
        question: 'Does PDF/A conversion change how pages look?',
        answer: 'No. Visual page layout and content remain unchanged.',
      },
    ],
    relatedSlugs: ['repair-pdf', 'ocr-pdf', 'unlock-pdf', 'compress-pdf', 'add-page-numbers', 'sign-pdf'],
  },

  // 5. Edit & Security PDF
  {
    slug: 'rotate-pdf',
    name: 'Rotate PDF',
    shortDesc: 'Rotate single or all PDF pages by 90°, 180°, or 270°.',
    category: 'Edit & Security PDF',
    accent: 'royal',
    iconName: 'RotateCw',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Rotate PDF Pages Online – Fix Sideways Scans Fast',
    heroLead: 'Rotate individual upside-down pages or turn the entire PDF 90° left or right in one click.',
    actionLabel: 'Apply Rotation',
    step2: 'Click rotate buttons on individual page thumbnails or use Rotate All Right / Left.',
    step3: 'Click Apply Rotation to save a permanently upright PDF file.',
    customFaqs: [
      {
        question: 'Can I rotate just one sideways page instead of the whole PDF?',
        answer: 'Yes. Every thumbnail has its own +90° rotate button so you can fix individual landscape pages without touching upright ones.',
      },
      {
        question: 'Is the rotation permanently saved in the downloaded PDF?',
        answer: 'Yes. GiantPDF updates each page dictionary rotation angle permanently so every viewer opens it upright.',
      },
      {
        question: 'Does rotating pages degrade text or image quality?',
        answer: 'Not at all. Rotation updates page orientation metadata losslessly without re-compressing content.',
      },
      {
        question: 'Can I rotate by 180° to fix upside-down scans?',
        answer: 'Yes. Click rotate twice (+180°) or use the quick 180° preset.',
      },
      {
        question: 'Can I also delete pages while rotating?',
        answer: 'For combined rotating, reordering, and deleting, check out Organize PDF as well.',
      },
    ],
    relatedSlugs: ['organize-pdf', 'crop-pdf', 'merge-pdf', 'ocr-pdf', 'compress-pdf', 'remove-pages'],
  },
  {
    slug: 'add-page-numbers',
    name: 'Add Page Numbers',
    shortDesc: 'Customize position, font size, format, and starting number.',
    category: 'Edit & Security PDF',
    accent: 'royal',
    iconName: 'Hash',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Add Page Numbers to PDF Online – Custom Footer & Header',
    heroLead: 'Insert clean, aligned page numbering into briefs, manuscripts, and compiled appendices.',
    actionLabel: 'Add Page Numbers',
    step2: 'Select page position, numbering style ("1" or "Page 1 of N"), font size, and starting index.',
    step3: 'Click Add Page Numbers and download your neatly numbered PDF.',
    customFaqs: [
      {
        question: 'Can I start page numbering at a number other than 1?',
        answer: 'Yes. Set any custom starting number (such as 5 or 101) to match multi-volume reports.',
      },
      {
        question: 'Where can page numbers be positioned?',
        answer: 'Choose bottom-center, bottom-right, bottom-left, top-center, or top-right placement.',
      },
      {
        question: 'Can I format numbers as "Page 1 of 10"?',
        answer: 'Yes. Toggle between clean numeric labels ("1") and full total-page format ("Page 1 of N").',
      },
      {
        question: 'Will page numbers overlap my existing text?',
        answer: 'Numbers are positioned neatly within standard 24–32pt header/footer margins.',
      },
      {
        question: 'Can I number a merged PDF right after combining files?',
        answer: 'Yes. Merge your documents in Merge PDF, then stamp continuous numbering here.',
      },
    ],
    relatedSlugs: ['merge-pdf', 'watermark-pdf', 'edit-pdf', 'organize-pdf', 'pdf-to-pdfa', 'protect-pdf'],
  },
  {
    slug: 'watermark-pdf',
    name: 'Add Watermark',
    shortDesc: 'Stamp custom text over PDFs with opacity & rotation controls.',
    category: 'Edit & Security PDF',
    accent: 'coral',
    iconName: 'Stamp',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Watermark PDF Online – Stamp Confidential Text on Pages',
    heroLead: 'Protect drafts and intellectual property with customizable diagonal or centered text watermarks.',
    actionLabel: 'Apply Watermark',
    step2: 'Enter watermark text (e.g. CONFIDENTIAL or DRAFT), pick color, opacity, font size, and rotation.',
    step3: 'Click Apply Watermark to stamp every page cleanly and download.',
    customFaqs: [
      {
        question: 'Can I adjust watermark transparency so underlying text stays readable?',
        answer: 'Yes. Use the opacity slider from 10% subtle ghosting up to 90% bold stamping.',
      },
      {
        question: 'Can I rotate the watermark diagonally across the page?',
        answer: 'Yes. Set any angle such as -45° or 45° for classic diagonal watermarks, or 0° for horizontal stamps.',
      },
      {
        question: 'What colors are available for text watermarks?',
        answer: 'Choose Royal Blue, Coral Red, Charcoal Slate, or enter any custom hex color.',
      },
      {
        question: 'Is the watermark applied to every page in the PDF?',
        answer: 'Yes. All pages receive consistent centered placement automatically.',
      },
      {
        question: 'Does GiantPDF add its own branding watermark?',
        answer: 'Never. Only your chosen watermark text appears on the PDF.',
      },
    ],
    relatedSlugs: ['protect-pdf', 'add-page-numbers', 'sign-pdf', 'redact-pdf', 'edit-pdf', 'merge-pdf'],
  },
  {
    slug: 'crop-pdf',
    name: 'Crop PDF',
    shortDesc: 'Trim excess white margins or scanner borders cleanly.',
    category: 'Edit & Security PDF',
    accent: 'royal',
    iconName: 'Crop',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Crop PDF Online – Trim Page Margins & Borders',
    heroLead: 'Remove oversized printer margins, header clutter, or dark scanner edges across your PDF.',
    actionLabel: 'Crop PDF Pages',
    step2: 'Adjust Top, Right, Bottom, and Left trim values in points while previewing the crop frame.',
    step3: 'Click Crop PDF Pages to update page MediaBox and CropBox bounds.',
    customFaqs: [
      {
        question: 'How does Crop PDF trim page dimensions?',
        answer: 'GiantPDF updates both the PDF CropBox and MediaBox so every PDF reader and printer respects the tighter page bounds.',
      },
      {
        question: 'Can I preview the crop margins on my document before saving?',
        answer: 'Yes. The workspace displays Page 1 with a live visual trim overlay reflecting your margin sliders.',
      },
      {
        question: 'Does cropping reduce resolution?',
        answer: 'No. Vector content and embedded images inside the kept region stay at full native resolution.',
      },
      {
        question: 'Can I set asymmetric margins (e.g. trim only the top header)?',
        answer: 'Yes. Top, Right, Bottom, and Left margin sliders are controlled independently.',
      },
      {
        question: 'Is there a safety floor so pages cannot accidentally crop to zero?',
        answer: 'Yes. GiantPDF enforces a minimum 72pt (1-inch) kept box to prevent unreadable exports.',
      },
    ],
    relatedSlugs: ['rotate-pdf', 'edit-pdf', 'compress-pdf', 'remove-pages', 'pdf-to-jpg', 'organize-pdf'],
  },
  {
    slug: 'edit-pdf',
    name: 'Edit PDF',
    shortDesc: 'Add text annotations and yellow highlights directly on PDF pages.',
    category: 'Edit & Security PDF',
    accent: 'coral',
    iconName: 'PenTool',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Edit PDF Online – Add Text & Highlights Directly',
    heroLead: 'Click anywhere on your PDF page preview to place crisp text notes or highlight key clauses.',
    actionLabel: 'Save Edited PDF',
    step2: 'Select Text or Highlight tool, type your note, and click directly on the page preview to place it.',
    step3: 'Click Save Edited PDF to embed your annotations permanently into the PDF.',
    customFaqs: [
      {
        question: 'How do I add text onto an existing PDF form?',
        answer: 'Choose the Text mode, enter the text you want to insert, and click on the exact line in the page preview where it belongs.',
      },
      {
        question: 'Can I highlight important paragraphs?',
        answer: 'Yes. Switch to Highlight mode and click on any region to place a translucent highlight bar.',
      },
      {
        question: 'Can I edit annotations across multiple pages?',
        answer: 'Yes. Switch between pages in the page selector, place annotations on any page, and save once.',
      },
      {
        question: 'Can I undo an annotation before saving?',
        answer: 'Yes. Use the annotation list or Clear button to remove individual placements prior to exporting.',
      },
      {
        question: 'Are edits flattened cleanly for all PDF readers?',
        answer: 'Yes. Text and highlight layers are written directly into the PDF page content stream.',
      },
    ],
    relatedSlugs: ['sign-pdf', 'redact-pdf', 'watermark-pdf', 'add-page-numbers', 'crop-pdf', 'protect-pdf'],
  },
  {
    slug: 'unlock-pdf',
    name: 'Unlock PDF',
    shortDesc: 'Remove password restrictions and permission locks from PDFs.',
    category: 'Edit & Security PDF',
    accent: 'royal',
    iconName: 'Unlock',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Unlock PDF Online – Remove PDF Restrictions Fast',
    heroLead: 'Strip editing, printing, and copy restrictions from authorized PDF files in seconds.',
    actionLabel: 'Unlock PDF',
    step2: 'Enter the document password if required to authorize decryption.',
    step3: 'Click Unlock PDF to generate an unrestricted, clean PDF copy.',
    customFaqs: [
      {
        question: 'When should I use Unlock PDF?',
        answer: 'Use Unlock PDF when you own or are authorized to edit a PDF whose print, copy, or merge permissions are locked.',
      },
      {
        question: 'Do I need to enter a password?',
        answer: 'For user-password protected files, enter the password; for owner-locked files, GiantPDF strips restriction dictionaries cleanly.',
      },
      {
        question: 'Will unlocking affect my page layout?',
        answer: 'No. Content streams and fonts remain completely identical.',
      },
      {
        question: 'Can I merge an unlocked PDF afterward?',
        answer: 'Yes. Once unlocked, the document works smoothly with Merge PDF, Split PDF, and PDF/A.',
      },
      {
        question: 'Are passwords ever logged or stored?',
        answer: 'Never. Password input stays solely in volatile browser memory.',
      },
    ],
    relatedSlugs: ['protect-pdf', 'pdf-to-pdfa', 'repair-pdf', 'merge-pdf', 'sign-pdf', 'redact-pdf'],
  },
  {
    slug: 'protect-pdf',
    name: 'Protect PDF',
    shortDesc: 'Apply AES-256 security policy & password protection to PDFs.',
    category: 'Edit & Security PDF',
    accent: 'coral',
    iconName: 'Lock',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Protect PDF with Password – Secure Confidential Files',
    heroLead: 'Lock sensitive contracts, tax returns, and HR records with strong password protection.',
    actionLabel: 'Protect PDF',
    step2: 'Enter a strong password and confirm your security policy settings.',
    step3: 'Click Protect PDF to download your secured document.',
    customFaqs: [
      {
        question: 'How strong should my PDF protection password be?',
        answer: 'Use at least 10 characters combining uppercase letters, lowercase letters, numbers, and symbols.',
      },
      {
        question: 'Does GiantPDF store my password anywhere?',
        answer: 'No. We never log or retain passwords—be sure to save your password in a password manager.',
      },
      {
        question: 'Should I redact sensitive text before protecting a PDF?',
        answer: 'If only specific lines are confidential, use Redact PDF first so redacted text is permanently blacked out even for authorized readers.',
      },
      {
        question: 'Can I combine Protect PDF with Add Watermark?',
        answer: 'Yes. Watermark your document first, then apply Protect PDF as your final step.',
      },
      {
        question: 'Can protected PDFs be unlocked later?',
        answer: 'Yes, using Unlock PDF with the valid password.',
      },
    ],
    relatedSlugs: ['unlock-pdf', 'redact-pdf', 'watermark-pdf', 'sign-pdf', 'pdf-to-word', 'merge-pdf'],
  },
  {
    slug: 'sign-pdf',
    name: 'Sign PDF',
    shortDesc: 'Draw, type, or upload digital signatures and place them on any page.',
    category: 'Edit & Security PDF',
    accent: 'coral',
    iconName: 'FileSignature',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Sign PDF Online – Draw or Type Electronic Signatures',
    heroLead: 'Create a handwritten or typed signature and stamp it precisely onto contracts and agreements.',
    actionLabel: 'Sign & Download PDF',
    step2: 'Draw your signature on the pad, type your name, or upload a signature PNG, then click the page to place it.',
    step3: 'Click Sign & Download PDF to embed your crisp signature directly into the document.',
    customFaqs: [
      {
        question: 'What ways can I create my signature in Sign PDF?',
        answer: 'Draw smoothly with mouse or touch, type your full name in an executive signature script, or upload an existing transparent PNG signature.',
      },
      {
        question: 'Can I sign multiple pages or place a date next to my signature?',
        answer: 'Yes. Switch pages in the previewer and place your signature wherever required.',
      },
      {
        question: 'Is my signature image uploaded to a server?',
        answer: 'No. Signature rendering and PDF embedding happen locally in your browser.',
      },
      {
        question: 'Will my signature look sharp when printed?',
        answer: 'Yes. GiantPDF renders signatures on a high-DPI canvas and embeds lossless PNG graphics into the PDF.',
      },
      {
        question: 'Can I protect a signed contract afterward?',
        answer: 'Yes. Run the signed download through Protect PDF or PDF to PDF/A to finalize it.',
      },
    ],
    relatedSlugs: ['edit-pdf', 'protect-pdf', 'watermark-pdf', 'extract-pages', 'merge-pdf', 'pdf-to-pdfa'],
  },
  {
    slug: 'redact-pdf',
    name: 'Redact PDF',
    shortDesc: 'Permanently black out confidential text, SSNs, and sensitive areas.',
    category: 'Edit & Security PDF',
    accent: 'coral',
    iconName: 'EyeOff',
    accept: '.pdf,application/pdf',
    multiple: false,
    h1: 'Redact PDF Online – Black Out Sensitive Information',
    heroLead: 'Click or place opaque black redaction bars over confidential figures, names, and account numbers.',
    actionLabel: 'Apply Redactions',
    step2: 'Click on the page preview where confidential content appears to place solid black redaction blocks.',
    step3: 'Click Apply Redactions to burn permanent redaction masks into the exported PDF.',
    customFaqs: [
      {
        question: 'Can I place multiple redaction boxes on one page?',
        answer: 'Yes. Click to add as many redaction blocks as needed and adjust their width or remove mistakes before saving.',
      },
      {
        question: 'What color are the redaction masks?',
        answer: 'Standard solid opaque black (100% opacity) matching legal and compliance redaction guidelines.',
      },
      {
        question: 'Does Redact PDF work across multi-page legal exhibits?',
        answer: 'Yes. Navigate between pages in the preview toolbar and apply redactions to any page.',
      },
      {
        question: 'Should I convert sensitive scans to raster images for maximum redaction security?',
        answer: 'If your source file has hidden underlying text streams, running PDF to JPG followed by JPG to PDF guarantees zero selectable text remains beneath.',
      },
      {
        question: 'Is Redact PDF private?',
        answer: 'Yes. Sensitive unredacted documents never leave your browser.',
      },
    ],
    relatedSlugs: ['protect-pdf', 'edit-pdf', 'remove-pages', 'watermark-pdf', 'sign-pdf', 'compress-pdf'],
  },
  {
    slug: 'compare-pdf',
    name: 'Compare PDF',
    shortDesc: 'Side-by-side visual and text diff checker for two PDF versions.',
    category: 'Edit & Security PDF',
    accent: 'royal',
    iconName: 'GitCompareArrows',
    accept: '.pdf,application/pdf',
    multiple: true,
    h1: 'Compare PDF Files Online – Side-by-Side Diff Checker',
    heroLead: 'Spot added clauses, deleted lines, and visual layout changes between two PDF revisions.',
    actionLabel: 'Compare PDFs',
    step2: 'Load Document A (Original) and Document B (Revised) side by side.',
    step3: 'Click Compare PDFs to inspect highlighted additions, removals, and synchronized page previews.',
    customFaqs: [
      {
        question: 'How does Compare PDF highlight differences between two files?',
        answer: 'GiantPDF renders both PDFs side by side AND performs line-by-line text diffing to flag removed clauses in red and added text in green.',
      },
      {
        question: 'Can I download a text diff summary report?',
        answer: 'Yes. After comparison completes, you can export a clean +/- diff report file for audit logs.',
      },
      {
        question: 'Does Compare PDF work if the two PDFs have different page counts?',
        answer: 'Yes. Text diffing compares across all pages of both documents while page navigation lets you inspect individual pages.',
      },
      {
        question: 'Can I test Compare PDF right away without uploading files?',
        answer: 'Yes. Click "Load Sample Revisions" to compare an original vs. revised service agreement immediately.',
      },
      {
        question: 'Are confidential contract drafts uploaded to external servers?',
        answer: 'No. Both visual rendering and text comparison run locally inside your browser.',
      },
    ],
    relatedSlugs: ['pdf-to-word', 'sign-pdf', 'merge-pdf', 'redact-pdf', 'edit-pdf', 'protect-pdf'],
  },
];

const DEFAULT_FEATURES: [
  ToolFeatureItem,
  ToolFeatureItem,
  ToolFeatureItem,
  ToolFeatureItem,
  ToolFeatureItem,
  ToolFeatureItem
] = [
  {
    title: 'Instant Browser Speed',
    description: 'Powered by local WebAssembly and pdf-lib so most documents finish in under two seconds with zero queue delay.',
  },
  {
    title: 'Privacy-First Architecture',
    description: 'Files process directly inside your browser whenever possible; server conversion routes purge buffers immediately.',
  },
  {
    title: 'Works on Every Device',
    description: 'Runs smoothly across macOS, Windows, Linux, iOS, and Android browsers with zero desktop installs required.',
  },
  {
    title: 'Zero Watermarks Added',
    description: 'Download clean, professional PDFs and Office files with no forced branding stamps or trial overlays.',
  },
  {
    title: 'Preserves Typography & Layout',
    description: 'Vector fonts, margins, and embedded visual assets stay sharp through every step of your workflow.',
  },
  {
    title: 'Free Core Access',
    description: 'Complete everyday PDF tasks immediately with no mandatory account registration or credit card gate.',
  },
];

export const PDF_TOOLS: PdfToolDefinition[] = RAW_SEEDS.map((seed) => ({
  slug: seed.slug,
  name: seed.name,
  shortDesc: seed.shortDesc,
  category: seed.category,
  accent: seed.accent,
  iconName: seed.iconName,
  accept: seed.accept,
  multiple: seed.multiple,
  metaTitle: `${seed.name} Online – Free & Fast | GiantPDF`,
  metaDescription: `${seed.shortDesc} Use GiantPDF's ${seed.name} tool online for free with fast browser processing and complete privacy.`,
  h1: seed.h1,
  heroLead: seed.heroLead,
  actionLabel: seed.actionLabel,
  steps: [
    {
      title: '1. Upload Your File',
      description: `Drag and drop your file into the ${seed.name} workspace or load a built-in sample document to test immediately.`,
    },
    {
      title: '2. Configure Options',
      description: seed.step2,
    },
    {
      title: '3. Download Result',
      description: seed.step3,
    },
  ],
  features: DEFAULT_FEATURES,
  faqs: seed.customFaqs,
  relatedSlugs: seed.relatedSlugs,
}));

export const TOOL_BY_SLUG = new Map<string, PdfToolDefinition>(PDF_TOOLS.map((t) => [t.slug, t]));

export function getRelatedTools(tool: PdfToolDefinition): PdfToolDefinition[] {
  return tool.relatedSlugs
    .map((slug) => TOOL_BY_SLUG.get(slug))
    .filter((t): t is PdfToolDefinition => Boolean(t));
}
