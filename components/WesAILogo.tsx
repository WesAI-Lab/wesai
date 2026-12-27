import React, { useId } from 'react';

interface WesAILogoProps {
  size?: 'small' | 'medium' | 'large' | 'xl';
  variant?: 'icon' | 'full';
  className?: string;
}

const WesAILogo: React.FC<WesAILogoProps> = ({ size = 'medium', variant = 'icon', className = '' }) => {
  const uniqueId = useId();
  const gradientId = `${uniqueId}-brand-gradient`;

  // Dimensions mapping
  const iconSizes = {
    small: { width: 32, height: 32 },
    medium: { width: 48, height: 48 },
    large: { width: 96, height: 96 },
    xl: { width: 128, height: 128 }
  };

  const fullSizes = {
    small: { width: 96, height: 30 },
    medium: { width: 128, height: 40 },
    large: { width: 256, height: 80 },
    xl: { width: 384, height: 120 }
  };

  const { width, height } = variant === 'full' ? fullSizes[size] : iconSizes[size];

  // Brand Kit Palette: Turquoise (#34d399) -> Vivid Azure (#22d3ee)
  const BrandGradient = () => (
    <defs>
      <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#34d399" />
        <stop offset="100%" stopColor="#22d3ee" />
      </linearGradient>
    </defs>
  );

  // Geometric W mark from /public/logo.svg
  const WMark = () => (
    <path
      fill={`url(#${gradientId})`}
      d="M20 20L40 80L50 50L60 80L80 20L70 20L50 60L30 20z"
      strokeLinejoin="round"
      strokeWidth="2"
    />
  );

  if (variant === 'full') {
    return (
      <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
        <svg viewBox="0 0 128 40" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" role="img" aria-label="WesAI">
          <BrandGradient />
          <g transform="translate(0, 2) scale(0.36)">
            <WMark />
          </g>
          <text
            x="38"
            y="27"
            fontFamily="Inter, system-ui, sans-serif"
            fontSize="22"
            fontWeight="700"
            letterSpacing="-0.02em"
            className="fill-[#020202] dark:fill-[#f3f4f7]"
          >
            Wes<tspan fill={`url(#${gradientId})`}>AI</tspan>
          </text>
        </svg>
      </div>
    );
  }

  // Icon Variant
  return (
    <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full" aria-hidden="true" focusable="false">
        <BrandGradient />
        <WMark />
      </svg>
    </div>
  );
};

export default WesAILogo;