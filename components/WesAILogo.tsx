import React from 'react';

interface WesAILogoProps {
  size?: 'small' | 'medium' | 'large';
  className?: string;
}

const WesAILogo: React.FC<WesAILogoProps> = ({ size = 'medium', className = '' }) => {
  const dimensions = {
    small: { width: 40, height: 40 },
    medium: { width: 60, height: 60 },
    large: { width: 120, height: 120 }
  };

  const { width, height } = dimensions[size];

  return (
    <div className={`relative flex-shrink-0 ${className}`} style={{ width, height }}>
      <svg viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <defs>
          <linearGradient id={`wesai-logo-gradient-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="50%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#DB2777" />
          </linearGradient>
        </defs>
        {/* Background */}
        <circle cx="20" cy="20" r="19" stroke={`url(#wesai-logo-gradient-${size})`} strokeWidth="1" strokeOpacity="0.3" fill="none"/>
        
        {/* Icon Group */}
        <g transform="translate(0, 0)"> 
          <path d="M15 12C15 10.8954 15.8954 10 17 10H23C24.1046 10 25 10.8954 25 12V16C25 17.1046 24.1046 18 23 18H17C15.8954 18 15 17.1046 15 16V12Z" fill={`url(#wesai-logo-gradient-${size})`} opacity="0.9"/>
          <circle cx="12" cy="24" r="2" fill={`url(#wesai-logo-gradient-${size})`} opacity="0.6"/>
          <circle cx="20" cy="24" r="3" fill={`url(#wesai-logo-gradient-${size})`}/>
          <circle cx="28" cy="24" r="2" fill={`url(#wesai-logo-gradient-${size})`} opacity="0.6"/>
          <path d="M14 24H18M22 24H26" stroke={`url(#wesai-logo-gradient-${size})`} strokeWidth="1.5" strokeLinecap="round" opacity="0.7"/>
        </g>
      </svg>
    </div>
  );
};

export default WesAILogo;
