import { initials } from '../format';

interface AvatarProps {
  name?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'user' | 'bot' | 'consultant';
}

export function Avatar({ name, size = 'md', variant = 'user' }: AvatarProps) {
  const sizeClasses = {
    sm: 'w-7 h-7 text-xs',
    md: 'w-9 h-9 text-sm',
    lg: 'w-11 h-11 text-base',
    xl: 'w-14 h-14 text-lg',
  }[size];

  if (variant === 'bot') {
    return (
      <div
        className={`${sizeClasses} rounded-full flex items-center justify-center bg-gradient-to-tr from-[#06a1b9] to-[#80deea] text-white shadow-sm font-bold flex-shrink-0`}
      >
        🤖
      </div>
    );
  }

  if (variant === 'consultant') {
    return (
      <div
        className={`${sizeClasses} rounded-full flex items-center justify-center bg-gradient-to-tr from-[#1d71b6] to-[#06a1b9] text-white shadow-sm font-semibold flex-shrink-0`}
      >
        {initials(name)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} rounded-full flex items-center justify-center bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold shadow-sm flex-shrink-0`}
    >
      {initials(name)}
    </div>
  );
}
