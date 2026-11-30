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
        className={`${sizeClasses} rounded-full flex items-center justify-center bg-gradient-to-tr from-[#004d73] to-[#06a1b9] text-white shadow-sm font-bold flex-shrink-0`}
        title="Asistente SismaSalud"
      >
        <svg fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" className="w-4 h-4">
          <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
          <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
        </svg>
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
