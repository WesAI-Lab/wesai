import React, { memo, useState, useEffect } from 'react';
import clsx from 'clsx';

interface UserAvatarProps {
  src?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  onClick?: () => void;
}

const UserAvatar: React.FC<UserAvatarProps> = ({ 
  src, 
  name = 'User', 
  size = 'md', 
  className,
  onClick
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const sizeClasses = {
    sm: 'w-6 h-6 text-[10px]',
    md: 'w-8 h-8 text-xs',
    lg: 'w-14 h-14 text-xl',
    xl: 'w-20 h-20 text-2xl'
  };

  const trimmedName = (name || 'U').trim();
  const initial = trimmedName ? trimmedName[0].toUpperCase() : 'U';
  const showImage = Boolean(src) && !imgFailed;

  const avatarContent = showImage ? (
    <img 
      src={src!} 
      alt={`${trimmedName} profile photo`}
      className="w-full h-full object-cover"
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setImgFailed(true)}
    />
  ) : (
    <div className="w-full h-full bg-gradient-to-br from-[#047857] to-[#0e7490] flex items-center justify-center text-white font-semibold select-none">
      {initial}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`Open ${trimmedName}'s profile`}
        className={clsx(
          "relative block shrink-0 rounded-full overflow-hidden border border-zinc-200 dark:border-white/10 transition-all cursor-pointer group hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]",
          sizeClasses[size],
          className
        )}
      >
        {avatarContent}
      </button>
    );
  }

  return (
    <div 
      className={clsx(
        "relative shrink-0 rounded-full overflow-hidden border border-zinc-200 dark:border-white/10 transition-all",
        sizeClasses[size],
        className
      )}
    >
      {avatarContent}
    </div>
  );
};

export default memo(UserAvatar);