interface BrandIconProps {
  className?: string;
  surface?: 'light' | 'dark';
}

export function BrandIcon({ className = 'w-8 h-8', surface = 'light' }: BrandIconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x={surface === 'dark' ? 0.5 : 0}
        y={surface === 'dark' ? 0.5 : 0}
        width={surface === 'dark' ? 31 : 32}
        height={surface === 'dark' ? 31 : 32}
        rx="7.5"
        fill="#1E3A8A"
        stroke={surface === 'dark' ? 'rgba(255,255,255,0.22)' : 'none'}
        strokeWidth={surface === 'dark' ? 1 : 0}
      />
      <path
        d="M8.5 5.5H18.5L24.5 11.5V25.5C24.5 26.0523 24.0523 26.5 23.5 26.5H8.5C7.94772 26.5 7.5 26.0523 7.5 25.5V6.5C7.5 5.94772 7.94772 5.5 8.5 5.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M18.5 5.5L24.5 11.5H19.5C18.9477 11.5 18.5 11.0523 18.5 10.5V5.5Z"
        fill="#EF4444"
      />
      <path
        d="M18.8 15.6A4.2 4.2 0 1 0 19.7 18.2H15.8"
        stroke="#1E3A8A"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <BrandIcon className="w-8 h-8 shrink-0" surface={surface} />
      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-display text-xl font-extrabold tracking-tight whitespace-nowrap ${
            isDark ? 'text-white' : 'text-[#1E3A8A]'
          }`}
        >
          Giant<span className="text-[#EF4444]">PDF</span>
        </span>
        {showTagline && (
          <span
            className={`text-[11px] font-medium tracking-wide mt-0.5 whitespace-nowrap ${
              isDark ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            Online PDF Free
          </span>
        )}
      </span>
    </span>
  );
}
