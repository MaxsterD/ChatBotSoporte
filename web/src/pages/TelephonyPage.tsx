import { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, getApiUrl, getAccessToken } from '../lib/api';
import { StandbyCallModal } from '../components/StandbyCallModal';

export interface PbxExtension {
  exten: string;
  name: string;
  status: 'idle' | 'ringing' | 'in_call' | 'dnd' | 'offline';
  statusText: string;
  channel?: string;
  callerNum?: string;
  callerName?: string;
  callStartTime?: number;
  paused: boolean;
  callsTaken: number;
}

export interface QueueData {
  id: string;
  name: string;
  callsWaiting: number;
  holdTime: number;
  talkTime: number;
  completed: number;
  abandoned: number;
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
  queues?: { [id: string]: QueueData };
  schedule?: ScheduleInfo;
  timestamp: number;
}


export interface StandbyConfig {
  phone1: string;
  phone2: string;
  consultant: string;
  strategy: 'simultaneous' | 'hunt' | 'phone1_only';
  timeout: number;
  mode: 'web_first' | 'direct_mobile';
  enabled: boolean;
}

export interface HolidayItem {
  date: string;
  name: string;
}

const defaultState: PbxState = {
  connected: false,
  extensions: [],
  queue: {
    id: '500',
    name: 'Cola Standby',
    callsWaiting: 0,
    holdTime: 0,
    talkTime: 0,
    completed: 0,
    abandoned: 0,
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
    },
    '500': {
      id: '500',
      name: 'Cola Standby',
      callsWaiting: 0,
      holdTime: 0,
      talkTime: 0,
      completed: 0,
      abandoned: 0,
    },
  },
  timestamp: 0,
};

export function TelephonyPage() {
  const [localState, setLocalState] = useState<PbxState>(defaultState);
  const [filter, setFilter] = useState<'all' | 'idle' | 'in_call' | 'offline'>('all');
  const [spyModal, setSpyModal] = useState<{ open: boolean; targetExten: string; targetName: string; mode: 'spy' | 'whisper' | 'barge' }>({
    open: false,
    targetExten: '',
    targetName: '',
    mode: 'spy',
  });
  const [supervisorExten, setSupervisorExten] = useState<string>('101');
  const [spyLoading, setSpyLoading] = useState<boolean>(false);
  const [actionMessage, setActionMessage] = useState<string>('');
  const [callModalOpen, setCallModalOpen] = useState<boolean>(false);

  // Modal de Días Festivos y Horarios
  const [holidaysModalOpen, setHolidaysModalOpen] = useState<boolean>(false);
  const [holidaysList, setHolidaysList] = useState<HolidayItem[]>([]);
  const [loadingHolidays, setLoadingHolidays] = useState<boolean>(false);
  const [newHolidayDate, setNewHolidayDate] = useState<string>('');
  const [newHolidayName, setNewHolidayName] = useState<string>('');
  const [holidayError, setHolidayError] = useState<string>('');

  // Modal y Estado de Guardia / Turno Standby
  const [standbyModalOpen, setStandbyModalOpen] = useState<boolean>(false);
  const [standbyConfig, setStandbyConfig] = useState<StandbyConfig>({
    phone1: '',
    phone2: '',
    consultant: '',
    strategy: 'simultaneous',
    timeout: 25,
    mode: 'web_first',
    enabled: true,
  });
  // standby loading
  const [savingStandby, setSavingStandby] = useState<boolean>(false);
  const [testingCall, setTestingCall] = useState<boolean>(false);
  const [standbyStatusMsg, setStandbyStatusMsg] = useState<string>('');
  const [recentStandbyCalls, setRecentStandbyCalls] = useState<any[]>([]);
  const [balanceData, setBalanceData] = useState<{ configured: boolean; balance?: number; currency?: string; message?: string } | null>(null);
  const [showZadarmaKeyInputs, setShowZadarmaKeyInputs] = useState(false);
  const [zadarmaApiKey, setZadarmaApiKey] = useState('');
  const [zadarmaApiSecret, setZadarmaApiSecret] = useState('');
  const [savingKeys, setSavingKeys] = useState(false);
  const [keysMsg, setKeysMsg] = useState('');

  const loadBalance = async () => {
    try {
      const res = await api<{ configured: boolean; balance?: number; currency?: string; message?: string }>('/api/telephony/standby-balance');
      if (res) setBalanceData(res);
    } catch {
      // ignore
    }
  };

  const handleSaveZadarmaKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zadarmaApiKey || !zadarmaApiSecret) return;
    setSavingKeys(true);
    setKeysMsg('');
    try {
      const res = await api<any>('/api/telephony/standby-balance-keys', {
        method: 'POST',
        body: { apiKey: zadarmaApiKey, apiSecret: zadarmaApiSecret },
      });
      if (res && res.balance !== undefined) {
        setBalanceData(res);
        setKeysMsg(`✓ Conectado exitosamente con Zadarma. Saldo: $${res.balance} ${res.currency || 'USD'}`);
      } else {
        setKeysMsg('Claves guardadas, pero no se pudo leer el saldo.');
      }
    } catch (err: any) {
      setKeysMsg('Error conectando con Zadarma: ' + (err.message || 'Error'));
    } finally {
      setSavingKeys(false);
    }
  };

  const loadRecentStandbyCalls = async () => {
    try {
      const res = await api<{ ok: boolean; calls: any[] }>('/api/telephony/standby-calls');
      if (res && res.calls) {
        setRecentStandbyCalls(res.calls.slice(0, 3));
      }
    } catch {
      // ignore
    }
  };

  const loadStandbyConfig = async () => {
    
    try {
      const res = await api<{ ok: boolean; config: StandbyConfig }>('/api/telephony/standby-config');
      if (res && res.config) {
        setStandbyConfig(res.config);
      }
    } catch (err: any) {
      console.warn('Error cargando configuración standby:', err);
    } finally {
      
    }
  };

  useEffect(() => {
    loadStandbyConfig();
    loadRecentStandbyCalls();
    loadBalance();
  }, []);

  const handleSaveStandby = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingStandby(true);
    setStandbyStatusMsg('');
    try {
      const res = await api<{ ok: boolean; config: StandbyConfig }>('/api/telephony/standby-config', {
        method: 'POST',
        body: standbyConfig,
      });
      if (res && res.config) {
        setStandbyConfig(res.config);
      }
      setActionMessage('Guardia y turno standby actualizado en Asterisk en tiempo real');
      setStandbyStatusMsg('✓ Configuración guardada en Asterisk con éxito');
      setTimeout(() => {
        setActionMessage('');
        setStandbyStatusMsg('');
      }, 4000);
    } catch (err: any) {
      setStandbyStatusMsg('Error al guardar: ' + (err.message || 'Error de conexión'));
    } finally {
      setSavingStandby(false);
    }
  };

  const handleTestCall = async (phoneToTest?: string) => {
    const phone = phoneToTest || standbyConfig.phone1;
    if (!phone) {
      alert('Por favor ingresa un número de teléfono para la prueba');
      return;
    }
    setTestingCall(true);
    setStandbyStatusMsg('');
    try {
      const res = await api<{ ok: boolean; phone: string; result?: string }>('/api/telephony/standby-test-call', {
        method: 'POST',
        body: { phone },
      });
      if (res && res.ok) {
        setStandbyStatusMsg(`📞 Llamada de prueba enviada a ${res.phone} vía Zadarma. Tu celular debería timbrar.`);
      } else {
        setStandbyStatusMsg('No se pudo originar la llamada de prueba');
      }
    } catch (err: any) {
      setStandbyStatusMsg('Error en llamada de prueba: ' + (err.message || 'Error'));
    } finally {
      setTestingCall(false);
    }
  };


  // Carga inicial por REST API
  useEffect(() => {
    api<PbxState>('/api/telephony/status')
      .then((res) => {
        if (res && res.extensions) {
          setLocalState(res);
        }
      })
      .catch((err: any) => console.warn('Error cargando estado inicial PBX:', err));
  }, []);

  // Escuchar eventos en vivo de Asterisk por Socket.IO
  useEffect(() => {
    const socket = io(getApiUrl(), {
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket', 'polling'],
    });

    socket.on('pbx:update', (state: PbxState) => {
      if (state && state.timestamp) {
        setLocalState(state);
      }
    });

    socket.on('telephony:audit_update', () => {
      loadRecentStandbyCalls();
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  // Temporizador para duración en vivo de llamadas activas
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const loadHolidays = async () => {
    setLoadingHolidays(true);
    try {
      const res = await api<{ ok: boolean; holidays: HolidayItem[] }>('/api/telephony/holidays');
      if (res && res.holidays) {
        setHolidaysList(res.holidays);
      }
    } catch (err: any) {
      console.warn('Error cargando festivos:', err);
    } finally {
      setLoadingHolidays(false);
    }
  };

  const handleOpenHolidaysModal = () => {
    setHolidaysModalOpen(true);
    setHolidayError('');
    loadHolidays();
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayName.trim()) {
      setHolidayError('Por favor ingresa la fecha (YYYY-MM-DD) y el nombre del festivo');
      return;
    }
    setHolidayError('');
    try {
      await api('/api/telephony/holidays', {
        method: 'POST',
        body: { date: newHolidayDate, name: newHolidayName.trim() },
      });
      setNewHolidayDate('');
      setNewHolidayName('');
      loadHolidays();
      setActionMessage('Día festivo guardado en Asterisk');
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      setHolidayError(err.message || 'Error guardando día festivo');
    }
  };

  const handleDeleteHoliday = async (date: string) => {
    if (!confirm(`¿Eliminar el festivo del ${date}?`)) return;
    try {
      await api(`/api/telephony/holidays/${date}`, {
        method: 'DELETE',
      });
      loadHolidays();
      setActionMessage('Festivo eliminado');
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      alert(`Error eliminando festivo: ${err.message}`);
    }
  };

  const handleSeedHolidays = async () => {
    if (!confirm('¿Restablecer todos los días festivos oficiales de Colombia para 2026?')) return;
    try {
      await api('/api/telephony/holidays/seed', {
        method: 'POST',
      });
      loadHolidays();
      setActionMessage('Festivos de Colombia 2026 restablecidos');
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      alert(`Error restableciendo festivos: ${err.message}`);
    }
  };

  const extensions = localState.extensions || [];
  const queue400 = localState.queues?.['400'] || {
    id: '400',
    name: 'Soporte Convencional',
    callsWaiting: 0,
    holdTime: 0,
    talkTime: 0,
    completed: 0,
    abandoned: 0,
  };
  const queue500 = localState.queues?.['500'] || localState.queue || defaultState.queue;
  const schedule = localState.schedule;

  const inCallCount = extensions.filter((e: PbxExtension) => e.status === 'in_call').length;
  const idleCount = extensions.filter((e: PbxExtension) => e.status === 'idle').length;
  const ringingCount = extensions.filter((e: PbxExtension) => e.status === 'ringing').length;
  const offlineCount = extensions.filter((e: PbxExtension) => e.status === 'offline').length;

  const filteredExtensions = extensions.filter((e: PbxExtension) => {
    if (filter === 'idle') return e.status === 'idle';
    if (filter === 'in_call') return e.status === 'in_call' || e.status === 'ringing';
    if (filter === 'offline') return e.status === 'offline' || e.status === 'dnd';
    return true;
  });

  function formatDuration(startTime?: number) {
    if (!startTime) return '00:00';
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const mins = Math.floor(elapsed / 60);
    const secs = elapsed % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  async function handleTogglePause(exten: string, currentPaused: boolean) {
    try {
      await api('/api/telephony/pause', {
        method: 'POST',
        body: { exten, paused: !currentPaused },
      });
      setActionMessage(`Estado de pausa de Ext. ${exten} actualizado`);
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      alert(`Error al pausar agente: ${err.message}`);
    }
  }

  async function handleToggleDnd(exten: string, currentDnd: boolean) {
    try {
      await api('/api/telephony/dnd', {
        method: 'POST',
        body: { exten, enabled: !currentDnd },
      });
      setActionMessage(`Estado DND (No Molestar) de Ext. ${exten} ${!currentDnd ? 'activado' : 'desactivado'}`);
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      alert(`Error al cambiar DND: ${err.message}`);
    }
  }

  async function handleHangup(channel?: string, exten?: string) {
    if (!confirm('¿Seguro que deseas forzar el colgado de esta llamada?')) return;
    try {
      await api('/api/telephony/hangup', {
        method: 'POST',
        body: { channel: channel || '', exten: exten || '101' },
      });
      setActionMessage('Llamada finalizada por el supervisor');
      setTimeout(() => setActionMessage(''), 3000);
    } catch (err: any) {
      alert(`Error al colgar llamada: ${err.message}`);
    }
  }

  async function handleStartSpy() {
    if (!supervisorExten) {
      alert('Ingresa tu extensión de supervisor (ej: 101)');
      return;
    }
    setSpyLoading(true);
    try {
      await api('/api/telephony/spy', {
        method: 'POST',
        body: {
          supervisorExten,
          targetExten: spyModal.targetExten,
          mode: spyModal.mode,
        },
      });
      setSpyModal({ ...spyModal, open: false });
      setActionMessage(`Llamando a tu extensión ${supervisorExten} para iniciar supervisión (${spyModal.mode.toUpperCase()}). Contesta tu teléfono.`);
      setTimeout(() => setActionMessage(''), 6000);
    } catch (err: any) {
      alert(`Error al iniciar monitoreo: ${err.message}`);
    } finally {
      setSpyLoading(false);
    }
  }

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-6 overflow-x-hidden">
      {/* Modal simulador llamada cliente */}
      <StandbyCallModal isOpen={callModalOpen} onClose={() => setCallModalOpen(false)} />

      {/* MODAL DE SUPERVISIÓN (ChanSpy) */}
      {spyModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#001d32] border border-slate-200 dark:border-[#06a1b9]/40 p-6 text-slate-900 dark:text-white shadow-2xl">
            <h3 className="font-bold text-base flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <span>🎧</span>
              {spyModal.mode === 'spy' && 'Monitorear llamada (Silencioso)'}
              {spyModal.mode === 'whisper' && 'Susurrar al técnico (Whisper)'}
              {spyModal.mode === 'barge' && 'Intervenir llamada (Conferencia 3 vías)'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              Supervisando a <strong className="text-[#06a1b9] dark:text-[#80deea]">{spyModal.targetName} (Ext. {spyModal.targetExten})</strong>.
              Asterisk originará una llamada a tu teléfono para conectarte en vivo.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tu extensión de supervisor (donde contestarás):
              </label>
              <input
                type="text"
                value={supervisorExten}
                onChange={(e) => setSupervisorExten(e.target.value)}
                placeholder="Ej: 101"
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-white/20 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#06a1b9] focus:outline-none"
              />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSpyModal({ ...spyModal, open: false })}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleStartSpy}
                disabled={spyLoading}
                className="rounded-xl bg-gradient-to-r from-[#06a1b9] to-[#0288d1] px-5 py-2 text-xs font-bold text-white shadow-lg hover:brightness-110 active:scale-95 disabled:opacity-50"
              >
                {spyLoading ? 'Conectando...' : 'Comenzar Supervisión'}
              </button>
            </div>
          </div>
        </div>
      )}

      
      {/* MODAL DE CONFIGURACIÓN DE GUARDIA Y TURNO STANDBY */}
      {standbyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-amber-500/40 p-6 text-slate-900 dark:text-white shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500">
                  Desvío Telefónico Asterisk + Zadarma
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                  <span>📱 Turno y Números de Standby Semanal</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setStandbyModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white text-xl leading-none p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Configura el técnico asignado a la guardia semanal. Cuando los clientes pulsen <strong>Llamar Standby</strong> fuera de horario convencional o en festivos, Asterisk enlazará la llamada hacia estos celulares.
            </p>

            {standbyStatusMsg && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs font-semibold text-amber-700 dark:text-amber-300">
                {standbyStatusMsg}
              </div>
            )}

            <form onSubmit={handleSaveStandby} className="space-y-4">
              {/* Asesor de Turno */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Nombre del Asesor / Técnico de Turno:
                </label>
                <input
                  type="text"
                  value={standbyConfig.consultant}
                  onChange={(e) => setStandbyConfig({ ...standbyConfig, consultant: e.target.value })}
                  placeholder="Ej: Andrés Ramírez (Semana 48)"
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              {/* Teléfonos Celulares */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    📱 Celular Principal (Obligatorio):
                  </label>
                  <div className="flex items-center">
                    <span className="rounded-l-xl bg-slate-100 dark:bg-white/10 border border-r-0 border-slate-200 dark:border-white/20 px-3 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                      +57
                    </span>
                    <input
                      type="tel"
                      value={standbyConfig.phone1}
                      onChange={(e) => setStandbyConfig({ ...standbyConfig, phone1: e.target.value.replace(/\D/g, '') })}
                      placeholder="3001234567"
                      maxLength={12}
                      className="w-full rounded-r-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2.5 text-xs font-mono font-bold text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">Número móvil de Colombia (10 dígitos)</span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    📱 Celular Secundario (Respaldo):
                  </label>
                  <div className="flex items-center">
                    <span className="rounded-l-xl bg-slate-100 dark:bg-white/10 border border-r-0 border-slate-200 dark:border-white/20 px-3 py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                      +57
                    </span>
                    <input
                      type="tel"
                      value={standbyConfig.phone2}
                      onChange={(e) => setStandbyConfig({ ...standbyConfig, phone2: e.target.value.replace(/\D/g, '') })}
                      placeholder="3109876543 (Opcional)"
                      maxLength={12}
                      className="w-full rounded-r-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2.5 text-xs font-mono font-bold text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">Opcional, en caso de fallo o timbrado dual</span>
                </div>
              </div>

              {/* Estrategia de Timbrado */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Estrategia de Timbrado Celular:
                  </label>
                  <select
                    value={standbyConfig.strategy}
                    onChange={(e: any) => setStandbyConfig({ ...standbyConfig, strategy: e.target.value })}
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="simultaneous">🔔 Simultáneo (Suenan ambos - Recomendado)</option>
                    <option value="hunt">⏩ En Cascada (Primero Principal)</option>
                    <option value="phone1_only">📱 Solo Principal</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Modo de Desvío:
                  </label>
                  <select
                    value={standbyConfig.mode}
                    onChange={(e: any) => setStandbyConfig({ ...standbyConfig, mode: e.target.value })}
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value="web_first">⏱️ Webphone 12s primero, luego Celulares</option>
                    <option value="direct_mobile">🚀 Inmediato a Celulares de Guardia</option>
                  </select>
                </div>
              </div>

              {/* Tiempo de timbrado & Switch Activo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tiempo de Timbrado a Celulares:
                  </label>
                  <select
                    value={standbyConfig.timeout}
                    onChange={(e) => setStandbyConfig({ ...standbyConfig, timeout: parseInt(e.target.value, 10) })}
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-amber-500 focus:outline-none"
                  >
                    <option value={15}>15 segundos (aprox 3 timbrazos)</option>
                    <option value={20}>20 segundos (aprox 4 timbrazos)</option>
                    <option value={25}>25 segundos (Recomendado)</option>
                    <option value={30}>30 segundos</option>
                  </select>
                </div>

                <div className="flex items-center gap-3 pt-4 sm:pt-0">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={standbyConfig.enabled}
                      onChange={(e) => setStandbyConfig({ ...standbyConfig, enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-500"></div>
                  </label>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    {standbyConfig.enabled ? 'Desvío a Celular HABILITADO' : 'Desvío DESHABILITADO'}
                  </span>
                </div>
              </div>

              {/* Botón de Prueba */}
              <div className="rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">Probar enlace con celular</span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Origina una llamada de prueba desde Zadarma a tu teléfono.</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleTestCall(standbyConfig.phone1)}
                  disabled={testingCall || !standbyConfig.phone1}
                  className="rounded-xl bg-slate-200 dark:bg-white/15 hover:bg-slate-300 dark:hover:bg-white/25 text-slate-800 dark:text-white px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {testingCall ? 'Originando...' : '📞 Probar Principal'}
                </button>
              </div>

              {/* Conexión API Zadarma para Consulta de Saldo Numérico */}
              <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3.5 space-y-2 bg-slate-50/50 dark:bg-white/[0.02]">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>💰 Consulta de Saldo Zadarma en Vivo</span>
                      {balanceData?.configured && (
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full font-bold">
                          Conectado (${Number(balanceData.balance || 0).toFixed(2)} {balanceData.currency})
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                      Ingresa tus llaves de API de Zadarma para visualizar el saldo en dólares en tiempo real en el monitor.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowZadarmaKeyInputs(!showZadarmaKeyInputs)}
                    className="text-xs font-bold text-[#06a1b9] hover:underline cursor-pointer"
                  >
                    {showZadarmaKeyInputs ? 'Ocultar' : 'Configurar Llaves →'}
                  </button>
                </div>

                {showZadarmaKeyInputs && (
                  <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                    {keysMsg && (
                      <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                        {keysMsg}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Zadarma API Key:
                        </label>
                        <input
                          type="text"
                          value={zadarmaApiKey}
                          onChange={(e) => setZadarmaApiKey(e.target.value)}
                          placeholder="Ej: 34a78b9c..."
                          className="w-full rounded-lg bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#06a1b9]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Zadarma API Secret:
                        </label>
                        <input
                          type="password"
                          value={zadarmaApiSecret}
                          onChange={(e) => setZadarmaApiSecret(e.target.value)}
                          placeholder="••••••••••••••••"
                          className="w-full rounded-lg bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/20 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#06a1b9]"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveZadarmaKeys}
                        disabled={savingKeys || !zadarmaApiKey || !zadarmaApiSecret}
                        className="rounded-lg bg-[#06a1b9] hover:bg-[#058b9f] text-white px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                      >
                        {savingKeys ? 'Conectando...' : 'Guardar y Verificar Saldo'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setStandbyModalOpen(false)}
                  className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white px-4 py-2 text-xs font-bold transition cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={savingStandby}
                  className="rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white px-5 py-2 text-xs font-bold shadow-md transition active:scale-95 disabled:opacity-50 cursor-pointer"
                >
                  {savingStandby ? 'Guardando en Asterisk...' : '💾 Guardar Turno Semanal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* MODAL DE GESTIÓN DE FESTIVOS Y HORARIOS */}
      {holidaysModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-[#06a1b9]/40 p-6 text-slate-900 dark:text-white shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#06a1b9] dark:text-[#80deea]">
                  Control de Telefonía Asterisk
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                  <span>📅 Días Festivos y Enrutamiento Automático</span>
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setHolidaysModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                ✕
              </button>
            </div>

            {/* Reglas de Horarios Configurados */}
            <div className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 text-xs space-y-2">
              <h4 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>⏱️</span>
                <span>Reglas de Enrutamiento Automático por Horario:</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-2.5">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300">🏢 Cola 400: Soporte Convencional</p>
                  <ul className="text-emerald-700 dark:text-emerald-400/90 text-[11px] mt-1 space-y-0.5">
                    <li>• Lun a Vie: 08:00 am a 12:00 pm</li>
                    <li>• Lun a Vie: 01:00 pm a 05:00 pm</li>
                    <li>• Sábados: 09:00 am a 12:00 pm</li>
                  </ul>
                </div>
                <div className="rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 p-2.5">
                  <p className="font-bold text-sky-800 dark:text-sky-300">🌙 Cola 500: Standby / Guardia</p>
                  <ul className="text-sky-700 dark:text-sky-400/90 text-[11px] mt-1 space-y-0.5">
                    <li>• Lun a Vie: 12:00 pm a 01:00 pm (Almuerzo)</li>
                    <li>• Lun a Vie: 05:00 pm a 08:00 am (Noches)</li>
                    <li>• Sáb 12:00 pm hasta Lun 08:00 am (Fin de Semana)</li>
                    <li>• Días Festivos: 24 horas continuo a Standby</li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Formulario Agregar Festivo */}
            <form onSubmit={handleAddHoliday} className="rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <span>➕</span>
                <span>Agregar Nuevo Día Festivo a Asterisk</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Fecha (Año-Mes-Día):
                  </label>
                  <input
                    type="date"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-[#06a1b9]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Nombre o Celebración del Festivo:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Ej: Día Cívico, Navidad, Independencia..."
                      value={newHolidayName}
                      onChange={(e) => setNewHolidayName(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-[#06a1b9]"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#06a1b9] hover:bg-[#00838f] text-white px-4 py-1.5 text-xs font-bold transition cursor-pointer"
                    >
                      Guardar
                    </button>
                  </div>
                </div>
              </div>
              {holidayError && <p className="text-xs text-rose-500 font-medium">{holidayError}</p>}
            </form>

            {/* Listado de Festivos Registrados */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Días Festivos Programados ({holidaysList.length})
                </span>
                <button
                  type="button"
                  onClick={handleSeedHolidays}
                  className="text-[11px] text-[#06a1b9] hover:underline font-semibold cursor-pointer"
                >
                  🔄 Restablecer Festivos Colombia 2026
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-white/5 text-[11px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
                    <tr>
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Nombre</th>
                      <th className="py-2 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {loadingHolidays ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          Cargando festivos de Asterisk...
                        </td>
                      </tr>
                    ) : holidaysList.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-400">
                          No hay festivos registrados.
                        </td>
                      </tr>
                    ) : (
                      holidaysList.map((h) => (
                        <tr key={h.date} className="hover:bg-slate-50 dark:hover:bg-white/5 transition">
                          <td className="py-2 px-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                            {h.date}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-700 dark:text-slate-300">
                            {h.name}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteHoliday(h.date)}
                              className="text-rose-500 hover:text-rose-700 text-xs font-bold px-2 py-0.5 rounded hover:bg-rose-50 dark:hover:bg-rose-500/10 transition cursor-pointer"
                              title="Eliminar este festivo"
                            >
                              🗑️ Eliminar
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setHolidaysModalOpen(false)}
                className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white px-5 py-2 text-xs font-bold transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ENCABEZADO */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Sala de Operaciones y Telefonía (PBX)
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                localState.connected
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${localState.connected ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
              {localState.connected ? 'AMI En Vivo (Conectado)' : 'Desconectado'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Monitoreo en tiempo real de llamadas entrantes, colas de atención y estado de los asesores técnicos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Switcher de Vistas */}
          <div className="flex items-center gap-1.5 bg-slate-200/80 dark:bg-black/40 border border-slate-200 dark:border-white/10 p-1 rounded-xl">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#06a1b9] text-white shadow-md">
              <span>🔴 Monitoreo en Vivo</span>
            </div>
            <NavLink
              to="/telefonia/cola"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
            >
              <span>⏳ Cola en Vivo</span>
              {(queue400.callsWaiting + queue500.callsWaiting) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-slate-900 animate-pulse">
                  {queue400.callsWaiting + queue500.callsWaiting}
                </span>
              )}
            </NavLink>
            <NavLink
              to="/telefonia/auditoria"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
            >
              <span>📋 Monitor y Auditoría</span>
            </NavLink>
          </div>

          <button
            type="button"
            onClick={handleOpenHolidaysModal}
            className="flex items-center gap-2 rounded-xl bg-white dark:bg-white/10 hover:bg-slate-100 dark:hover:bg-white/20 border border-slate-200 dark:border-white/10 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-white shadow-xs transition cursor-pointer"
            title="Administrar calendario de días festivos y reglas de horario"
          >
            <span>📅 Festivos y Horarios</span>
          </button>

          <button
            type="button"
            onClick={() => setCallModalOpen(true)}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#06a1b9] to-[#0288d1] px-4 py-2 text-xs font-bold text-white shadow-md hover:brightness-110 active:scale-95 transition cursor-pointer"
          >
            <span>📞 Probar Llamada Cliente</span>
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-3 text-xs font-medium text-sky-700 dark:text-sky-300 animate-fade-in">
          ✓ {actionMessage}
        </div>
      )}

      
      {/* TARJETA DINÁMICA DE GUARDIA Y TURNO STANDBY SEMANAL */}
      <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/5 via-slate-50 to-white dark:from-amber-950/20 dark:via-[#001726] dark:to-[#00121d] p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500 text-2xl border border-amber-500/20">
              📱
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Turno Standby Semanal (Troncal Zadarma)
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    standbyConfig.enabled
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${standbyConfig.enabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  {standbyConfig.enabled ? 'Desvío a Celular Activo' : 'Solo Web'}
                </span>

                {balanceData?.configured && balanceData.balance !== undefined ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                    Number(balanceData.balance) > 2
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40 animate-pulse'
                  }`}>
                    <span>💰 Saldo SIP:</span>
                    <span className="font-mono font-black">${Number(balanceData.balance).toFixed(2)} {balanceData.currency || 'USD'}</span>
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20"
                    title="Asterisk monitorea en vivo si Zadarma rechaza llamadas por saldo insuficiente (SIP 402)"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                    <span>Saldo SIP: Monitoreo Activo (SIP 402)</span>
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 flex items-center gap-2">
                <span>Asesor de Guardia:</span>
                <span className="text-[#06a1b9] dark:text-[#80deea] font-extrabold">
                  {standbyConfig.consultant || 'No asignado'}
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-4 mt-2 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-400">Principal:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-white/10 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                    {standbyConfig.phone1 ? `+57 ${standbyConfig.phone1}` : 'Sin configurar'}
                  </span>
                </div>
                {standbyConfig.phone2 && (
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-400">Respaldo:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-white/10 px-2 py-0.5 rounded-lg border border-slate-200 dark:border-white/10">
                      +57 {standbyConfig.phone2}
                    </span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>Estrategia:</span>
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {standbyConfig.strategy === 'simultaneous' ? '🔔 Simultáneo (ambos)' : standbyConfig.strategy === 'hunt' ? '⏩ Cascada (1º principal)' : 'Solo principal'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => handleTestCall(standbyConfig.phone1)}
              disabled={testingCall || !standbyConfig.phone1}
              className="flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white px-3 py-2 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
              title="Hace sonar el celular principal con una llamada de prueba"
            >
              <span>{testingCall ? 'Llamando...' : '📞 Probar Celular'}</span>
            </button>
            <button
              type="button"
              onClick={() => setStandbyModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#06a1b9] hover:bg-[#058b9f] text-white px-4 py-2 text-xs font-bold shadow-md transition active:scale-95 cursor-pointer"
            >
              <span>⚙️ Configurar Turno Semanal</span>
            </button>
          </div>
        </div>

        {/* ALERTA DE SIN SALDO O CONGESTIÓN */}
        {recentStandbyCalls.some((c) => c.outcome === 'INSUFFICIENT_FUNDS') && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base">⚠️</span>
              <span>¡Atención! La última llamada falló por saldo insuficiente en Zadarma (SIP 402). Por favor recarga el saldo de la troncal.</span>
            </div>
            <NavLink
              to="/telefonia/auditoria?status=STANDBY"
              className="underline text-rose-800 dark:text-rose-200 hover:text-rose-900"
            >
              Ver Log
            </NavLink>
          </div>
        )}

        {/* ÚLTIMOS DESVÍOS A CELULAR AUDITADOS */}
        {recentStandbyCalls.length > 0 && (
          <div className="pt-3 border-t border-slate-200/60 dark:border-white/5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <span>📋</span>
                <span>Últimos Desvíos a Celular Auditados (¿Quién colgó / atendió?)</span>
              </span>
              <NavLink
                to="/telefonia/auditoria?status=STANDBY"
                className="text-xs font-bold text-[#06a1b9] hover:underline"
              >
                Ver todos en Auditoría →
              </NavLink>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {recentStandbyCalls.map((c) => {
                let badgeColor = 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/5 dark:text-slate-300 dark:border-white/10';
                let label = c.outcome;
                if (c.outcome === 'ADVISOR_REJECTED') {
                  badgeColor = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30';
                  label = '🚫 Rechazó Asesor en Celular';
                } else if (c.outcome === 'CLIENT_ABANDONED') {
                  badgeColor = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-400 dark:border-amber-500/30';
                  label = '📵 Cliente Colgó Primero';
                } else if (c.outcome === 'NO_ANSWER_TIMEOUT') {
                  badgeColor = 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-400 dark:border-orange-500/30';
                  label = '⏱️ No Contestó (Timeout)';
                } else if (c.outcome === 'INSUFFICIENT_FUNDS') {
                  badgeColor = 'bg-rose-500/20 text-rose-700 border-rose-500/40 dark:text-rose-400 animate-pulse';
                  label = '⚠️ Sin Saldo Zadarma';
                } else if (c.outcome === 'ADVISOR_ANSWERED' || c.status === 'ANSWERED') {
                  badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30';
                  label = `📞 Contestada (${c.durationSec || 0}s)`;
                }

                return (
                  <div
                    key={c.id}
                    className="rounded-xl bg-white/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/5 p-2.5 text-xs shadow-2xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeColor}`}>
                        {label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {new Date(c.startedAt || c.createdAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {c.clientName}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate" title={c.notes || ''}>
                      {c.notes || `${c.advisorName} (${c.advisorExten})`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>


      {/* BANNER DE ENRUTAMIENTO ACTIVO EN VIVO */}
      {schedule && (
        <div className="rounded-2xl border p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors bg-gradient-to-r from-slate-900 via-[#002b49] to-[#001726] text-white border-[#06a1b9]/30">
          <div className="flex items-center gap-3">
            <span className="text-3xl">
              {schedule.isHoliday ? '🏖️' : schedule.isConventional ? '🏢' : '🌙'}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#80deea]">
                  Enrutamiento Activo en PBX
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  schedule.isConventional
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}>
                  {schedule.activeQueueName}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-100 mt-0.5">
                {schedule.isHoliday ? (
                  <span>Día Festivo Nacional: <strong className="text-amber-300">{schedule.holidayName}</strong>. Llamadas derivadas directamente a Standby.</span>
                ) : schedule.isConventional ? (
                  <span>Horario hábil convencional activo. Las llamadas entran a la <strong>Cola 400 (Soporte Convencional)</strong>.</span>
                ) : schedule.activeReason === 'STANDBY_LUNCH' ? (
                  <span>Horario de almuerzo (12:00 pm - 1:00 pm). Llamadas derivadas a <strong>Cola 500 (Standby)</strong>.</span>
                ) : schedule.activeReason === 'STANDBY_SATURDAY' || schedule.activeReason === 'STANDBY_SUNDAY' ? (
                  <span>Fin de semana continuo. Llamadas derivadas a <strong>Cola 500 (Standby)</strong>.</span>
                ) : (
                  <span>Fuera de horario hábil (Noche / Madrugada). Llamadas derivadas a <strong>Cola 500 (Standby)</strong>.</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono text-slate-300 shrink-0">
            <div className="text-right">
              <span className="block text-[10px] uppercase text-slate-400">Hora PBX (Colombia)</span>
              <span className="font-bold text-white">{schedule.currentTime}</span>
            </div>
          </div>
        </div>
      )}

      {/* KPI METRICS DE EXTENSIONES */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">En Llamada</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10 text-rose-500">
              📞
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-rose-500">{inCallCount + ringingCount}</span>
            <span className="text-xs text-slate-400 font-medium">técnicos ocupados</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Disponibles</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
              🟢
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-emerald-500">{idleCount}</span>
            <span className="text-xs text-slate-400 font-medium">listos para atender</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total en Espera</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
              ⏳
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-amber-500">{queue400.callsWaiting + queue500.callsWaiting}</span>
            <span className="text-xs text-slate-400 font-medium">llamadas en cola</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#001726] border border-slate-200 dark:border-white/10 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Desconectados</span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-500">
              🔌
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-400">{offlineCount}</span>
            <span className="text-xs text-slate-400 font-medium">sin registro WebRTC</span>
          </div>
        </div>
      </div>

      {/* LAS DOS COLAS DE ATENCIÓN: COLA 400 (CONVENCIONAL) & COLA 500 (STANDBY) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* COLA 400: SOPORTE CONVENCIONAL */}
        <div className={`rounded-2xl border p-5 shadow-md transition-all ${
          schedule?.activeQueue === '400'
            ? 'bg-gradient-to-br from-[#002b49] to-[#001d32] text-white border-[#06a1b9] ring-2 ring-[#06a1b9]/30'
            : 'bg-white dark:bg-[#001726] text-slate-800 dark:text-white border-slate-200 dark:border-white/10 opacity-80'
        }`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">🏢</span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">Cola 400: Soporte Convencional</h3>
                  {schedule?.activeQueue === '400' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white uppercase tracking-wider animate-pulse">
                      Activa Ahora
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-75">
                  Lun-Vie: 8am-12pm & 1pm-5pm | Sáb: 9am-12pm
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
        <div className={`rounded-2xl border p-5 shadow-md transition-all ${
          schedule?.activeQueue === '500'
            ? 'bg-gradient-to-br from-[#002b49] to-[#001d32] text-white border-[#06a1b9] ring-2 ring-[#06a1b9]/30'
            : 'bg-white dark:bg-[#001726] text-slate-800 dark:text-white border-slate-200 dark:border-white/10 opacity-80'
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

      {/* FILTROS Y ESTADO DE ASESORES */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          Puestos de Asesores ({extensions.length})
        </h2>

        <div className="flex flex-wrap items-center rounded-xl bg-slate-200/80 dark:bg-white/5 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-lg px-3 py-1.5 transition ${filter === 'all' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-white'}`}
          >
            Todos ({extensions.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('idle')}
            className={`rounded-lg px-3 py-1.5 transition ${filter === 'idle' ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-white'}`}
          >
            Disponibles ({idleCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('in_call')}
            className={`rounded-lg px-3 py-1.5 transition ${filter === 'in_call' ? 'bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-white'}`}
          >
            En Llamada ({inCallCount + ringingCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('offline')}
            className={`rounded-lg px-3 py-1.5 transition ${filter === 'offline' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-white'}`}
          >
            Desconectados ({offlineCount})
          </button>
        </div>
      </div>

      {/* LISTA DE TARJETAS DE EXTENSIONES */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredExtensions.map((ext: PbxExtension) => {
          const isInCall = ext.status === 'in_call';
          const isRinging = ext.status === 'ringing';
          const isIdle = ext.status === 'idle';
          const isDnd = ext.status === 'dnd';

          let borderClass = 'border-slate-200 dark:border-white/10';
          let statusBadgeClass = 'bg-slate-500/10 text-slate-400 border-slate-500/20';

          if (isInCall) {
            borderClass = 'border-rose-500/40 ring-1 ring-rose-500/20 bg-rose-500/5';
            statusBadgeClass = 'bg-rose-500/10 text-rose-500 border-rose-500/30 font-bold';
          } else if (isRinging) {
            borderClass = 'border-amber-500/50 ring-2 ring-amber-500/30 bg-amber-500/5 animate-pulse';
            statusBadgeClass = 'bg-amber-500/20 text-amber-500 border-amber-500/40 font-bold';
          } else if (isIdle) {
            borderClass = 'border-emerald-500/30';
            statusBadgeClass = 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30';
          } else if (isDnd) {
            borderClass = 'border-purple-500/30';
            statusBadgeClass = 'bg-purple-500/10 text-purple-400 border-purple-500/30';
          }

          return (
            <div
              key={ext.exten}
              className={`rounded-2xl border ${borderClass} bg-white dark:bg-[#001726] p-5 shadow-xs transition duration-200`}
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-black text-slate-900 dark:text-white">
                      Ext. {ext.exten}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                      ({ext.name})
                    </span>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 mt-2 rounded-full border px-2.5 py-0.5 text-xs ${statusBadgeClass}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${
                      isInCall ? 'bg-rose-500 animate-ping' :
                      isRinging ? 'bg-amber-400 animate-bounce' :
                      isIdle ? 'bg-emerald-500' :
                      isDnd ? 'bg-purple-400' : 'bg-slate-400'
                    }`} />
                    {ext.statusText}
                  </span>
                </div>

                {isInCall && (
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Duración</span>
                    <span className="font-mono text-base font-bold text-rose-500">
                      {formatDuration(ext.callStartTime || undefined)}
                    </span>
                  </div>
                )}
              </div>

              {/* DETALLES DE LLAMADA ENTRANTE / EN CURSO */}
              <div className="mt-4">
                {isInCall && (
                  <div className="rounded-xl bg-slate-900/60 border border-slate-700/60 p-3 text-xs text-slate-200">
                    <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1">
                      <span>Hablando con:</span>
                      <span className="font-mono text-emerald-400">Canal Activo</span>
                    </div>
                    <p className="font-bold text-white truncate text-sm">
                      {ext.callerName || ext.callerNum || 'Cliente Standby'}
                    </p>
                    {ext.callerNum && ext.callerName && (
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                        📞 {ext.callerNum}
                      </p>
                    )}
                  </div>
                )}

                {isRinging && (
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-300 animate-pulse">
                    <span className="font-bold">📲 Llamada entrante timbrando:</span>
                    <p className="text-sm font-bold text-white mt-0.5">
                      {ext.callerName || 'Cliente Web Standby'}
                    </p>
                    {ext.callerNum && (
                      <p className="text-xs font-mono text-slate-300">
                        Tel: {ext.callerNum}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Atendidas: <strong className="text-slate-800 dark:text-white font-semibold">{ext.callsTaken}</strong></span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleDnd(ext.exten, isDnd)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition border ${
                        isDnd
                          ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:text-white hover:bg-white/10'
                      }`}
                      title={isDnd ? 'Desactivar No Molestar (*79)' : 'Activar No Molestar (*78)'}
                    >
                      {isDnd ? '🔕 En DND' : '🔔 DND'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTogglePause(ext.exten, ext.paused)}
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-bold transition border ${
                        ext.paused
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:text-white hover:bg-white/10'
                      }`}
                      title={ext.paused ? 'Reanudar en cola de llamadas' : 'Pausar temporalmente en cola'}
                    >
                      {ext.paused ? '▶️ Despausar' : '⏸️ Pausar'}
                    </button>
                  </div>
                </div>

                {isInCall && (
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-rose-500/20 pt-3">
                    <button
                      type="button"
                      onClick={() => setSpyModal({ open: true, targetExten: ext.exten, targetName: ext.name, mode: 'spy' })}
                      className="flex-1 rounded-lg bg-sky-600/30 border border-sky-400/40 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-600 hover:text-white transition text-center"
                      title="Escuchar conversación en silencio sin que nadie lo note"
                    >
                      🎧 Espiar
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpyModal({ open: true, targetExten: ext.exten, targetName: ext.name, mode: 'whisper' })}
                      className="flex-1 rounded-lg bg-indigo-600/30 border border-indigo-400/40 py-1.5 text-[11px] font-bold text-indigo-200 hover:bg-indigo-600 hover:text-white transition text-center"
                      title="Hablarle al técnico al oído sin que el cliente escuche"
                    >
                      🗣️ Susurrar
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpyModal({ open: true, targetExten: ext.exten, targetName: ext.name, mode: 'barge' })}
                      className="flex-1 rounded-lg bg-amber-600/30 border border-amber-400/40 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-600 hover:text-white transition text-center"
                      title="Entrar a la llamada en conferencia tripartita"
                    >
                      👥 Intervenir
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHangup(ext.channel, ext.exten)}
                      className="rounded-lg bg-rose-600/40 border border-rose-500/50 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-600 hover:text-white transition"
                      title="Colgar llamada inmediatamente"
                    >
                      ❌
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
