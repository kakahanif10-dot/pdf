import {
  PDF_TOOLS,
  TOOL_BY_SLUG,
  TOOL_CATEGORIES,
  getRelatedTools,
  type PdfToolDefinition,
  type ToolCategory,
  type ToolFaqItem,
  type ToolFeatureItem,
  type ToolStepItem,
} from '../data/tools.ts';

export type ToolConfig = PdfToolDefinition;

export {
  PDF_TOOLS as TOOLS_CONFIG,
  TOOL_CATEGORIES,
  TOOL_BY_SLUG,
  getRelatedTools,
};

export function getToolBySlug(slug: string): ToolConfig | undefined {
  return TOOL_BY_SLUG.get(slug);
}
