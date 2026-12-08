interface BrandIconProps {
  className?: string;
  surface?: 'light' | 'dark';
}

export function BrandIcon({ className = 'w-9 h-9' }: BrandIconProps) {
  return (
    <img
      src="/assets/aistudio/Vibrant_Seven-Stripe_Color_Spectrum_05a2f09a.png"
      alt=""
      aria-hidden="true"
      width={1254}
      height={1254}
      loading="eager"
      decoding="sync"
      referrerPolicy="no-referrer"
      className={`${className} rounded-lg object-cover shrink-0`}
    />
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
      <BrandIcon className="w-9 h-9 shrink-0" surface={surface} />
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
