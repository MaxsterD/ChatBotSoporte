import { useState, useEffect, useCallback } from 'react';
import { api } from '../api';
import { useSession } from '../context/SessionContext';
import { useRealtime } from '../context/RealtimeContext';
import { useTheme } from '../context/ThemeContext';
import { StatusPill } from '../components/StatusPill';
import { Avatar } from '../components/Avatar';
import { StandbyCallModal } from '../components/StandbyCallModal';
import { BusinessHoursModal } from '../components/BusinessHoursModal';
import { useSupportSchedule } from '../hooks/useSupportSchedule';
import { formatRelative } from '../format';
import type { ChatSummary, BusinessHoursStatus } from '../types';

type TabMode = 'active' | 'closed';

interface ChatListPageProps {
  onOpenChat: (chatId: string) => void;
}

export function ChatListPage({ onOpenChat }: ChatListPageProps) {
  const { user, logout } = useSession();
  const { version, connected } = useRealtime();
  const { isDark, toggleTheme } = useTheme();

  const [tab, setTab] = useState<TabMode>('active');
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [callModalOpen, setCallModalOpen] = useState(false);
  const [hoursModalOpen, setHoursModalOpen] = useState(false);
  const [hoursStatus, setHoursStatus] = useState<BusinessHoursStatus | null>(null);

  const { isConventional, callLabel, callActionText, bannerTitle } = useSupportSchedule();

  const loadChats = useCallback(async () => {
    try {
      const [chatsRes, hoursRes] = await Promise.all([
        api.listChats(),
        api.getBusinessHours().catch(() => null),
      ]);
      setChats(chatsRes.chats);
      if (hoursRes?.status) {
        setHoursStatus(hoursRes.status);
      }
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Error cargando conversaciones');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChats();
  }, [loadChats, version]);

  const handleCreateChat = async () => {
    // Si conocemos el estado de horario y está cerrado, advertir al usuario
    if (hoursStatus && !hoursStatus.isOpen && hoursStatus.enabled) {
      setHoursModalOpen(true);
      return;
    }

    setCreating(true);
    try {
      const newChat = await api.createChat();
      onOpenChat(newChat.chat.id);
    } catch (err: any) {
      if (err?.code === 'OUT_OF_BUSINESS_HOURS') {
        setHoursModalOpen(true);
      } else {
        alert(err?.message || 'No se pudo iniciar la consulta.');
      }
    } finally {
      setCreating(false);
    }
  };

  const filteredChats = chats.filter((c) =>
    tab === 'active' ? c.status !== 'CLOSED' : c.status === 'CLOSED'
  );

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-[#0a131f] overflow-hidden">
      <StandbyCallModal
        isOpen={callModalOpen}
        onClose={() => setCallModalOpen(false)}
        isConventional={isConventional}
      />
      <BusinessHoursModal
        isOpen={hoursModalOpen}
        message={hoursStatus?.message}
        scheduleText={hoursStatus?.scheduleText}
        onClose={() => setHoursModalOpen(false)}
        onCallStandby={() => setCallModalOpen(true)}
        callLabel={callLabel}
      />

      {/* Encabezado Superior */}
      <header className="flex-shrink-0 bg-white dark:bg-[#121f33] border-b border-slate-200 dark:border-[#1a2d47] px-4 py-3 shadow-xs">
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Avatar name={user?.name} size="md" />
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{user?.name || 'Cliente Sisma'}</span>
                {connected && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" title="Conectado en tiempo real" />
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {user?.email}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1c2e47] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#253c5c] transition cursor-pointer"
              title="Cambiar tema"
            >
              {isDark ? '☀️' : '🌙'}
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1c2e47] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
              title="Cerrar sesión"
            >
              🚪
            </button>
          </div>
        </div>
      </header>

      {/* BANNER DINÁMICO DE SOPORTE / STANDBY */}
      <div
        className={`flex-shrink-0 bg-gradient-to-r ${
          isConventional
            ? 'from-[#002b49] via-[#06a1b9] to-[#00838f]'
            : 'from-emerald-600 to-teal-700'
        } text-white px-4 py-2.5 shadow-sm transition-all`}
      >
        <div className="max-w-2xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-base animate-pulse">📞</span>
            <span>{bannerTitle}</span>
          </div>
          <button
            type="button"
            onClick={() => setCallModalOpen(true)}
            className={`rounded-lg bg-white ${
              isConventional ? 'text-[#002b49] hover:bg-slate-100' : 'text-emerald-800 hover:bg-emerald-50'
            } px-3 py-1 font-bold text-xs shadow-sm transition active:scale-95 cursor-pointer`}
          >
            {callActionText}
          </button>
        </div>
      </div>

      {/* Selector de pestañas */}
      <div className="flex-shrink-0 px-4 pt-3 pb-2 max-w-2xl w-full mx-auto">
        <div className="flex rounded-xl bg-slate-200/70 dark:bg-[#16253b] p-1">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition flex items-center justify-center gap-1.5 ${
              tab === 'active'
                ? 'bg-white dark:bg-[#203450] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Consultas en Curso</span>
            {chats.filter((c) => c.status !== 'CLOSED').length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#06a1b9] text-white">
                {chats.filter((c) => c.status !== 'CLOSED').length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('closed')}
            className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition ${
              tab === 'closed'
                ? 'bg-white dark:bg-[#203450] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Historial / Finalizadas
          </button>
        </div>
      </div>

      {/* Lista de Conversaciones */}
      <div className="flex-1 overflow-y-auto px-4 py-2">
        <div className="max-w-2xl mx-auto space-y-2.5">
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-solid border-[#06a1b9] border-r-transparent mb-2"></div>
              <div>Cargando conversaciones...</div>
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="py-16 text-center text-slate-400 dark:text-slate-500">
              <div className="text-4xl mb-3">💬</div>
              <div className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                {tab === 'active'
                  ? 'No tienes consultas activas'
                  : 'No hay consultas archivadas'}
              </div>
              <p className="text-xs mt-1 max-w-xs mx-auto">
                {tab === 'active'
                  ? 'Si necesitas ayuda técnica con SismaSalud, presiona "Nueva Consulta" a continuación.'
                  : 'Las consultas que des por resueltas aparecerán en este historial.'}
              </p>
            </div>
          ) : (
            filteredChats.map((chat) => (
              <div
                key={chat.id}
                onClick={() => onOpenChat(chat.id)}
                className="group rounded-2xl bg-white dark:bg-[#132136] border border-slate-200/90 dark:border-[#1c2e47] p-3.5 shadow-xs hover:border-[#06a1b9] dark:hover:border-[#06a1b9] transition cursor-pointer active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {chat.title || 'Consulta de Soporte'}
                  </h3>
                  <span className="text-[10px] text-slate-400 flex-shrink-0">
                    {formatRelative(chat.lastMessageAt || chat.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mb-2.5">
                  {chat.lastMessagePreview || 'Conversación iniciada'}
                </p>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-[#1a2c47]">
                  <StatusPill
                    status={chat.status}
                    queuePosition={chat.queuePosition}
                    consultantName={chat.consultant?.name}
                  />

                  {chat.unreadCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                      {chat.unreadCount}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Botón Flotante Inferior de Nueva Consulta */}
      <div className="flex-shrink-0 p-4 bg-white/80 dark:bg-[#121f33]/80 backdrop-blur-md border-t border-slate-200 dark:border-[#1a2d47]">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={handleCreateChat}
            disabled={creating}
            className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#002b49] via-[#06a1b9] to-[#00838f] hover:opacity-95 text-white font-bold py-3.5 px-4 shadow-lg active:scale-98 transition disabled:opacity-50 text-sm cursor-pointer"
          >
            <span>💬</span>
            <span>{creating ? 'Iniciando Consulta...' : 'Iniciar Nueva Consulta'}</span>
          </button>

          <button
            type="button"
            onClick={() => setCallModalOpen(true)}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
              isConventional ? 'bg-[#06a1b9] hover:bg-[#00838f]' : 'bg-emerald-600 hover:bg-emerald-500'
            } text-white shadow-lg active:scale-95 transition cursor-pointer text-xl flex-shrink-0`}
            title={callLabel}
          >
            📞
          </button>
        </div>
      </div>
    </div>
  );
}
