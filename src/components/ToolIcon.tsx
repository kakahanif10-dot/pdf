import {
  Archive,
  Code2,
  Crop,
  EyeOff,
  FileOutput,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FileType,
  GitCompareArrows,
  Hash,
  Image,
  ImagePlus,
  Layers,
  LayoutGrid,
  Lock,
  Minimize2,
  MonitorPlay,
  PenTool,
  Presentation,
  RotateCw,
  ScanText,
  Scissors,
  Stamp,
  Table,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';

const ICON_MAP = {
  Layers,
  Scissors,
  Trash2,
  FileOutput,
  LayoutGrid,
  Minimize2,
  Wrench,
  ScanText,
  ImagePlus,
  FileText,
  Presentation,
  Table,
  Code2,
  Image,
  FileType,
  MonitorPlay,
  FileSpreadsheet,
  Archive,
  RotateCw,
  Hash,
  Stamp,
  Crop,
  PenTool,
  Unlock,
  Lock,
  FileSignature,
  EyeOff,
  GitCompareArrows,
} as const;

export function ToolIcon({ name, className = 'w-5 h-5' }: { name: string; className?: string }) {
  const Icon = ICON_MAP[name as keyof typeof ICON_MAP] || FileText;
  return <Icon className={className} aria-hidden="true" />;
}

interface ToolBadgeMeta {
  bg: string;
  tint: string;
  tag?: string;
}

const TOOL_BADGE_STYLE: Record<string, ToolBadgeMeta> = {
  'merge-pdf': { bg: '#F15A24', tint: '#FDE8E1' },
  'split-pdf': { bg: '#F15A24', tint: '#FDE8E1' },
  'remove-pages': { bg: '#E5322D', tint: '#FDE4E3' },
  'extract-pages': { bg: '#F15A24', tint: '#FDE8E1' },
  'organize-pdf': { bg: '#F15A24', tint: '#FDE8E1' },
  'compress-pdf': { bg: '#76B82A', tint: '#EAF5DD' },
  'repair-pdf': { bg: '#76B82A', tint: '#EAF5DD' },
  'ocr-pdf': { bg: '#76B82A', tint: '#EAF5DD' },
  'jpg-to-pdf': { bg: '#E6A21E', tint: '#FCF3DC', tag: 'JPG' },
  'word-to-pdf': { bg: '#2B6CB0', tint: '#DCE9F8', tag: 'W' },
  'powerpoint-to-pdf': { bg: '#E05328', tint: '#FCE6DE', tag: 'P' },
  'excel-to-pdf': { bg: '#2E8B57', tint: '#DFF1E7', tag: 'X' },
  'html-to-pdf': { bg: '#E6A21E', tint: '#FCF3DC', tag: 'HTML' },
  'pdf-to-jpg': { bg: '#E6A21E', tint: '#FCF3DC' },
  'pdf-to-word': { bg: '#2B6CB0', tint: '#DCE9F8', tag: 'W' },
  'pdf-to-powerpoint': { bg: '#E05328', tint: '#FCE6DE', tag: 'P' },
  'pdf-to-excel': { bg: '#2E8B57', tint: '#DFF1E7', tag: 'X' },
  'pdf-to-pdfa': { bg: '#3566B8', tint: '#DFE9F8', tag: '/A' },
  'rotate-pdf': { bg: '#8E44AD', tint: '#F0E3F5' },
  'add-page-numbers': { bg: '#8E44AD', tint: '#F0E3F5', tag: '123' },
  'watermark-pdf': { bg: '#8E44AD', tint: '#F0E3F5' },
  'crop-pdf': { bg: '#8E44AD', tint: '#F0E3F5' },
  'edit-pdf': { bg: '#8E44AD', tint: '#F0E3F5' },
  'unlock-pdf': { bg: '#3B71CA', tint: '#E1EAF8' },
  'protect-pdf': { bg: '#3B71CA', tint: '#E1EAF8' },
  'sign-pdf': { bg: '#3B71CA', tint: '#E1EAF8' },
  'redact-pdf': { bg: '#3B71CA', tint: '#E1EAF8' },
  'compare-pdf': { bg: '#3B71CA', tint: '#E1EAF8' },
};

export function ToolBadge({
  slug,
  iconName,
  size = 'md',
}: {
  slug: string;
  iconName: string;
  size?: 'sm' | 'md';
}) {
  const meta = TOOL_BADGE_STYLE[slug] || { bg: '#E5322D', tint: '#FDE4E3' };
  const isSm = size === 'sm';

  if (meta.tag) {
    const isLong = meta.tag.length > 2;
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 rounded-md font-extrabold text-white select-none ${
          isSm ? 'w-5 h-5 text-[8px]' : 'w-9 h-9 text-sm'
        }`}
        style={{ backgroundColor: meta.bg }}
        aria-hidden="true"
      >
        <span
          className="absolute -top-0.5 -left-0.5 rounded-sm opacity-90"
          style={{
            width: isSm ? 7 : 12,
            height: isSm ? 7 : 12,
            backgroundColor: meta.tint,
          }}
        />
        <span className={`relative z-10 leading-none ${isLong && !isSm ? 'text-[10px] tracking-tighter' : ''}`}>
          {isSm && isLong ? meta.tag.slice(0, 2) : meta.tag}
        </span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 rounded-md text-white select-none ${
        isSm ? 'w-5 h-5' : 'w-9 h-9'
      }`}
      style={{ backgroundColor: meta.bg }}
      aria-hidden="true"
    >
      <ToolIcon name={iconName} className={isSm ? 'w-3 h-3' : 'w-5 h-5'} />
    </span>
  );
}
