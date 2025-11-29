import React, { memo } from 'react';
import clsx from 'clsx';
import { User } from 'lucide-react';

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
  const sizeClasses = {
    sm: 'w-6 h-6 text-[10px]',
    md: 'w-8 h-8 text-xs',
    lg: 'w-14 h-14 text-xl',
    xl: 'w-20 h-20 text-2xl'
  };

  const initial = name ? name[0].toUpperCase() : 'U';

  return (
    <div 
        className={clsx(
            "relative shrink-0 rounded-full overflow-hidden border border-zinc-200 dark:border-white/10 shadow-sm transition-all",
            sizeClasses[size],
            onClick && "cursor-pointer group hover:brightness-90",
            className
        )}
        onClick={onClick}
    >
      {src ? (
        <img 
          src={src} 
          alt={name} 
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white font-bold select-none">
            {initial}
        </div>
      )}
    </div>
  );
};

export default memo(UserAvatar);