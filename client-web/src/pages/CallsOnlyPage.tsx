import { useState } from 'react';
import { useSession } from '../context/SessionContext';
import { useRealtime } from '../context/RealtimeContext';
import { useTheme } from '../context/ThemeContext';
import { Avatar } from '../components/Avatar';
import { StandbyCallModal } from '../components/StandbyCallModal';
import { useSupportSchedule } from '../hooks/useSupportSchedule';

export function CallsOnlyPage() {
  const { user, logout } = useSession();
  const { connected } = useRealtime();
  const { isDark, toggleTheme } = useTheme();
  const [callModalOpen, setCallModalOpen] = useState(false);
  const { isConventional, callLabel, callActionText, bannerTitle } = useSupportSchedule();

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-[#0a131f] overflow-y-auto">
      <StandbyCallModal
        isOpen={callModalOpen}
        onClose={() => setCallModalOpen(false)}
        isConventional={isConventional}
      />

      {/* Encabezado Superior */}
      <header className="flex-shrink-0 bg-white dark:bg-[#121f33] border-b border-slate-200 dark:border-[#1a2d47] px-4 py-3 shadow-xs">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={user?.name} size="md" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                <span className="truncate">{user?.name || 'Cliente SismaSalud'}</span>
                {connected && (
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0"
                    title="Conectado en tiempo real"
                  />
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user?.email}
                {user?.phone ? ` · 📞 ${user.phone}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1a2d48] text-slate-600 dark:text-slate-300 cursor-pointer"
              title="Cambiar tema"
            >
              {isDark ? '☀️' : '🌙'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-[#1a2d48] dark:hover:bg-rose-950/30 text-slate-600 hover:text-rose-600 dark:text-slate-300 text-xs font-semibold transition cursor-pointer"
            >
              Salir
            </button>
          </div>
        </div>
      </header>

      {/* Contenido Central Solo Llamadas */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#142236] border border-slate-200/80 dark:border-[#1d314d] p-6 sm:p-8 shadow-xl shadow-slate-200/40 dark:shadow-none text-center">
          <img
            src="/sismasalud.png"
            alt="SismaSalud"
            className="h-9 mx-auto object-contain mb-4"
          />

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider mb-4 ${
              isConventional
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${isConventional ? 'bg-emerald-500' : 'bg-amber-500'}`} />
            {callLabel}
          </span>

          <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            {bannerTitle}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
            Conéctate por audio directo desde tu navegador o celular con nuestro equipo de soporte técnico.
          </p>

          <button
            type="button"
            onClick={() => setCallModalOpen(true)}
            className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#002b49] via-[#06a1b9] to-[#00838f] hover:brightness-110 active:scale-[0.98] text-white font-bold py-4 px-5 shadow-lg shadow-[#06a1b9]/25 transition text-base cursor-pointer"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
              />
            </svg>
            <span>{callActionText}</span>
          </button>

          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-[#1c2f48] text-[11px] text-slate-400 dark:text-slate-500">
            En esta fase de preproducción la atención está habilitada exclusivamente mediante llamada directa.
          </div>
        </div>
      </main>
    </div>
  );
}
