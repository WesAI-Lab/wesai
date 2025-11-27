import React, { useId } from 'react';

interface WesAILogoProps {
  size?: 'small' | 'medium' | 'large' | 'xl';
  variant?: 'icon' | 'full';
  className?: string;
}

const WesAILogo: React.FC<WesAILogoProps> = ({ size = 'medium', variant = 'icon', className = '' }) => {
  const uniqueId = useId();
  const gradientIdLight = `${uniqueId}-light`;
  const gradientIdDark = `${uniqueId}-dark`;
  
  // Dimensions mapping
  const iconSizes = {
    small: { width: 32, height: 32 },
    medium: { width: 48, height: 48 },
    large: { width: 96, height: 96 },
    xl: { width: 128, height: 128 }
  };

  const fullSizes = {
    small: { width: 90, height: 30 },
    medium: { width: 120, height: 40 },
    large: { width: 240, height: 80 },
    xl: { width: 360, height: 120 }
  };

  const { width, height } = variant === 'full' ? fullSizes[size] : iconSizes[size];

  // We define two gradients: 
  // 1. A deeper, more saturated one for Light Mode (Contrast)
  // 2. A brighter, pastel-neon one for Dark Mode (Glow)
  const Gradients = () => (
    <defs>
      <linearGradient id={gradientIdLight} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#2563EB" /> {/* Blue 600 */}
        <stop offset="50%" stopColor="#7C3AED" /> {/* Violet 600 */}
        <stop offset="100%" stopColor="#DB2777" /> {/* Pink 600 */}
      </linearGradient>
      <linearGradient id={gradientIdDark} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#60A5FA" /> {/* Blue 400 */}
        <stop offset="50%" stopColor="#A78BFA" /> {/* Violet 400 */}
        <stop offset="100%" stopColor="#EC4899" /> {/* Pink 400 */}
      </linearGradient>
    </defs>
  );

  const LogoPath = ({ fillId, opacityMultiplier = 1 }: { fillId: string, opacityMultiplier?: number }) => (
    <>
       {/* AI Brain Icon */}
       <path d="M15 8C15 6.89543 15.8954 6 17 6H23C24.1046 6 25 6.89543 25 8V12C25 13.1046 24.1046 14 23 14H17C15.8954 14 15 13.1046 15 12V8Z" fill={`url(#${fillId})`} opacity={0.9 * opacityMultiplier}/>
          
       {/* Neural Network Nodes */}
       <circle cx="12" cy="20" r="2" fill={`url(#${fillId})`} opacity={0.6 * opacityMultiplier}/>
       <circle cx="20" cy="20" r="3" fill={`url(#${fillId})`}/>
       <circle cx="28" cy="20" r="2" fill={`url(#${fillId})`} opacity={0.6 * opacityMultiplier}/>
       
       {/* Connecting Lines */}
       <path d="M14 20H18M22 20H26" stroke={`url(#${fillId})`} strokeWidth="1.5" strokeLinecap="round" opacity={0.7 * opacityMultiplier}/>
    </>
  );

  if (variant === 'full') {
    return (
      <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
        <svg viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <Gradients />
          
          {/* Light Mode Layer */}
          <g className="dark:hidden">
             <LogoPath fillId={gradientIdLight} />
             <text x="35" y="26" fontFamily="Inter, system-ui, sans-serif" fontSize="22" fontWeight="700" fill={`url(#${gradientIdLight})`}>WesAI</text>
          </g>

          {/* Dark Mode Layer */}
          <g className="hidden dark:block">
             <LogoPath fillId={gradientIdDark} />
             <text x="35" y="26" fontFamily="Inter, system-ui, sans-serif" fontSize="22" fontWeight="700" fill={`url(#${gradientIdDark})`}>WesAI</text>
          </g>
        </svg>
      </div>
    );
  }

  // Icon Variant
  return (
    <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
      <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <Gradients />
        
        {/* Light Mode Layer */}
        <g className="dark:hidden">
            <circle cx="16" cy="16" r="15" stroke={`url(#${gradientIdLight})`} strokeWidth="1.5" strokeOpacity="0.15" fill="none"/>
            <rect x="12" y="10" width="8" height="6" rx="1.5" fill={`url(#${gradientIdLight})`} opacity="0.9"/>
            <circle cx="10" cy="20" r="1.5" fill={`url(#${gradientIdLight})`} opacity="0.7"/>
            <circle cx="16" cy="20" r="2" fill={`url(#${gradientIdLight})`}/>
            <circle cx="22" cy="20" r="1.5" fill={`url(#${gradientIdLight})`} opacity="0.7"/>
            <path d="M11.5 20H14.5M17.5 20H20.5" stroke={`url(#${gradientIdLight})`} strokeWidth="1" strokeLinecap="round" opacity="0.8"/>
        </g>

        {/* Dark Mode Layer */}
        <g className="hidden dark:block">
            <circle cx="16" cy="16" r="15" stroke={`url(#${gradientIdDark})`} strokeWidth="1.5" strokeOpacity="0.3" fill="none"/>
            <rect x="12" y="10" width="8" height="6" rx="1.5" fill={`url(#${gradientIdDark})`} opacity="0.9"/>
            <circle cx="10" cy="20" r="1.5" fill={`url(#${gradientIdDark})`} opacity="0.7"/>
            <circle cx="16" cy="20" r="2" fill={`url(#${gradientIdDark})`}/>
            <circle cx="22" cy="20" r="1.5" fill={`url(#${gradientIdDark})`} opacity="0.7"/>
            <path d="M11.5 20H14.5M17.5 20H20.5" stroke={`url(#${gradientIdDark})`} strokeWidth="1" strokeLinecap="round" opacity="0.8"/>
        </g>
      </svg>
    </div>
  );
};

export default WesAILogo;