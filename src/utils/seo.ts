import type { PdfToolDefinition } from '../data/tools.ts';
import { TOOL_BY_SLUG } from '../data/tools.ts';
import { PRICING_FAQS, PRIVACY_FAQS } from '../data/pages.ts';

export interface PageMetaConfig {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType?: 'website' | 'article';
  schemas: Record<string, unknown>[];
}

const BASE_ORIGIN = 'https://giantpdf.com';

export function buildToolSchemas(tool: PdfToolDefinition): Record<string, unknown>[] {
  const url = `${BASE_ORIGIN}/${tool.slug}`;

  const softwareAppSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: `GiantPDF – ${tool.name}`,
    url,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description: tool.metaDescription,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.9',
      ratingCount: '2840',
    },
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: tool.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };

  const howToSchema = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: `How to ${tool.name} Online with GiantPDF`,
    description: tool.heroLead,
    step: tool.steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.title,
      text: step.description,
    })),
  };

  return [softwareAppSchema, faqSchema, howToSchema];
}

const STATIC_ROUTE_META: Record<string, Omit<PageMetaConfig, 'canonicalUrl' | 'schemas'>> = {
  '/': {
    title: 'GiantPDF – Online PDF Free | Fast Document Suite',
    description:
      'Online PDF Free: merge, split, compress, convert, OCR, edit, and sign PDF files with GiantPDF. Fast browser-first processing with strict privacy.',
  },
  '/about': {
    title: 'About GiantPDF – Privacy-First PDF Productivity Platform',
    description:
      'Learn how GiantPDF builds fast, client-side WebAssembly PDF utilities that democratize document productivity without compromising privacy or security.',
  },
  '/privacy-policy': {
    title: 'Security & Privacy Policy | GiantPDF',
    description:
      'GDPR & CCPA compliant privacy policy detailing GiantPDF local browser processing, TLS 1.3 encryption, zero inspection, and automatic 1-hour server file deletion.',
  },
  '/terms': {
    title: 'Terms of Service | GiantPDF',
    description:
      'Read GiantPDF Terms of Service, permitted use guidelines, 100% user intellectual property ownership protections, subscription terms, and liability disclaimers.',
  },
  '/cookies': {
    title: 'Cookie Policy | GiantPDF',
    description: 'Transparent breakdown of essential, preference, and privacy-safe analytics cookies used across giantpdf.com.',
  },
  '/contact': {
    title: 'Contact Support & Enterprise Sales | GiantPDF',
    description:
      'Reach the GiantPDF engineering and support team for technical help, GiantPDF Pro billing, GDPR privacy requests, or Gotenberg conversion API licensing.',
  },
  '/pricing': {
    title: 'Pricing & GiantPDF Pro Plans | GiantPDF',
    description:
      'Compare GiantPDF Free Tier, GiantPDF Pro, and Enterprise API plans for unlimited batch workflows, priority Tesseract OCR, and zero-retention security.',
  },
  '/blog': {
    title: 'PDF Guides & Knowledge Base | GiantPDF Blog',
    description: 'Practical guides on reducing PDF size without losing quality, OCR scanning, PDF/A compliance, and document security.',
  },
};

function buildOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'GiantPDF',
    url: BASE_ORIGIN,
    logo: `${BASE_ORIGIN}/assets/giantpdf-logo.png`,
    email: 'support@giantpdf.com',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '548 Market St',
      addressLocality: 'San Francisco',
      addressRegion: 'CA',
      addressCountry: 'US',
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: 'support@giantpdf.com',
        availableLanguage: ['English'],
      },
      {
        '@type': 'ContactPoint',
        contactType: 'security & privacy',
        email: 'privacy@giantpdf.com',
        availableLanguage: ['English'],
      },
    ],
  };
}

export function buildStaticRouteSchemas(cleanPath: string, entry: Omit<PageMetaConfig, 'canonicalUrl' | 'schemas'>): Record<string, unknown>[] {
  const canonicalUrl = `${BASE_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`;

  if (cleanPath === '/about') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: entry.title,
        url: canonicalUrl,
        description: entry.description,
        mainEntity: buildOrganizationSchema(),
      },
    ];
  }

  if (cleanPath === '/privacy-policy') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: entry.title,
        url: canonicalUrl,
        description: entry.description,
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: PRIVACY_FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      },
    ];
  }

  if (cleanPath === '/terms') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: entry.title,
        url: canonicalUrl,
        description: entry.description,
        publisher: buildOrganizationSchema(),
      },
    ];
  }

  if (cleanPath === '/pricing') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: 'GiantPDF Document Productivity Suite',
        description: entry.description,
        url: canonicalUrl,
        brand: { '@type': 'Brand', name: 'GiantPDF' },
        offers: {
          '@type': 'AggregateOffer',
          priceCurrency: 'USD',
          lowPrice: '0',
          highPrice: '49',
          offerCount: '3',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: PRICING_FAQS.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      },
    ];
  }

  if (cleanPath === '/contact') {
    return [
      {
        '@context': 'https://schema.org',
        '@type': 'ContactPage',
        name: entry.title,
        url: canonicalUrl,
        description: entry.description,
        mainEntity: buildOrganizationSchema(),
      },
    ];
  }

  return [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'GiantPDF',
      url: canonicalUrl,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description: entry.description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  ];
}

export function resolveRouteMeta(pathname: string): PageMetaConfig {
  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const slug = cleanPath.replace(/^\//, '');
  const tool = TOOL_BY_SLUG.get(slug);

  if (tool) {
    return {
      title: tool.metaTitle,
      description: tool.metaDescription,
      canonicalUrl: `${BASE_ORIGIN}/${tool.slug}`,
      ogType: 'website',
      schemas: buildToolSchemas(tool),
    };
  }

  const staticEntry = STATIC_ROUTE_META[cleanPath] || STATIC_ROUTE_META['/'];
  const canonicalUrl = `${BASE_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`;

  return {
    title: staticEntry.title,
    description: staticEntry.description,
    canonicalUrl,
    ogType: cleanPath === '/blog' ? 'article' : 'website',
    schemas: buildStaticRouteSchemas(cleanPath, staticEntry),
  };
}

export function buildSsrHeadMarkup(pathname: string): string {
  const meta = resolveRouteMeta(pathname);
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const jsonLdScripts = meta.schemas
    .map((schema) => `<script type="application/ld+json" data-giantpdf-schema-component="true">${JSON.stringify(schema)}</script>`)
    .join('\n    ');

  return `
    <title>${esc(meta.title)}</title>
    <meta name="description" content="${esc(meta.description)}" />
    <meta property="og:title" content="${esc(meta.title)}" />
    <meta property="og:description" content="${esc(meta.description)}" />
    <meta property="og:type" content="${meta.ogType || 'website'}" />
    <meta property="og:url" content="${esc(meta.canonicalUrl)}" />
    <meta name="twitter:title" content="${esc(meta.title)}" />
    <meta name="twitter:description" content="${esc(meta.description)}" />
    <link rel="canonical" href="${esc(meta.canonicalUrl)}" />
    ${jsonLdScripts}
  `.trim();
}

/**
 * Updates document <head> dynamically during client-side route transitions.
 */
export function applyClientSeoMeta(pathname: string): void {
  if (typeof document === 'undefined') return;
  const meta = resolveRouteMeta(pathname);
  document.title = meta.title;

  const setMeta = (attr: 'name' | 'property', key: string, value: string) => {
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attr, key);
      document.head.appendChild(el);
    }
    el.setAttribute('content', value);
  };

  setMeta('name', 'description', meta.description);
  setMeta('property', 'og:title', meta.title);
  setMeta('property', 'og:description', meta.description);
  setMeta('property', 'og:url', meta.canonicalUrl);
  setMeta('name', 'twitter:title', meta.title);
  setMeta('name', 'twitter:description', meta.description);

  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    document.head.appendChild(canonical);
  }
  canonical.setAttribute('href', meta.canonicalUrl);
}
