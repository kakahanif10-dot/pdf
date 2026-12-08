import { useEffect } from 'react';
import { PdfToolDefinition, ToolFaqItem, ToolStepItem } from '../data/tools';
import { buildToolSchemas, resolveRouteMeta } from '../utils/seo';

export interface SeoSchemaProps {
  tool?: PdfToolDefinition;
  routePath?: string;
  appName?: string;
  description?: string;
  url?: string;
  faqs?: ToolFaqItem[];
  steps?: ToolStepItem[];
}

export function generateJsonLdPayloads(props: SeoSchemaProps): Record<string, unknown>[] {
  if (props.tool) {
    return buildToolSchemas(props.tool);
  }

  if (props.routePath) {
    return resolveRouteMeta(props.routePath).schemas;
  }

  const pageUrl = props.url || 'https://giantpdf.com/';
  const name = props.appName || 'GiantPDF – Online PDF Tools & Document Suite';
  const description =
    props.description ||
    'Merge, split, compress, convert, OCR, edit, and sign PDF files online for free with GiantPDF.';

  const schemas: Record<string, unknown>[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name,
      url: pageUrl,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description,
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
    },
  ];

  if (props.steps && props.steps.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: `How to Use ${name}`,
      description,
      step: props.steps.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: step.description,
      })),
    });
  }

  if (props.faqs && props.faqs.length > 0) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: props.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  return schemas;
}

export function SeoSchema(props: SeoSchemaProps) {
  useEffect(() => {
    const payloads = generateJsonLdPayloads(props);
    document.head
      .querySelectorAll('script[data-giantpdf-schema-component="true"]')
      .forEach((node) => node.remove());

    for (const schema of payloads) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-giantpdf-schema-component', 'true');
      script.textContent = JSON.stringify(schema);
      document.head.appendChild(script);
    }

    return () => {
      document.head
        .querySelectorAll('script[data-giantpdf-schema-component="true"]')
        .forEach((node) => node.remove());
    };
  }, [props.tool, props.routePath, props.appName, props.description, props.url, props.faqs, props.steps]);

  return null;
}
