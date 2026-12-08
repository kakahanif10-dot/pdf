import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ArrowRight, Upload, SlidersHorizontal, Download } from 'lucide-react';
import { PdfToolDefinition, getRelatedTools } from '../data/tools';
import { ToolIcon } from './ToolIcon';

export function SeoContentBlock({ tool }: { tool: PdfToolDefinition }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const related = getRelatedTools(tool);
  const stepIcons = [Upload, SlidersHorizontal, Download];

  return (
    <div className="mt-16 space-y-16">
      {/* 3-Step Visual Guide */}
      <section aria-labelledby="how-to-heading" className="pt-2">
        <div className="max-w-3xl mb-8">
          <h2 id="how-to-heading" className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] text-balance">
            How to {tool.name} Online in Three Steps
          </h2>
          <p className="mt-2 text-slate-600 text-base text-balance">
            Complete your {tool.name.toLowerCase()} workflow without installing desktop software or registering an account.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tool.steps.map((step, idx) => {
            const StepIcon = stepIcons[idx] || Upload;
            return (
              <div
                key={step.title}
                className="p-6 rounded-xl bg-white border border-slate-200 flex flex-col gap-3"
              >
                <div className="w-10 h-10 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center">
                  <StepIcon className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#0F172A]">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6 Feature Highlights */}
      <section aria-labelledby="features-heading">
        <div className="max-w-2xl mb-8">
          <h2 id="features-heading" className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A] text-balance">
            Built for Speed, Precision, and Document Privacy
          </h2>
          <p className="mt-2 text-slate-600 text-base">
            Every GiantPDF utility follows strict browser-first engineering standards.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {tool.features.map((feat, idx) => (
            <div key={feat.title} className="p-6 bg-white border border-slate-200 rounded-xl">
              <div className="text-xs font-mono font-semibold text-[#1E3A8A] mb-2 tabular-nums">
                0{idx + 1}.
              </div>
              <h3 className="font-display text-lg font-semibold text-[#0F172A] mb-2">{feat.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{feat.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tool-Specific FAQ Accordion */}
      <section aria-labelledby="faq-heading" className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10">
        <div className="max-w-2xl mb-8">
          <h2 id="faq-heading" className="font-display text-2xl sm:text-3xl font-bold text-[#0F172A]">
            {tool.name} Frequently Asked Questions
          </h2>
          <p className="mt-2 text-slate-600 text-base">
            Answers to common security, quality, and workflow questions for {tool.name}.
          </p>
        </div>

        <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
          {tool.faqs.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-left hover:text-[#1E3A8A] transition-colors"
                >
                  <span className="font-display text-base font-semibold text-[#0F172A]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 shrink-0 text-slate-500 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#1E3A8A]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="pb-5 pr-8 text-sm text-slate-600 leading-relaxed">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Internal Linking Matrix: Related PDF Tools */}
      <section aria-labelledby="related-heading">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 id="related-heading" className="font-display text-2xl font-bold text-[#0F172A]">
              Related PDF Tools
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Continue your workflow across our complete 28-tool document suite.
            </p>
          </div>
          <Link
            to="/#tools-directory"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap shrink-0"
          >
            Browse all 28 tools
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {related.map((rel) => (
            <Link
              key={rel.slug}
              to={`/${rel.slug}`}
              className="group p-5 bg-white border border-slate-200 hover:border-[#1E3A8A] rounded-xl transition-colors flex items-start gap-4"
            >
              <div
                className={`w-10 h-10 rounded-lg shrink-0 flex items-center justify-center ${
                  rel.accent === 'coral'
                    ? 'bg-[#EF4444]/10 text-[#EF4444]'
                    : 'bg-[#1E3A8A]/10 text-[#1E3A8A]'
                }`}
              >
                <ToolIcon name={rel.iconName} className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display font-semibold text-[#0F172A] group-hover:text-[#1E3A8A] transition-colors">
                  {rel.name}
                </div>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">{rel.shortDesc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
