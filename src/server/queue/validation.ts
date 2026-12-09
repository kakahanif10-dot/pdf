import path from 'node:path';

const extensions: Record<string, string[]> = {
  'pdf-to-word': ['.pdf'], 'compress-pdf': ['.pdf'], 'ocr-pdf': ['.pdf'],
  'word-to-pdf': ['.doc', '.docx'], 'excel-to-pdf': ['.xls', '.xlsx'],
  'powerpoint-to-pdf': ['.ppt', '.pptx'],
};
const profiles = new Set(['screen', 'ebook', 'printer', 'prepress']);
const languages = new Set(['eng', 'deu', 'fra', 'spa', 'por', 'ita']);
export const MAX_INPUT_BYTES = 50 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 200 * 1024 * 1024;

export function validateJob(operation: string, filename: string, profile = 'printer', language = 'eng') {
  const extension = path.extname(filename).toLowerCase();
  if (!Object.hasOwn(extensions, operation) || !extensions[operation].includes(extension)) throw new Error('Unsupported operation or input extension.');
  if (!profiles.has(profile) || !languages.has(language)) throw new Error('Unsupported conversion option.');
  return { operation, extension, profile, language };
}

export function outputExtension(operation: string) {
  return operation === 'pdf-to-word' ? '.docx' : '.pdf';
}

export function jobPrefix(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid job ID.');
  return `conversion-jobs/${id}/`;
}
