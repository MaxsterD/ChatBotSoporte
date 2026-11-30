import { useState, useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { io } from 'socket.io-client';
import { getApiUrl, getAccessToken } from '../lib/api';
import { useWebphone } from '../context/WebphoneContext';

export interface QueueCaller {
  position: number;
  channel: string;
  wait: string;
  callerNum?: string;
  callerName?: string;
}

export interface QueueData {
  id: string;
  name: string;
  callsWaiting: number;
  holdTime: number;
  talkTime: number;
  completed: number;
  abandoned: number;
  callers?: QueueCaller[];
}

export interface PbxExtension {
  exten: string;
  name: string;
  status: 'idle' | 'in_call' | 'ringing' | 'offline';
  statusText: string;
  channel?: string;
  callerNum?: string;
  callerName?: string;
  callStartTime?: number;
  paused: boolean;
  callsTaken: number;
}

export interface ScheduleInfo {
  activeQueue: string;
  activeQueueName: string;
  isConventional: boolean;
  activeReason: string;
  isHoliday: boolean;
  holidayName: string;
  currentTime: string;
  dayOfWeek: number;
  timezone: string;
}

export interface PbxState {
  connected: boolean;
  extensions: PbxExtension[];
  queue: QueueData;
  queues: {
    '400': QueueData;
    '500': QueueData;
  };
  schedule?: ScheduleInfo;
  timestamp: number;
}

const defaultState: PbxState = {
  connected: false,
  extensions: [],
  queue: {
    id: '400',
    name: 'Soporte Convencional',
    callsWaiting: 0,
    holdTime: 0,
    talkTime: 0,
    completed: 0,
    abandoned: 0,
    callers: [],
  },
  queues: {
    '400': {
      id: '400',
      name: 'Soporte Convencional',
      callsWaiting: 0,
      holdTime: 0,
      talkTime: 0,
      completed: 0,
      abandoned: 0,
      callers: [],
    },
    '500': {
      id: '500',
      name: 'Cola Standby',
      callsWaiting: 0,
      holdTime: 0,
      talkTime: 0,
      completed: 0,
      abandoned: 0,
      callers: [],
    },
  },
  timestamp: 0,
};

export function TelephonyQueuePage() {
  const [state, setState] = useState<PbxState>(defaultState);
  const [loading, setLoading] = useState(true);
  const [copiedNum, setCopiedNum] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const socketRef = useRef<any>(null);

  const { makeCall } = useWebphone();

  const fetchStatus = async () => {
    try {
      const token = getAccessToken();
      const res = await fetch(`${getApiUrl()}/api/telephony/status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setState(data);
        setLastUpdated(new Date());
      }
    } catch (err) {
      console.warn('[QueuePage] Error fetching queue status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();

    // Polling de seguridad cada 2.5s
    const pollInterval = setInterval(fetchStatus, 2500);

    // Conexión Socket.IO para eventos instantáneos
    const token = getAccessToken();
    const socket = io(getApiUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('telephony:status', (data: PbxState) => {
      setState(data);
      setLastUpdated(new Date());
      setLoading(false);
    });

    socket.on('telephony:call_started', () => fetchStatus());
    socket.on('telephony:call_answered', () => fetchStatus());
    socket.on('telephony:call_ended', () => fetchStatus());

    return () => {
      clearInterval(pollInterval);
      socket.disconnect();
    };
  }, []);

  const queue400 = state.queues?.['400'] || defaultState.queues['400'];
  const queue500 = state.queues?.['500'] || defaultState.queues['500'];
  const extensions = state.extensions || [];
  const schedule = state.schedule;

  // Unificar clientes en espera de ambas colas
  const allCallers: Array<QueueCaller & { queueId: string; queueName: string }> = [
    ...(queue400.callers || []).map((c) => ({
      ...c,
      queueId: '400',
      queueName: 'Soporte Convencional (Cola 400)',
    })),
    ...(queue500.callers || []).map((c) => ({
      ...c,
      queueId: '500',
      queueName: 'Guardia Standby (Cola 500)',
    })),
  ];

  // Total de personas en espera
  const totalWaiting = queue400.callsWaiting + queue500.callsWaiting || allCallers.length;

  // Asesores disponibles (en reposo)
  const availableAdvisors = extensions.filter((e) => e.status === 'idle').length;
  const inCallAdvisors = extensions.filter((e) => e.status === 'in_call').length;

  const handleCopy = (num: string) => {
    navigator.clipboard.writeText(num);
    setCopiedNum(num);
    setTimeout(() => setCopiedNum(null), 2000);
  };

  const handleCallClient = (targetPhone?: string, clientName?: string) => {
    if (!targetPhone) return;
    makeCall(targetPhone, clientName);
  };

  if (loading && state.timestamp === 0) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <span className="h-5 w-5 rounded-full border-2 border-amber-500 border-t-transparent animate-spin mr-3" />
        <span className="font-semibold text-sm">Cargando estado de la cola en vivo...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* HEADER PRINCIPAL CON SWITCHER */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="flex h-3 w-3 rounded-full bg-amber-500 animate-ping" />
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              Cola en Vivo
            </h1>
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400 border border-amber-500/30">
              {totalWaiting} en espera
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Monitoreo en tiempo real de clientes en fila de espera telefónica, números de contacto, tiempos en cola y asignación.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Switcher de Vistas */}
          <div className="flex items-center gap-1.5 bg-slate-200/80 dark:bg-black/40 border border-slate-200 dark:border-white/10 p-1 rounded-xl">
            <NavLink
              to="/telefonia"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
            >
              <span>🔴 Monitoreo en Vivo</span>
            </NavLink>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#06a1b9] text-white shadow-md">
              <span>⏳ Cola en Vivo</span>
              {totalWaiting > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-slate-900 animate-pulse">
                  {totalWaiting}
                </span>
              )}
            </div>
            <NavLink
              to="/telefonia/auditoria"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
            >
              <span>📋 Monitor y Auditoría</span>
            </NavLink>
          </div>

          <button
            type="button"
            onClick={fetchStatus}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition cursor-pointer"
            title="Actualizar estado ahora"
          >
            <span>🔄</span>
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* METRICAS SUPERIORES DE LA COLA */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total en Espera */}
        <div className={`rounded-2xl border p-5 shadow-xs transition ${
          totalWaiting > 0
            ? 'bg-amber-500/10 border-amber-500/40 text-amber-800 dark:text-amber-200'
            : 'bg-white dark:bg-[#001726] border-slate-200 dark:border-white/10'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Clientes en Espera
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 text-lg">
              ⏳
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-amber-500">{totalWaiting}</span>
            <span className="text-xs text-slate-400 font-medium">
              {totalWaiting === 1 ? 'cliente en espera' : 'clientes en espera'}
            </span>
          </div>
        </div>

        {/* Cola Activa Actual */}
        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Cola Activa en Turno
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#06a1b9]/15 text-[#06a1b9] text-lg">
              🎯
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-slate-900 dark:text-white">
                {schedule?.activeQueue === '400' ? 'Cola 400 (Soporte)' : 'Cola 500 (Standby)'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                ACTIVA
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {schedule?.isConventional ? 'Horario hábil convencional' : 'Horario fuera de oficina / Guardia'}
            </p>
          </div>
        </div>

        {/* Tiempo de Espera Promedio */}
        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              T. Promedio en Cola
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-500 text-lg">
              ⏱️
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-indigo-500">
              {schedule?.activeQueue === '400' ? queue400.holdTime : queue500.holdTime}s
            </span>
            <span className="text-xs text-slate-400 font-medium">promedio actual</span>
          </div>
        </div>

        {/* Asesores Listos */}
        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Asesores Disponibles
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500 text-lg">
              👥
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-emerald-500">{availableAdvisors}</span>
            <span className="text-xs text-slate-400 font-medium">
              listos ({inCallAdvisors} en llamada activa)
            </span>
          </div>
        </div>
      </div>

      {/* SECCIÓN PRINCIPAL: LISTA EN VIVO DE CLIENTES EN FILA */}
      <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4 mb-6">
          <div className="flex items-center gap-3">
            <span className="text-2xl">📋</span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Clientes Esperando Atención en Cola</span>
                {allCallers.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-black bg-amber-500 text-slate-900">
                    {allCallers.length}
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Datos del cliente, número de teléfono y tiempo transcurrido en vivo.
              </p>
            </div>
          </div>

          <div className="text-xs text-slate-400 font-mono">
            Última sync: {lastUpdated.toLocaleTimeString()}
          </div>
        </div>

        {/* LISTADO O ESTADO VACÍO */}
        {allCallers.length === 0 ? (
          <div className="py-12 px-4 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 text-3xl">
              🎧
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              ¡No hay clientes en espera en este momento!
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Todas las llamadas han sido atendidas o no hay llamadas en fila. La central telefónica está lista para recibir nuevos clientes.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Monitoreando colas 400 y 500 en tiempo real</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {allCallers.map((caller, idx) => {
              const phoneClean = (caller.callerNum || '').replace(/[^\d+]/g, '');
              const hasPhone = phoneClean.length >= 7;

              return (
                <div
                  key={caller.channel || idx}
                  className={`rounded-2xl border p-5 shadow-md transition-all ${
                    caller.position === 1
                      ? 'bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border-amber-500/50 ring-1 ring-amber-500/30'
                      : 'bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Posición y Datos del Cliente */}
                    <div className="flex items-start gap-4">
                      {/* Badge de Posición */}
                      <div className="flex flex-col items-center justify-center">
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-2xl font-black text-lg shadow-sm ${
                            caller.position === 1
                              ? 'bg-amber-500 text-slate-900 animate-pulse'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          #{caller.position}
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase mt-1">
                          {caller.position === 1 ? 'Siguiente' : 'En fila'}
                        </span>
                      </div>

                      {/* Información Principal */}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-base text-slate-900 dark:text-white">
                            {caller.callerName || 'Cliente Web / Sin Nombre'}
                          </h3>
                          <span className="rounded-md bg-slate-200 dark:bg-white/10 px-2 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 font-bold">
                            {caller.queueName}
                          </span>
                        </div>

                        {/* Teléfono y Entidad */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                          {caller.callerNum ? (
                            <div className="flex items-center gap-1.5 bg-slate-200/70 dark:bg-white/10 px-2.5 py-1 rounded-lg">
                              <span>📱</span>
                              <span className="font-mono font-bold text-slate-900 dark:text-white">
                                {caller.callerNum}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopy(caller.callerNum!)}
                                className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-white ml-1 cursor-pointer"
                                title="Copiar número"
                              >
                                {copiedNum === caller.callerNum ? '✓ Copiado' : 'Copiar'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400 italic">
                              📱 Teléfono no suministrado (Llamada WebRTC anónima)
                            </span>
                          )}

                          <span className="text-slate-400">•</span>
                          <span className="font-mono text-[11px] text-slate-400">
                            Canal: {caller.channel}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Tiempo en Espera y Botones de Acción */}
                    <div className="flex flex-wrap items-center gap-3 lg:self-center">
                      {/* Cronómetro de Espera */}
                      <div className="flex items-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/30 px-3.5 py-2 text-amber-600 dark:text-amber-400">
                        <span className="text-base animate-pulse">⏱️</span>
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                            Tiempo en Espera
                          </div>
                          <div className="text-sm font-black font-mono">
                            {caller.wait} min
                          </div>
                        </div>
                      </div>

                      {/* Botón de Llamar al Cliente con 1 Clic */}
                      {hasPhone && (
                        <button
                          type="button"
                          onClick={() => handleCallClient(caller.callerNum, caller.callerName)}
                          className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs py-2.5 px-4 shadow-md transition active:scale-95 cursor-pointer"
                          title={`Marcar inmediatamente a ${caller.callerNum}`}
                        >
                          <span>📞</span>
                          <span>Llamar al Cliente</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ESTADÍSTICAS DETALLADAS DE LAS DOS COLAS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* COLA 400: SOPORTE CONVENCIONAL */}
        <div className={`rounded-2xl border p-5 shadow-xs transition-all ${
          schedule?.activeQueue === '400'
            ? 'bg-gradient-to-br from-[#002b49] to-[#001d32] text-white border-[#06a1b9] ring-2 ring-[#06a1b9]/30'
            : 'bg-white dark:bg-[#001726] text-slate-800 dark:text-white border-slate-200 dark:border-white/10 opacity-90'
        }`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">🎧</span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">Cola 400: Soporte Convencional</h3>
                  {schedule?.activeQueue === '400' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-slate-900 uppercase tracking-wider animate-pulse">
                      Activa Ahora
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-75">
                  L-V: 8am-12m & 1pm-5pm | Sáb: 9am-12m
                </p>
              </div>
            </div>
            <span className="font-mono text-xs px-2 py-1 rounded bg-black/20 font-bold">
              Ext. 400
            </span>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2 text-center border-t border-white/10 pt-3">
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">En Espera</span>
              <span className="text-xl font-black text-amber-400">{queue400.callsWaiting}</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">T. Espera</span>
              <span className="text-xl font-black">{queue400.holdTime}s</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">Atendidas</span>
              <span className="text-xl font-black text-emerald-400">{queue400.completed}</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">Perdidas</span>
              <span className="text-xl font-black text-rose-400">{queue400.abandoned}</span>
            </div>
          </div>
        </div>

        {/* COLA 500: STANDBY / GUARDIA */}
        <div className={`rounded-2xl border p-5 shadow-xs transition-all ${
          schedule?.activeQueue === '500'
            ? 'bg-gradient-to-br from-[#002b49] to-[#001d32] text-white border-[#06a1b9] ring-2 ring-[#06a1b9]/30'
            : 'bg-white dark:bg-[#001726] text-slate-800 dark:text-white border-slate-200 dark:border-white/10 opacity-90'
        }`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">🌙</span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">Cola 500: Standby / Guardia</h3>
                  {schedule?.activeQueue === '500' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-slate-900 uppercase tracking-wider animate-pulse">
                      Activa Ahora
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-75">
                  Almuerzo 12-1pm | Noches 5pm-8am | Fin de Semana y Festivos
                </p>
              </div>
            </div>
            <span className="font-mono text-xs px-2 py-1 rounded bg-black/20 font-bold">
              Ext. 500
            </span>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2 text-center border-t border-white/10 pt-3">
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">En Espera</span>
              <span className="text-xl font-black text-amber-400">{queue500.callsWaiting}</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">T. Espera</span>
              <span className="text-xl font-black">{queue500.holdTime}s</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">Atendidas</span>
              <span className="text-xl font-black text-emerald-400">{queue500.completed}</span>
            </div>
            <div>
              <span className="block text-[10px] opacity-70 uppercase font-semibold">Perdidas</span>
              <span className="text-xl font-black text-rose-400">{queue500.abandoned}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ESTADO EN VIVO DE LOS ASESORES */}
      <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3 flex items-center gap-2">
          <span>👥</span>
          <span>Puestos de Asesores para Atención de la Cola ({extensions.length})</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {extensions.map((ext) => (
            <div
              key={ext.exten}
              className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                ext.status === 'in_call'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : ext.status === 'ringing'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300 animate-pulse'
                  : ext.status === 'idle'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
              }`}
            >
              <div>
                <span className="font-bold block">{ext.name}</span>
                <span className="text-[10px] font-mono opacity-75">Ext. {ext.exten}</span>
              </div>
              <span className="font-bold text-[11px] px-2 py-0.5 rounded-full bg-white/60 dark:bg-black/30">
                {ext.statusText}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
