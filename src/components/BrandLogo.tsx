interface BrandIconProps {
  className?: string;
  surface?: 'light' | 'dark';
}

export function BrandIcon({ className = 'w-6 h-6' }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0`}
      fill="#E5322D"
      aria-hidden="true"
    >
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

interface BrandLogoProps {
  surface?: 'light' | 'dark';
  showTagline?: boolean;
}

export function BrandLogo({ surface = 'light', showTagline = false }: BrandLogoProps) {
  const isDark = surface === 'dark';

  return (
    <span className="inline-flex flex-col leading-none shrink-0">
      <span
        className={`inline-flex items-center gap-1 font-display text-[24px] font-black tracking-tight whitespace-nowrap ${
          isDark ? 'text-white' : 'text-[#1F1F24]'
        }`}
      >
        <span>Giant</span>
        <BrandIcon className="w-6 h-6 translate-y-[0.5px]" surface={surface} />
        <span>PDF</span>
      </span>
      {showTagline && (
        <span
          className={`text-[11px] font-medium tracking-wide mt-0.5 whitespace-nowrap ${
            isDark ? 'text-neutral-300' : 'text-neutral-500'
          }`}
        >
          Online PDF Free
        </span>
      )}
    </span>
  );
}
