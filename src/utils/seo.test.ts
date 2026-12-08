import test from 'node:test';
import assert from 'node:assert/strict';
import { PDF_TOOLS, TOOL_BY_SLUG } from '../data/tools';
import { buildToolSchemas, resolveRouteMeta, buildSsrHeadMarkup } from './seo';

test('all 28 requested PDF tools are registered with unique slugs', () => {
  assert.equal(PDF_TOOLS.length, 28);
  assert.equal(TOOL_BY_SLUG.size, 28);
  for (const tool of PDF_TOOLS) {
    assert.ok(tool.faqs.length >= 5, `${tool.slug} must have at least 5 FAQs`);
    assert.equal(tool.steps.length, 3, `${tool.slug} must have 3 HowTo steps`);
    assert.equal(tool.features.length, 6, `${tool.slug} must have 6 feature highlights`);
    assert.ok(tool.relatedSlugs.length >= 4, `${tool.slug} must link to related tools`);
  }
});

test('buildToolSchemas emits SoftwareApplication, FAQPage, and HowTo schemas', () => {
  const merge = TOOL_BY_SLUG.get('merge-pdf')!;
  const schemas = buildToolSchemas(merge);
  assert.equal(schemas.length, 3);
  assert.equal(schemas[0]['@type'], 'SoftwareApplication');
  assert.equal(schemas[1]['@type'], 'FAQPage');
  assert.equal(schemas[2]['@type'], 'HowTo');
});

test('resolveRouteMeta and buildSsrHeadMarkup generate canonical URLs and JSON-LD', () => {
  const meta = resolveRouteMeta('/compress-pdf');
  assert.equal(meta.canonicalUrl, 'https://giantpdf.com/compress-pdf');
  assert.ok(meta.title.includes('Compress PDF'));

  const markup = buildSsrHeadMarkup('/split-pdf');
  assert.ok(markup.includes('https://giantpdf.com/split-pdf'));
  assert.ok(markup.includes('application/ld+json'));
  assert.ok(markup.includes('FAQPage'));
});

test('static trust and commercial routes resolve distinct JSON-LD schemas', () => {
  const about = resolveRouteMeta('/about');
  assert.equal(about.schemas[0]['@type'], 'AboutPage');

  const privacy = resolveRouteMeta('/privacy-policy');
  assert.equal(privacy.schemas[0]['@type'], 'WebPage');
  assert.equal(privacy.schemas[1]['@type'], 'FAQPage');

  const terms = resolveRouteMeta('/terms');
  assert.equal(terms.schemas[0]['@type'], 'WebPage');

  const pricing = resolveRouteMeta('/pricing');
  assert.equal(pricing.schemas[0]['@type'], 'Product');
  assert.equal(pricing.schemas[1]['@type'], 'FAQPage');

  const contact = resolveRouteMeta('/contact');
  assert.equal(contact.schemas[0]['@type'], 'ContactPage');
});

