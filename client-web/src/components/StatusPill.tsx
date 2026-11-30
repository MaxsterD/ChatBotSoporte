import type { ChatStatus } from '../types';

interface StatusPillProps {
  status: ChatStatus;
  queuePosition?: number | null;
  consultantName?: string | null;
}

export function StatusPill({ status, queuePosition, consultantName }: StatusPillProps) {
  switch (status) {
    case 'BOT':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#06a1b9]/15 text-[#00838f] dark:bg-[#06a1b9]/25 dark:text-[#80deea] border border-[#06a1b9]/30">
          <span className="w-1.5 h-1.5 rounded-full bg-[#06a1b9] animate-pulse"></span>
          Asistente Virtual
        </span>
      );
    case 'WAITING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-700 dark:bg-amber-500/25 dark:text-amber-300 border border-amber-500/30">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
          En cola {queuePosition ? `(#${queuePosition})` : ''}
        </span>
      );
    case 'ASSIGNED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300 border border-emerald-500/30">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          Con asesor {consultantName ? `(${consultantName})` : ''}
        </span>
      );
    case 'CLOSED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-500/15 text-slate-600 dark:bg-slate-500/25 dark:text-slate-400 border border-slate-500/30">
          Finalizado
        </span>
      );
    default:
      return null;
  }
}
