interface BusinessHoursModalProps {
  isOpen: boolean;
  message?: string;
  scheduleText?: string;
  onClose: () => void;
  onCallStandby: () => void;
  callLabel?: string;
}

export function BusinessHoursModal({
  isOpen,
  message,
  scheduleText,
  onClose,
  onCallStandby,
  callLabel,
}: BusinessHoursModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#16253b] border border-slate-200 dark:border-[#1c2f48] p-6 shadow-2xl text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-3xl">
          🌙
        </div>
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
          Fuera del Horario de Chat
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
          {message ||
            'En estos momentos nuestro equipo de chat no está en línea.'}
        </p>

        {scheduleText && (
          <div className="mb-5 rounded-xl bg-slate-100 dark:bg-[#0a131f] p-3 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800">
            🕒 Horario de atención regular:<br />
            <strong className="text-[#06a1b9] font-bold">{scheduleText}</strong>
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onCallStandby();
            }}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold py-3 px-4 shadow-lg active:scale-98 transition text-sm cursor-pointer"
          >
            <span>📞</span>
            <span>{callLabel || 'Llamada a Stand by'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold py-2.5 px-4 transition text-sm cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
