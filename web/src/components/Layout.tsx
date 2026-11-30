import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { useTheme } from '../context/ThemeContext';
import { WebphoneProvider, useWebphone } from '../context/WebphoneContext';
import { WebphoneWidget } from './WebphoneWidget';
import { useApiData } from '../hooks/useApiData';
import { initials } from '../lib/format';
import type { Stats } from '../lib/types';
import { BotIcon, ChatIcon, ClockIcon, LogoutIcon, MoonIcon, PhoneIcon, QueueIcon, ServerIcon, SmartphoneIcon, SunIcon, UsersIcon } from './Icons';

const emptyStats: Stats = {
  waiting: 0,
  assigned: 0,
  bots: 0,
  closedToday: 0,
  mine: 0,
  analysesPending: 0,
  longestWaitMinutes: 0,
  agent: { mode: '...', model: '', queue: { active: 0, waiting: 0, chats: 0 } },
};

function navClass({ isActive }: { isActive: boolean }) {
  return [
    'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition',
    isActive
      ? 'bg-[var(--primary-color)] text-white shadow-sm font-semibold'
      : 'text-slate-300 hover:bg-white/10 hover:text-white',
  ].join(' ');
}

function LayoutContent() {
  const { user, logout } = useAuth();
  const { connected } = useRealtime();
  const { isDark, toggleTheme } = useTheme();
  const { data: stats } = useApiData<Stats>('/consultant/stats', emptyStats);
  const { audioUnlocked, unlockAudio, notificationGranted, requestNotificationPermission } = useWebphone();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex h-full min-h-screen bg-slate-100 dark:bg-[#0a131f] transition-colors duration-200">
      <aside className="w-64 border-r border-slate-200 dark:border-white/10 bg-[#001726] flex flex-col p-4 text-white">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src="/sismasalud.png" alt="SismaSalud" className="h-7 w-auto object-contain" />
          </div>
          <span className="rounded bg-[#06a1b9]/20 border border-[#06a1b9]/40 px-2 py-0.5 text-[10px] text-[#80deea] font-bold tracking-wider">STAFF</span>
        </div>

        {/* Theme Switcher similar a SismaSalud (Modo Diurno / Modo Nocturno) */}
        <div className="mb-4 flex items-center justify-between rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs">
          <span className="text-slate-300 font-medium">Tema Sisma</span>
          <button
            type="button"
            onClick={toggleTheme}
            id="theme-icon"
            title={isDark ? 'Modo Diurno' : 'Modo Nocturno'}
            className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-[#80deea] hover:bg-white/20 transition cursor-pointer"
          >
            {isDark ? (
              <>
                <SunIcon width={14} height={14} className="text-amber-300" />
                <span>Diurno</span>
              </>
            ) : (
              <>
                <MoonIcon width={14} height={14} className="text-[#80deea]" />
                <span>Nocturno</span>
              </>
            )}
          </button>
        </div>

        <nav className="space-y-1">
          <NavLink to="/" end className={navClass}>
            <ChatIcon />
            Conversaciones
            {stats.assigned > 0 && (
              <span className="ml-auto rounded-full bg-[var(--primary-color)] px-2 py-0.5 text-xs font-bold text-white shadow-sm">
                {stats.assigned}
              </span>
            )}
          </NavLink>

          <NavLink to="/cola" className={navClass}>
            <QueueIcon />
            Cola de espera
            {stats.waiting > 0 && (
              <span className="ml-auto rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-300">
                {stats.waiting}
              </span>
            )}
          </NavLink>

          <NavLink to="/mios" className={navClass}>
            <ChatIcon />
            Mis casos
          </NavLink>

          <NavLink to="/agente" className={navClass}>
            <BotIcon />
            Asistente Técnico
          </NavLink>

          {user?.role === 'ADMIN' && (
            <>
              <div className="pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Administración
              </div>

              <NavLink to="/telefonia" className={navClass}>
                <PhoneIcon />
                Telefonía (PBX)
              </NavLink>

              <NavLink to="/telefonia/auditoria" className={navClass}>
                <ClockIcon />
                Monitor de Llamadas
              </NavLink>

              <NavLink to="/entornos" className={navClass}>
                <ServerIcon />
                Entornos
              </NavLink>

              <NavLink to="/clientes" className={navClass}>
                <SmartphoneIcon />
                Clientes
              </NavLink>

              <NavLink to="/horarios" className={navClass}>
                <ClockIcon />
                Horario
              </NavLink>

              <NavLink to="/equipo" className={navClass}>
                <UsersIcon />
                Equipo
              </NavLink>
            </>
          )}
        </nav>

        {/* Estado Agente Sisma y WebSocket */}
        <div className="mt-4 rounded-xl bg-white/5 border border-white/10 p-3 text-[11px] text-slate-300 space-y-1.5">
          <div className="flex items-center justify-between">
            <span>Asistente Sisma</span>
            <span className="flex items-center gap-1 font-semibold text-[#a5c31c]">
              <span className="h-2 w-2 rounded-full bg-[#a5c31c] animate-pulse" />
              {stats.agent.mode}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Modelo</span>
            <span className="max-w-[110px] truncate font-medium text-slate-200">
              {stats.agent.model || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Tiempo real</span>
            <span
              className={`font-semibold ${connected ? 'text-[#a5c31c]' : 'text-amber-300'}`}
            >
              {connected ? 'conectado' : 'reconectando'}
            </span>
          </div>
        </div>

        {/* Webphone Ext. 101 - Softphone Integrado */}
        <div className="mt-3">
          <WebphoneWidget />
        </div>

        <div className="mt-auto pt-4">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1d71b6] text-xs font-bold text-white shadow-sm">
              {initials(user?.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{user?.name}</p>
              <p className="truncate text-[11px] text-slate-400">{user?.role.toLowerCase()}</p>
            </div>
            <button
              onClick={handleLogout}
              title="Cerrar sesión"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <LogoutIcon width={16} height={16} />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-slate-100 dark:bg-[#0a131f] text-slate-800 dark:text-[#E0F7FA] transition-colors duration-200">
        {user?.sipExtension && (!audioUnlocked || !notificationGranted) && (
          <div className="bg-gradient-to-r from-amber-600 via-sky-700 to-emerald-700 text-white px-4 py-2.5 shadow-md flex items-center justify-between z-30 animate-fade-in">
            <div className="flex items-center gap-2.5">
              <span className="text-xl animate-bounce">🔔</span>
              <div>
                <p className="text-xs font-bold leading-tight">
                  Activa el sonido y alertas de Windows para tu Extensión {user.sipExtension}
                </p>
                <p className="text-[11px] text-white/90 leading-tight">
                  Haz 1 clic aquí para que el timbre suene fuerte y salgan las notificaciones aunque estés en otra pestaña o minimizado.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                requestNotificationPermission();
              }}
              className="rounded-xl bg-white text-slate-900 px-4 py-1.5 text-xs font-black shadow-lg hover:bg-slate-100 transition active:scale-95 cursor-pointer shrink-0 ml-4 flex items-center gap-1.5"
            >
              <svg className="w-4 h-4 text-amber-500 fill-current" viewBox="0 0 24 24"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"/></svg>
              <span>Activar Sonido y Alertas</span>
            </button>
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}

export function Layout() {
  return (
    <WebphoneProvider>
      <LayoutContent />
    </WebphoneProvider>
  );
}
