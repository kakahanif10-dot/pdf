import { Link, useParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { TOOL_BY_SLUG } from '../data/tools';
import { Workspace } from '../components/Workspace';
import { SeoContentBlock } from '../components/SeoContentBlock';
import { SeoSchema } from '../components/SeoSchema';

export function ToolPage() {
  const { toolSlug } = useParams<{ toolSlug: string }>();
  const tool = toolSlug ? TOOL_BY_SLUG.get(toolSlug) : undefined;

  if (!tool) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
        <h1 className="font-display text-3xl font-bold text-[#33333B]">PDF Tool Not Found</h1>
        <p className="text-[#52525B]">
          The page you requested does not match one of our 28 PDF tools.
        </p>
        <Link
          to="/"
          className="inline-flex px-5 py-3 bg-[#E5322D] hover:bg-[#C92622] text-white text-sm font-semibold rounded-xl transition-colors"
        >
          Return to GiantPDF Tools
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16 sm:pt-12 sm:pb-20">
      <SeoSchema tool={tool} />
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-neutral-500 mb-6">
        <Link to="/" className="hover:text-[#E5322D]">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{tool.category}</span>
        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="font-semibold text-[#33333B]">{tool.name}</span>
      </nav>

      {/* Tool Heading */}
      <div className="max-w-4xl mb-8">
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#33333B] text-balance">
          {tool.h1}
        </h1>
        <p className="mt-3 text-base sm:text-lg text-[#52525B] leading-relaxed text-balance">
          {tool.heroLead}
        </p>
      </div>

      {/* Interactive Tool Workspace */}
      <Workspace tool={tool} />

      {/* On-Page Technical SEO Block (3-Step Guide, 6 Highlights, FAQs, Related Matrix) */}
      <SeoContentBlock tool={tool} />
    </main>
  );
}
