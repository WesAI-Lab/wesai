import React, { useId } from 'react';

interface WesAILogoProps {
  size?: 'small' | 'medium' | 'large' | 'xl';
  variant?: 'icon' | 'full';
  className?: string;
}

const WesAILogo: React.FC<WesAILogoProps> = ({ size = 'medium', variant = 'icon', className = '' }) => {
  const gradientId = useId();
  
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

  // Gradients from logo-system.svg
  const Gradients = () => (
    <defs>
      <linearGradient id={`${gradientId}-primary`} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#3B82F6" />
        <stop offset="50%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#DB2777" />
      </linearGradient>
      <linearGradient id={`${gradientId}-light`} x1="0%" y1="0%" x2="100%" y2="100%">
         <stop offset="0%" stopColor="#60A5FA" />
         <stop offset="50%" stopColor="#A78BFA" />
         <stop offset="100%" stopColor="#EC4899" />
      </linearGradient>
    </defs>
  );

  if (variant === 'full') {
    // Standard Main Logo (120x40)
    return (
      <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
        <svg viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
          <Gradients />
          {/* AI Brain Icon */}
          <path d="M15 8C15 6.89543 15.8954 6 17 6H23C24.1046 6 25 6.89543 25 8V12C25 13.1046 24.1046 14 23 14H17C15.8954 14 15 13.1046 15 12V8Z" fill={`url(#${gradientId}-primary)`} opacity="0.9"/>
          
          {/* Neural Network Nodes */}
          <circle cx="12" cy="20" r="2" fill={`url(#${gradientId}-primary)`} opacity="0.6"/>
          <circle cx="20" cy="20" r="3" fill={`url(#${gradientId}-primary)`}/>
          <circle cx="28" cy="20" r="2" fill={`url(#${gradientId}-primary)`} opacity="0.6"/>
          
          {/* Connecting Lines */}
          <path d="M14 20H18M22 20H26" stroke={`url(#${gradientId}-primary)`} strokeWidth="1.5" strokeLinecap="round" opacity="0.7"/>
          
          {/* Text: WesAI */}
          <text x="35" y="26" fontFamily="Inter, system-ui, sans-serif" fontSize="22" fontWeight="700" fill="currentColor" className="text-zinc-900 dark:text-gray-100">WesAI</text>
        </svg>
      </div>
    );
  }

  // Standard Icon (32x32 based on Dark Mode Favicon structure)
  return (
    <div className={`relative flex-shrink-0 select-none ${className}`} style={{ width, height }}>
      <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <Gradients />
        {/* Background Circle - Using current color or standardized dark fill if preferred. 
            Here we use a subtle stroke to match the refined look from the old sidebar */}
        <circle cx="16" cy="16" r="15" stroke={`url(#${gradientId}-primary)`} strokeWidth="1.5" strokeOpacity="0.3" fill="none"/>
        
        {/* AI Brain Icon */}
        <rect x="12" y="10" width="8" height="6" rx="1.5" fill={`url(#${gradientId}-primary)`} opacity="0.9"/>
        
        {/* Neural Network Nodes */}
        <circle cx="10" cy="20" r="1.5" fill={`url(#${gradientId}-primary)`} opacity="0.7"/>
        <circle cx="16" cy="20" r="2" fill={`url(#${gradientId}-primary)`}/>
        <circle cx="22" cy="20" r="1.5" fill={`url(#${gradientId}-primary)`} opacity="0.7"/>
        
        {/* Connections */}
        <path d="M11.5 20H14.5M17.5 20H20.5" stroke={`url(#${gradientId}-primary)`} strokeWidth="1" strokeLinecap="round" opacity="0.8"/>
      </svg>
    </div>
  );
};

export default WesAILogo;