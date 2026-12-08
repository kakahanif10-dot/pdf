import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import {
  BLOG_ARTICLES,
  PRICING_COMPARISON_ROWS,
  PRICING_FAQS,
  PRICING_TIERS,
  PRIVACY_FAQS,
} from '../data/pages';
import { validateContactInput } from '../lib/pdfUtils';
import { SeoSchema } from '../components/SeoSchema';

export function AboutPage() {
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
      <SeoSchema routePath="/about" />

      {/* Hero Section */}
      <section className="max-w-3xl space-y-4">
        <p className="text-sm font-semibold text-[#E5322D]">About GiantPDF.com</p>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#33333B] text-balance">
          Democratizing Document Productivity Without Compromising Privacy
        </h1>
        <p className="text-base sm:text-lg text-neutral-600 leading-relaxed text-balance">
          GiantPDF was engineered to fix a fundamental flaw in online PDF software: everyday document editing should not force you to upload confidential contracts to opaque servers or pay hidden fees just to download clean, unwatermarked files.
        </p>
      </section>

      {/* Studio Visual Banner */}
      <div className="rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-100">
        <img
          src="/src/assets/images/about_document_studio_1796745655088.jpg"
          alt="GiantPDF document engineering workspace"
          referrerPolicy="no-referrer"
          className="w-full h-72 sm:h-96 object-cover"
        />
      </div>

      {/* Concrete Quantitative Commitments */}
      <section aria-label="Platform capabilities overview" className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-neutral-200 py-8">
        <div>
          <div className="font-display text-3xl font-extrabold text-[#E5322D] tabular-nums">28</div>
          <div className="text-sm font-semibold text-[#33333B] mt-1">Integrated PDF Tools</div>
          <p className="text-xs text-neutral-500 mt-0.5">Organize, compress, OCR, convert &amp; sign</p>
        </div>
        <div>
          <div className="font-display text-3xl font-extrabold text-[#E5322D] tabular-nums">&lt; 2s</div>
          <div className="text-sm font-semibold text-[#33333B] mt-1">Browser Execution</div>
          <p className="text-xs text-neutral-500 mt-0.5">Local CPU rendering without queue delays</p>
        </div>
        <div>
          <div className="font-display text-3xl font-extrabold text-[#E5322D] tabular-nums">60 min</div>
          <div className="text-sm font-semibold text-[#33333B] mt-1">Max Server Purge</div>
          <p className="text-xs text-neutral-500 mt-0.5">Automatic wipe on optional API routes</p>
        </div>
        <div>
          <div className="font-display text-3xl font-extrabold text-[#E5322D] tabular-nums">0</div>
          <div className="text-sm font-semibold text-[#33333B] mt-1">Forced Watermarks</div>
          <p className="text-xs text-neutral-500 mt-0.5">Clean professional PDF exports by default</p>
        </div>
      </section>

      {/* Editorial Narrative & Architecture */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <article className="p-8 bg-white border border-neutral-200 rounded-2xl space-y-3">
          <div className="text-xs font-mono font-semibold text-[#E5322D]">01. Client-Side Engineering</div>
          <h2 className="font-display text-xl font-bold text-[#33333B]">Browser-First WebAssembly Pipeline</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            By pairing <strong className="text-[#33333B]">pdf-lib</strong> binary stream assembly, Mozilla <strong className="text-[#33333B]">PDF.js</strong> canvas rasterization, JSZip packaging, and <strong className="text-[#33333B]">Tesseract.js</strong> WebAssembly OCR, GiantPDF executes over twenty core operations strictly inside your browser sandbox. Legal briefs, medical records, and tax filings remain under your custody from start to finish.
          </p>
        </article>

        <article className="p-8 bg-white border border-neutral-200 rounded-2xl space-y-3">
          <div className="text-xs font-mono font-semibold text-[#E5322D]">02. Hybrid Document Cloud</div>
          <h2 className="font-display text-xl font-bold text-[#33333B]">Gotenberg &amp; LibreOffice API Readiness</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            When converting complex Word (.docx), PowerPoint (.pptx), Excel (.xlsx), or dynamic HTML documents that benefit from full layout engines, GiantPDF runs stateless TLS 1.3 conversion endpoints under <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded">/api/convert</code> ready for isolated LibreOffice and Gotenberg containers.
          </p>
        </article>

        <article className="p-8 bg-white border border-neutral-200 rounded-2xl space-y-3">
          <div className="text-xs font-mono font-semibold text-[#E5322D]">03. Zero Lock-In Access</div>
          <h2 className="font-display text-xl font-bold text-[#33333B]">Fast Workflows Without Account Walls</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Every core PDF utility works immediately in desktop and mobile browsers on macOS, Windows, Linux, iOS, and Android with no mandatory login wall or trial software downloads. Teams scaling to multi-hundred-file queues can opt into GiantPDF Pro or Enterprise API access.
          </p>
        </article>

        <article className="p-8 bg-white border border-neutral-200 rounded-2xl space-y-3">
          <div className="text-xs font-mono font-semibold text-[#E5322D]">04. Compliance Standards</div>
          <h2 className="font-display text-xl font-bold text-[#33333B]">GDPR, CCPA &amp; ISO 19005 Archiving</h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Our architecture minimizes personal data by design. From permanent visual redaction (<Link to="/redact-pdf" className="text-[#E5322D] underline">Redact PDF</Link>) to archival compliance (<Link to="/pdf-to-pdfa" className="text-[#E5322D] underline">PDF to PDF/A</Link>), GiantPDF empowers regulated organizations to handle documents responsibly.
          </p>
        </article>
      </section>

      {/* Popular Internal Links Matrix for SEO */}
      <section className="p-8 bg-white border border-neutral-200 rounded-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[#33333B]">Explore Core GiantPDF Utilities</h2>
            <p className="text-sm text-neutral-600 mt-1">Launch any browser-based PDF tool instantly without creating an account.</p>
          </div>
          <Link
            to="/#tools-directory"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#E5322D] hover:bg-[#C92622] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            View All 28 Tools
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-2 border-t border-neutral-100 text-sm">
          {[
            { label: 'Merge PDF', to: '/merge-pdf' },
            { label: 'Split PDF', to: '/split-pdf' },
            { label: 'Compress PDF', to: '/compress-pdf' },
            { label: 'Rotate PDF', to: '/rotate-pdf' },
            { label: 'JPG to PDF', to: '/jpg-to-pdf' },
            { label: 'OCR PDF', to: '/ocr-pdf' },
          ].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="px-3.5 py-2.5 rounded-lg bg-[#FAFAFA] border border-neutral-200 hover:border-[#E5322D] text-[#33333B] font-semibold text-center transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

export function PrivacyPolicyPage() {
  const [openFaq, setOpenFaq] = useState<number>(0);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <SeoSchema routePath="/privacy-policy" />

      <div className="space-y-3 border-b border-neutral-200 pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-neutral-500">
          <span className="font-semibold text-[#E5322D]">Effective Date: December 1, 2026</span>
          <span aria-hidden="true">·</span>
          <span>GDPR (EU 2016/679) &amp; CCPA/CPRA Compliant</span>
          <span aria-hidden="true">·</span>
          <span>TLS 1.3 Encrypted</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#33333B] text-balance">
          Security &amp; Privacy Policy
        </h1>
        <p className="text-base text-neutral-600 leading-relaxed">
          GiantPDF.com is architected around data minimization. This Privacy Policy explains how your files, browser preferences, and support inquiries are handled across our web platform and API endpoints.
        </p>
      </div>

      {/* Table of Contents */}
      <nav aria-label="Privacy policy sections" className="bg-white border border-neutral-200 rounded-2xl p-6">
        <h2 className="font-display text-sm font-bold text-[#33333B] mb-3">Quick Navigation</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#E5322D]">
          <a href="#local-processing" className="hover:underline">1. Local Browser Sandbox Processing</a>
          <a href="#server-deletion" className="hover:underline">2. Automatic 1-Hour Server Deletion</a>
          <a href="#data-collected" className="hover:underline">3. Data We Collect &amp; Zero-Inspection Policy</a>
          <a href="#cookies-advertising" className="hover:underline">4. Cookies &amp; Advertising Transparency</a>
          <a href="#gdpr-ccpa-rights" className="hover:underline">5. GDPR, UK GDPR &amp; CCPA Rights</a>
          <a href="#contact-dpo" className="hover:underline">6. Data Protection Officer &amp; Updates</a>
        </div>
      </nav>

      {/* Main Legal Body */}
      <div className="space-y-8 text-sm text-neutral-700 leading-relaxed bg-white border border-neutral-200 rounded-2xl p-6 sm:p-10">
        <section id="local-processing" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">1. Local Browser Sandbox Processing</h2>
          <p>
            The majority of GiantPDF utilities—including <Link to="/merge-pdf" className="text-[#E5322D] underline">Merge PDF</Link>, <Link to="/split-pdf" className="text-[#E5322D] underline">Split PDF</Link>, Remove Pages, Extract Pages, Organize PDF, <Link to="/compress-pdf" className="text-[#E5322D] underline">Compress PDF</Link>, <Link to="/rotate-pdf" className="text-[#E5322D] underline">Rotate PDF</Link>, <Link to="/jpg-to-pdf" className="text-[#E5322D] underline">JPG to PDF</Link>, Watermark PDF, Page Numbers, Crop, Edit, Sign, Redact, Compare, and OCR—run locally inside your browser using JavaScript and WebAssembly.
          </p>
          <p>
            When using client-side tools, your PDF and image files remain strictly inside your device’s volatile memory and are never transmitted over the internet to GiantPDF servers.
          </p>
        </section>

        <section id="server-deletion" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">2. Automatic 1-Hour Server Deletion &amp; Encryption</h2>
          <p>
            For specialized document conversion endpoints (such as optional Word, Excel, PowerPoint, or HTML rendering via <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded">/api/convert</code>), payloads travel over HTTPS protected by TLS 1.3 transport encryption.
          </p>
          <p>
            Uploaded buffers are processed exclusively in volatile container memory, streamed back to your browser, and purged immediately upon completion or within a strict ceiling of <strong className="text-[#33333B]">60 minutes</strong>. We do not maintain archival backups of converted user documents.
          </p>
        </section>

        <section id="data-collected" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">3. Information We Collect &amp; Zero-Inspection Policy</h2>
          <p>
            GiantPDF does not read, inspect, index, sell, or train machine-learning models on the contents of any document you process. Using free tools requires zero account registration.
          </p>
          <p>
            We only collect personal contact information when you voluntarily submit a support ticket or licensing inquiry via our <Link to="/contact" className="text-[#E5322D] underline">Contact page</Link> (name, email address, subject, and message), which is retained solely to resolve your request.
          </p>
        </section>

        <section id="cookies-advertising" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">4. Cookies &amp; Advertising Transparency</h2>
          <p>
            Essential cookies preserve routing integrity and rate-limit protection, while optional preference storage saves your chosen OCR language or page dimensions (A4 vs. US Letter). Privacy-safe analytics measure aggregate feature usage with IP anonymization enabled.
          </p>
          <p>
            Where Google AdSense or approved advertising partners display non-intrusive ads on the free tier, Google may use cookies to serve relevant ads subject to regional consent preferences (EEA/UK/California). For complete details, review our <Link to="/cookies" className="text-[#E5322D] underline">Cookie Policy</Link>.
          </p>
        </section>

        <section id="gdpr-ccpa-rights" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">5. Your GDPR, UK GDPR &amp; CCPA/CPRA Privacy Rights</h2>
          <p>
            Depending on your jurisdiction, you have the right to request access to personal data we hold, request correction or permanent erasure, restrict processing, or opt out of personalized advertising cookies. GiantPDF never sells user personal data under the California Consumer Privacy Act (CCPA/CPRA).
          </p>
        </section>

        <section id="contact-dpo" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">6. Data Protection Officer &amp; Policy Updates</h2>
          <p>
            To exercise privacy rights, request a signed Data Processing Addendum (DPA), or report a security concern, contact our Data Protection Officer at <strong className="text-[#33333B]">privacy@giantpdf.com</strong> or submit a notice through <Link to="/contact" className="text-[#E5322D] underline">giantpdf.com/contact</Link>. Material updates to this policy are posted with a revised effective date above.
          </p>
        </section>
      </div>

      {/* Privacy FAQs */}
      <section aria-label="Privacy frequently asked questions" className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#33333B]">Privacy &amp; Security FAQs</h2>
        <div className="bg-white border border-neutral-200 rounded-2xl divide-y divide-neutral-200">
          {PRIVACY_FAQS.map((faq, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaq(expanded ? -1 : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-neutral-50 transition-colors"
                >
                  <span className="font-display text-sm sm:text-base font-semibold text-[#33333B]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-neutral-500 shrink-0 transition-transform duration-150 ${
                      expanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {expanded && (
                  <div className="px-6 pb-4 text-sm text-neutral-600 leading-relaxed">{faq.answer}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

export function TermsPage() {
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-10">
      <SeoSchema routePath="/terms" />

      <div className="space-y-3 border-b border-neutral-200 pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-neutral-500">
          <span className="font-semibold text-[#E5322D]">Updated December 1, 2026</span>
          <span aria-hidden="true">·</span>
          <span>GiantPDF.com Legal Terms</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#33333B]">
          Terms of Service
        </h1>
        <p className="text-base text-neutral-600 leading-relaxed">
          Please read these Terms of Service carefully before using the GiantPDF web platform, client-side PDF tools, or Enterprise conversion APIs.
        </p>
      </div>

      {/* Quick Anchor Links */}
      <nav aria-label="Terms sections" className="bg-white border border-neutral-200 rounded-2xl p-6">
        <h2 className="font-display text-sm font-bold text-[#33333B] mb-3">Agreement Sections</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#E5322D]">
          <a href="#acceptance" className="hover:underline">1. Acceptance &amp; Eligibility</a>
          <a href="#intellectual-property" className="hover:underline">2. Intellectual Property Ownership</a>
          <a href="#permitted-use" className="hover:underline">3. Permitted Use &amp; Restrictions</a>
          <a href="#verification" className="hover:underline">4. Passwords, OCR &amp; Redaction Checks</a>
          <a href="#subscriptions" className="hover:underline">5. Free Tier, Pro Billing &amp; Cancellation</a>
          <a href="#liability" className="hover:underline">6. Warranty Disclaimer &amp; Liability</a>
          <a href="#governing-law" className="hover:underline">7. Governing Law &amp; Legal Contact</a>
        </div>
      </nav>

      <div className="space-y-8 text-sm text-neutral-700 leading-relaxed bg-white border border-neutral-200 rounded-2xl p-6 sm:p-10">
        <section id="acceptance" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">1. Acceptance &amp; Eligibility</h2>
          <p>
            By accessing or processing documents on GiantPDF.com, you agree to be bound by these Terms of Service and our <Link to="/privacy-policy" className="text-[#E5322D] underline">Security &amp; Privacy Policy</Link>. If you use GiantPDF on behalf of a company or institution, you represent that you hold authority to bind that organization.
          </p>
        </section>

        <section id="intellectual-property" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">2. User Intellectual Property Ownership</h2>
          <p>
            You retain <strong className="text-[#33333B]">100% ownership, copyright, and confidentiality</strong> over every input file and generated output document. GiantPDF claims zero license, royalty, or commercial rights over files processed through our browser engine or API routes.
          </p>
          <p>
            The GiantPDF trademark, interface design, proprietary typography, and software codebase remain the exclusive intellectual property of GiantPDF.
          </p>
        </section>

        <section id="permitted-use" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">3. Permitted Use &amp; Prohibited Conduct</h2>
          <p>
            You may use GiantPDF only for lawful documents you own or are legally authorized to edit, merge, convert, or sign. You agree not to automate abusive traffic, attempt unauthorized decryption of third-party restricted documents without permission, upload malware or executable payloads, or bypass rate-limiting controls.
          </p>
        </section>

        <section id="verification" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">4. Passwords, OCR &amp; Redaction Verification</h2>
          <p>
            Users are solely responsible for safeguarding passwords applied via Protect PDF and reviewing final outputs from <Link to="/redact-pdf" className="text-[#E5322D] underline">Redact PDF</Link>, <Link to="/ocr-pdf" className="text-[#E5322D] underline">OCR PDF</Link>, or <Link to="/compare-pdf" className="text-[#E5322D] underline">Compare PDF</Link> before legal, medical, or regulatory submission.
          </p>
        </section>

        <section id="subscriptions" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">5. Free Tier, Pro Subscriptions &amp; Cancellation</h2>
          <p>
            Core web tools are provided free of charge with fair batch limits detailed on our <Link to="/pricing" className="text-[#E5322D] underline">Pricing page</Link>. Paid Pro and Enterprise subscriptions renew according to the chosen monthly or annual cadence and may be canceled anytime before the next billing cycle.
          </p>
        </section>

        <section id="liability" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">6. Warranty Disclaimer &amp; Limitation of Liability</h2>
          <p>
            GiantPDF utilities are provided on an &ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo; basis without warranties of uninterrupted availability or lossless fidelity across malformed third-party PDF files. Always keep original backups of critical records. To the maximum extent permitted by law, GiantPDF shall not be liable for indirect, incidental, or consequential damages arising from service usage.
          </p>
        </section>

        <section id="governing-law" className="space-y-2.5 scroll-mt-24">
          <h2 className="font-display text-lg font-bold text-[#33333B]">7. Governing Law &amp; Legal Contact</h2>
          <p>
            These Terms are governed by the laws of the State of California, United States, without regard to conflict-of-law principles. Direct legal notices or enterprise compliance inquiries to <strong className="text-[#33333B]">legal@giantpdf.com</strong> or via <Link to="/contact" className="text-[#E5322D] underline">giantpdf.com/contact</Link>.
          </p>
        </section>
      </div>
    </main>
  );
}

export function CookiesPage() {
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-8">
      <SeoSchema routePath="/cookies" />

      <div className="space-y-2 border-b border-neutral-200 pb-6">
        <p className="text-sm font-semibold text-[#E5322D]">Transparency Notice</p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#33333B]">Cookie Policy</h1>
      </div>

      <div className="bg-white border border-neutral-200 rounded-2xl overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#FAFAFA] border-b border-neutral-200 text-xs font-semibold text-neutral-700">
            <tr>
              <th className="py-3.5 px-6">Cookie Category</th>
              <th className="py-3.5 px-6">Purpose</th>
              <th className="py-3.5 px-6">Retention</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-neutral-600">
            <tr>
              <td className="py-4 px-6 font-semibold text-[#33333B]">Essential Session</td>
              <td className="py-4 px-6">Maintains CSRF protection, routing state, and API rate-limit tokens.</td>
              <td className="py-4 px-6 font-mono text-xs tabular-nums">Session</td>
            </tr>
            <tr>
              <td className="py-4 px-6 font-semibold text-[#33333B]">Preferences</td>
              <td className="py-4 px-6">Remembers your preferred OCR language and paper size (A4 vs. US Letter).</td>
              <td className="py-4 px-6 font-mono text-xs tabular-nums">90 days</td>
            </tr>
            <tr>
              <td className="py-4 px-6 font-semibold text-[#33333B]">Privacy-Safe Analytics</td>
              <td className="py-4 px-6">Aggregate tool usage counts with IP anonymization enabled (no document inspection).</td>
              <td className="py-4 px-6 font-mono text-xs tabular-nums">30 days</td>
            </tr>
          </tbody>
        </table>
      </div>
    </main>
  );
}

export function ContactPage() {
  const [searchParams] = useSearchParams();
  const initialPlan = searchParams.get('plan');

  const [topic, setTopic] = useState<string>(() =>
    initialPlan === 'pro'
      ? 'GiantPDF Pro Billing'
      : initialPlan === 'enterprise'
        ? 'Enterprise & Conversion API'
        : 'Technical Support'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState(() =>
    initialPlan === 'pro'
      ? 'GiantPDF Pro Plan Inquiry'
      : initialPlan === 'enterprise'
        ? 'Enterprise API & BAA Licensing Inquiry'
        : ''
  );
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'email' | 'subject' | 'message', string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<string | null>(null);

  useEffect(() => {
    if (initialPlan === 'pro') {
      setTopic('GiantPDF Pro Billing');
      setSubject((prev) => prev || 'GiantPDF Pro Plan Inquiry');
    } else if (initialPlan === 'enterprise') {
      setTopic('Enterprise & Conversion API');
      setSubject((prev) => prev || 'Enterprise API & BAA Licensing Inquiry');
    }
  }, [initialPlan]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateContactInput({ name, email, subject, message });
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          subject: `[${topic}] ${subject}`,
          message,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors || { message: 'Please verify your fields.' });
        return;
      }
      setSubmittedTicket(data.ticketId || 'GP-CONFIRMED');
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch {
      setErrors({ message: 'Unable to send right now. Email support@giantpdf.com directly.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
      <SeoSchema routePath="/contact" />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left Column: Channels & SLA */}
        <div className="lg:col-span-5 space-y-6">
          <div>
            <p className="text-sm font-semibold text-[#E5322D]">Support &amp; Enterprise</p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#33333B] mt-2 text-balance">
              Contact GiantPDF Support &amp; Engineering
            </h1>
            <p className="text-neutral-600 mt-3 text-sm leading-relaxed">
              Questions about client-side limits, GiantPDF Pro team seats, GDPR/CCPA privacy requests, or dedicated Gotenberg API workers? Send us a message directly.
            </p>
          </div>

          <div className="space-y-4 pt-5 border-t border-neutral-200 text-sm text-neutral-700">
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#E5322D] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-[#33333B]">Support &amp; Billing</div>
                <div className="text-neutral-600">support@giantpdf.com</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#E5322D] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-[#33333B]">Security, GDPR &amp; Enterprise API</div>
                <div className="text-neutral-600">security@giantpdf.com · privacy@giantpdf.com</div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#E5322D] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-[#33333B]">Headquarters</div>
                <div className="text-neutral-600">548 Market St, San Francisco, CA 94104</div>
              </div>
            </div>
          </div>

          {/* Support SLA Table */}
          <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAFAFA] border-b border-neutral-200 flex items-center gap-2 text-xs font-semibold text-[#33333B]">
              <Clock className="w-4 h-4 text-[#E5322D]" aria-hidden="true" />
              Response Time Targets
            </div>
            <dl className="divide-y divide-neutral-100 text-xs">
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <dt className="text-neutral-600">Enterprise &amp; Security</dt>
                <dd className="font-mono font-semibold text-[#33333B] tabular-nums">&lt; 1 hour (24/7)</dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <dt className="text-neutral-600">GiantPDF Pro Billing</dt>
                <dd className="font-mono font-semibold text-[#33333B] tabular-nums">&lt; 4 business hours</dd>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <dt className="text-neutral-600">Free Web Tools Support</dt>
                <dd className="font-mono font-semibold text-[#33333B] tabular-nums">&lt; 24 hours</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right Column: Validated Support Form */}
        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8">
          {submittedTicket ? (
            <div className="py-10 text-center space-y-4" data-testid="contact-success">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" aria-hidden="true" />
              <h2 className="font-display text-2xl font-bold text-[#33333B]">Message Received</h2>
              <p className="text-sm text-neutral-600 max-w-md mx-auto">
                Reference Ticket <span className="font-mono font-semibold text-[#E5322D]">{submittedTicket}</span>. Our team will respond within our target SLA.
              </p>
              <button
                type="button"
                onClick={() => setSubmittedTicket(null)}
                className="px-5 py-2.5 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg text-[#33333B]"
              >
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="contact-topic" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Inquiry Topic
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-300 rounded-xl"
                >
                  <option value="Technical Support">Technical Support</option>
                  <option value="GiantPDF Pro Billing">GiantPDF Pro Billing</option>
                  <option value="Enterprise & Conversion API">Enterprise &amp; Conversion API</option>
                  <option value="Privacy & GDPR Request">Privacy &amp; GDPR Request</option>
                  <option value="Bug Report">Bug Report</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    aria-invalid={Boolean(errors.name)}
                    placeholder="Alex Mercer"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-xl"
                  />
                  {errors.name && <p role="alert" className="text-xs text-[#E5322D] mt-1">{errors.name}</p>}
                </div>
                <div>
                  <label htmlFor="contact-email" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(errors.email)}
                    placeholder="alex@company.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-xl"
                  />
                  {errors.email && <p role="alert" className="text-xs text-[#E5322D] mt-1">{errors.email}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="contact-subject" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Subject
                </label>
                <input
                  id="contact-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  aria-invalid={Boolean(errors.subject)}
                  placeholder="How can we help with your PDF workflow?"
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-xl"
                />
                {errors.subject && <p role="alert" className="text-xs text-[#E5322D] mt-1">{errors.subject}</p>}
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-semibold text-neutral-700 mb-1.5">
                  Message
                </label>
                <textarea
                  id="contact-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  aria-invalid={Boolean(errors.message)}
                  placeholder="Include workflow details, file sizes, or API volume requirements..."
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-300 rounded-xl"
                />
                {errors.message && <p role="alert" className="text-xs text-[#E5322D] mt-1">{errors.message}</p>}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 bg-[#E5322D] hover:bg-[#C92622] disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors"
              >
                {submitting ? 'Sending...' : 'Send Support Message'}
              </button>

              <p className="text-xs text-neutral-500 flex items-center gap-1.5 pt-1">
                <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" aria-hidden="true" />
                Protected under our{' '}
                <Link to="/privacy-policy" className="text-[#E5322D] underline">
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link to="/terms" className="text-[#E5322D] underline">
                  Terms of Service
                </Link>
                .
              </p>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

export function PricingPage() {
  const [billing, setBilling] = useState<'annual' | 'monthly'>('annual');
  const [selectedPlan, setSelectedPlan] = useState<{ id: string; name: string } | null>(null);
  const [openFaq, setOpenFaq] = useState<number>(0);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14">
      <SeoSchema routePath="/pricing" />

      {/* Header + Billing Cadence Toggle */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <p className="text-sm font-semibold text-[#E5322D]">Transparent Plans</p>
          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#33333B] text-balance">
            Start Free, Scale When You Need Unlimited Batch Throughput
          </h1>
          <p className="text-neutral-600 text-base leading-relaxed">
            Every core browser tool is free with zero watermarks. Upgrade to GiantPDF Pro or Enterprise for unlimited multi-file batches, unlimited Tesseract OCR, and dedicated conversion APIs.
          </p>
        </div>

        {/* Billing Cadence Switch (lives inside workspace/page, never in top bar) */}
        <div
          role="group"
          aria-label="Billing interval"
          className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-xl w-fit shrink-0"
        >
          <button
            type="button"
            onClick={() => setBilling('annual')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              billing === 'annual' ? 'bg-white text-[#E5322D] shadow-sm' : 'text-neutral-600 hover:text-[#33333B]'
            }`}
          >
            Annual (Save 25%)
          </button>
          <button
            type="button"
            onClick={() => setBilling('monthly')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              billing === 'monthly' ? 'bg-white text-[#E5322D] shadow-sm' : 'text-neutral-600 hover:text-[#33333B]'
            }`}
          >
            Monthly
          </button>
        </div>
      </section>

      {selectedPlan && (
        <div
          data-testid="pricing-selection-banner"
          className="p-4 sm:p-5 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <span>
            Selected <strong>{selectedPlan.name}</strong> ({billing === 'annual' ? 'Annual' : 'Monthly'} billing). Complete your onboarding request or start using any tool immediately.
          </span>
          <Link
            to={`/contact?plan=${selectedPlan.id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#E5322D] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
          >
            Continue to Onboarding
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* 3 Plan Cards */}
      <section aria-label="Pricing tiers" className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PRICING_TIERS.map((tier) => {
          const displayedPrice = billing === 'annual' ? tier.annualPrice : tier.monthlyPrice;
          const displayedCadence = billing === 'annual' ? tier.annualCadence : tier.monthlyCadence;

          return (
            <div
              key={tier.id}
              className={`p-7 rounded-2xl bg-white flex flex-col justify-between gap-6 border ${
                tier.highlighted ? 'border-[#E5322D] ring-1 ring-[#E5322D]' : 'border-neutral-200'
              }`}
            >
              <div className="space-y-4">
                <div className="text-xs font-medium text-neutral-500">{tier.audience}</div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[#33333B]">{tier.name}</h2>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-display text-4xl font-extrabold text-[#33333B] tabular-nums">
                      {displayedPrice}
                    </span>
                    <span className="text-xs text-neutral-500">{displayedCadence}</span>
                  </div>
                </div>

                <dl className="pt-4 border-t border-neutral-200 space-y-3 text-sm">
                  {tier.limits.map((lim) => (
                    <div key={lim.label} className="flex items-center justify-between gap-3">
                      <dt className="text-neutral-600">{lim.label}</dt>
                      <dd className="font-mono text-xs font-semibold text-[#33333B] tabular-nums text-right">
                        {lim.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>

              {tier.id === 'free' ? (
                <Link
                  to="/#tools-directory"
                  className="w-full py-3 text-center rounded-xl text-sm font-semibold bg-neutral-100 hover:bg-neutral-200 text-[#33333B] transition-colors whitespace-nowrap"
                >
                  {tier.cta}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedPlan({ id: tier.id, name: tier.name })}
                  className={`w-full py-3 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                    tier.highlighted
                      ? 'bg-[#E5322D] hover:bg-[#C92622] text-white'
                      : 'bg-[#E5322D] hover:bg-[#C92622] text-white'
                  }`}
                >
                  {tier.cta}
                </button>
              )}
            </div>
          );
        })}
      </section>

      {/* Feature Comparison Matrix */}
      <section aria-label="Detailed plan comparison" className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#33333B]">Plan &amp; Quota Comparison</h2>
        <div className="bg-white border border-neutral-200 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-sm min-w-[640px]">
            <thead className="bg-[#FAFAFA] border-b border-neutral-200 text-xs font-semibold text-neutral-700">
              <tr>
                <th className="py-3.5 px-6">Capability</th>
                <th className="py-3.5 px-6">Free</th>
                <th className="py-3.5 px-6 text-[#E5322D]">Pro</th>
                <th className="py-3.5 px-6">Enterprise &amp; API</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {PRICING_COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} className="hover:bg-neutral-50/70">
                  <td className="py-3.5 px-6 font-medium text-[#33333B]">{row.feature}</td>
                  <td className="py-3.5 px-6 font-mono text-xs text-neutral-600 tabular-nums">{row.free}</td>
                  <td className="py-3.5 px-6 font-mono text-xs font-semibold text-[#E5322D] tabular-nums">{row.pro}</td>
                  <td className="py-3.5 px-6 font-mono text-xs text-neutral-700 tabular-nums">{row.enterprise}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pricing FAQ Accordion */}
      <section aria-label="Pricing frequently asked questions" className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#33333B]">Pricing &amp; Licensing FAQs</h2>
        <div className="bg-white border border-neutral-200 rounded-2xl divide-y divide-neutral-200">
          {PRICING_FAQS.map((faq, idx) => {
            const expanded = openFaq === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setOpenFaq(expanded ? -1 : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-neutral-50 transition-colors"
                >
                  <span className="font-display text-sm sm:text-base font-semibold text-[#33333B]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-neutral-500 shrink-0 transition-transform duration-150 ${
                      expanded ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {expanded && (
                  <div className="px-6 pb-4 text-sm text-neutral-600 leading-relaxed">{faq.answer}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}

export function BlogPage() {
  const [activeSlug, setActiveSlug] = useState<string>(BLOG_ARTICLES[0].slug);
  const activeArticle = BLOG_ARTICLES.find((a) => a.slug === activeSlug) || BLOG_ARTICLES[0];

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-12">
      <div className="max-w-2xl space-y-3">
        <p className="text-sm font-semibold text-[#E5322D]">Knowledge Base &amp; Guides</p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[#33333B]">
          GiantPDF Document Engineering Blog
        </h1>
        <p className="text-neutral-600">
          Deep-dive tutorials on PDF optimization, OCR text recognition, archival standards, and document security.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Article List */}
        <div className="lg:col-span-5 space-y-4">
          {BLOG_ARTICLES.map((article) => {
            const isActive = article.slug === activeArticle.slug;
            return (
              <button
                key={article.slug}
                type="button"
                onClick={() => setActiveSlug(article.slug)}
                className={`w-full text-left p-5 rounded-xl border transition-colors ${
                  isActive
                    ? 'bg-white border-[#E5322D]'
                    : 'bg-[#FAFAFA] border-neutral-200 hover:bg-white'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-neutral-500 mb-2">
                  <span>{article.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{article.publishedAt}</span>
                  <span aria-hidden="true">·</span>
                  <span>{article.readTime}</span>
                </div>
                <h2 className="font-display text-base font-bold text-[#33333B]">{article.title}</h2>
                <p className="text-xs text-neutral-600 mt-1.5 line-clamp-2">{article.excerpt}</p>
              </button>
            );
          })}
        </div>

        {/* Full Article Reader */}
        <article className="lg:col-span-7 bg-white border border-neutral-200 rounded-2xl p-6 sm:p-8 space-y-6">
          {activeArticle.image && (
            <div className="rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100">
              <img
                src={activeArticle.image}
                alt={activeArticle.title}
                referrerPolicy="no-referrer"
                className="w-full h-56 object-cover"
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <span>{activeArticle.category}</span>
              <span aria-hidden="true">·</span>
              <span>{activeArticle.publishedAt}</span>
              <span aria-hidden="true">·</span>
              <span>{activeArticle.readTime}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#33333B]">
              {activeArticle.title}
            </h2>
          </div>

          <div className="space-y-6">
            {activeArticle.sections.map((sec) => (
              <section key={sec.heading} className="space-y-2">
                <h3 className="font-display text-lg font-bold text-[#33333B]">{sec.heading}</h3>
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx} className="text-sm text-neutral-600 leading-relaxed">
                    {p}
                  </p>
                ))}
              </section>
            ))}
          </div>

          <div className="pt-6 border-t border-neutral-200 flex items-center justify-between gap-4">
            <span className="text-xs text-neutral-500">Ready to apply this guide?</span>
            <Link
              to={`/${activeArticle.relatedToolSlug}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#E5322D] hover:bg-[#C92622] text-white text-xs font-semibold rounded-lg"
            >
              Open Related PDF Tool
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </article>
      </div>
    </main>
  );
}
