type BrandLogoVariant = 'mark' | 'full' | 'mono' | 'inverted';
type BrandLogoSize = 'sm' | 'md' | 'lg' | 'xl';

interface BrandLogoProps {
  variant?: BrandLogoVariant;
  size?: BrandLogoSize;
  subtitle?: string;
  className?: string;
}

const SIZE_PX: Record<BrandLogoSize, number> = {
  sm: 28,
  md: 34,
  lg: 40,
  xl: 56,
};

export function BrandLogo({ variant = 'mark', size = 'md', subtitle, className = '' }: BrandLogoProps) {
  const px = SIZE_PX[size];
  const isMono = variant === 'mono';
  const isInverted = variant === 'inverted';
  const showWordmark = variant === 'full';

  const bgFill = isInverted ? '#f7f9f8' : '#06525c';
  const strokeMain = isMono ? '#111111' : isInverted ? '#04383f' : '#f7f9f8';
  const strokeAccent = isMono ? '#111111' : isInverted ? '#06525c' : '#f7f9f8';
  const spineTint = isInverted ? '#06525c' : '#f7f9f8';
  const spineOpacity = isInverted ? 0.14 : 0.22;

  const markSvg = (
    <svg
      width={px}
      height={px}
      viewBox="0 0 36 36"
      fill="none"
      className={`shrink-0 ${showWordmark ? '' : className}`}
      role={showWordmark ? undefined : 'img'}
      aria-label={showWordmark ? undefined : 'CaixaFácil'}
      aria-hidden={showWordmark ? true : undefined}
    >
      {isMono ? (
        <rect x="1.25" y="1.25" width="33.5" height="33.5" rx="8" stroke="#111111" strokeWidth="2" />
      ) : (
        <>
          <rect width="36" height="36" rx="9" fill={bgFill} />
          <rect x="9.5" y="9" width="3" height="18" rx="1" fill={spineTint} fillOpacity={spineOpacity} />
        </>
      )}
      <rect
        x="8.5"
        y="8"
        width="19"
        height="20"
        rx="3"
        stroke={strokeMain}
        strokeWidth={isMono ? 2 : 2.2}
        strokeLinejoin="round"
      />
      <line x1="13" y1="8.5" x2="13" y2="27.5" stroke={strokeMain} strokeWidth={isMono ? 1.9 : 2} />
      <line x1="16" y1="13.5" x2="24" y2="13.5" stroke={strokeMain} strokeWidth={isMono ? 2 : 2.2} strokeLinecap="round" />
      <path
        d="M16 20.5L18.8 23.2L24.2 17.5"
        stroke={strokeAccent}
        strokeWidth={isMono ? 2.2 : 2.3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (!showWordmark) {
    return markSvg;
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      {markSvg}
      <div>
        <span className="block text-base font-bold leading-tight tracking-tight" style={{ color: 'var(--p-ink-strong)' }}>
          Caixa<span style={{ color: 'var(--p-ink)' }}>Fácil</span>
        </span>
        {subtitle && (
          <span className="hidden text-xs sm:block" style={{ color: 'var(--p-muted)' }}>
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
