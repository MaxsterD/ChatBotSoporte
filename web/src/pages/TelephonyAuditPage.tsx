import { useState, useEffect } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { api, getApiUrl, getAccessToken } from '../lib/api';

export interface AuditEventItem {
  at: string;
  type: 'INITIATED' | 'RINGING' | 'ANSWERED' | 'REJECTED' | 'ABANDONED' | 'ENDED';
  actor: string;
  details: string;
}

export interface CallAuditItem {
  id: string;
  callId?: string;
  clientName: string;
  clientClinic?: string | null;
  clientPhone?: string | null;
  clientEmail?: string | null;
  advisorName?: string | null;
  advisorExten?: string | null;
  status: 'IN_QUEUE' | 'ANSWERED' | 'REJECTED' | 'MISSED' | 'COMPLETED';
  outcome?: string | null;
  startedAt: string;
  answeredAt?: string | null;
  endedAt?: string | null;
  waitTimeSec: number;
  durationSec: number;
  costUSD?: number | null;
  billedSec?: number | null;
  events?: AuditEventItem[] | null;
  notes?: string | null;
  createdAt: string;
}

export interface AuditMetrics {
  totalCalls: number;
  completedCalls: number;
  rejectedCalls: number;
  missedCalls: number;
  inQueueCalls: number;
  answerRatePercent: number;
  avgWaitTimeSec: number;
  avgDurationSec: number;
}

export interface AuditResponse {
  calls: CallAuditItem[];
  totalCount: number;
  metrics: AuditMetrics;
}

export function TelephonyAuditPage() {
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('status') || searchParams.get('filter') || 'ALL';

  const [data, setData] = useState<AuditResponse>({
    calls: [],
    totalCount: 0,
    metrics: {
      totalCalls: 0,
      completedCalls: 0,
      rejectedCalls: 0,
      missedCalls: 0,
      inQueueCalls: 0,
      answerRatePercent: 100,
      avgWaitTimeSec: 0,
      avgDurationSec: 0,
    },
  });

  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<string>(initialFilter);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [dateRange, setDateRange] = useState<'today' | 'week' | 'all'>('all');
  const [selectedCall, setSelectedCall] = useState<CallAuditItem | null>(null);

  const fetchAuditData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (filterStatus !== 'ALL') params.append('status', filterStatus);
      if (searchTerm.trim()) params.append('search', searchTerm.trim());

      const now = new Date();
      if (dateRange === 'today') {
        const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        params.append('dateFrom', startOfDay);
      } else if (dateRange === 'week') {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
        params.append('dateFrom', weekAgo);
      }

      params.append('limit', '100');
      const res = await api<AuditResponse>(`/api/telephony/audit?${params.toString()}`);
      if (res && res.calls) {
        setData(res);
      }
    } catch (err) {
      console.warn('Error cargando auditoría de telefonía:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditData();
  }, [filterStatus, dateRange]);

  // Actualización en tiempo real vía Socket.IO
  useEffect(() => {
    const socket = io(getApiUrl(), {
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket', 'polling'],
    });

    socket.on('telephony:audit_update', () => {
      fetchAuditData();
    });

    return () => {
      socket.disconnect();
    };
  }, [filterStatus, dateRange, searchTerm]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    fetchAuditData();
  }

  function formatTime(secs: number) {
    if (!secs || secs < 0) return '0 seg';
    if (secs < 60) return `${secs} seg`;
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}m ${remSecs}s`;
  }

  function formatDate(isoString: string) {
    if (!isoString) return '-';
    const d = new Date(isoString);
    return d.toLocaleString('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }

  function getStatusBadge(status: string, outcome?: string | null) {
    // Casos específicos de Standby / Desvíos a Celular
    if (outcome === 'INSUFFICIENT_FUNDS') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/40 animate-pulse">
          <span className="h-2 w-2 rounded-full bg-rose-600" />
          ⚠️ Sin Saldo Troncal (SIP 402)
        </span>
      );
    }
    if (outcome === 'ADVISOR_REJECTED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          🚫 Rechazada por Asesor (dio ocupado/colgó)
        </span>
      );
    }
    if (outcome === 'CLIENT_ABANDONED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          📵 Cliente Canceló / Colgó Primero
        </span>
      );
    }
    if (outcome === 'NO_ANSWER_TIMEOUT') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30">
          <span className="h-2 w-2 rounded-full bg-orange-500" />
          ⏱️ No Contestó (Timeout 25s)
        </span>
      );
    }
    if (outcome === 'ADVISOR_ANSWERED') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          📞 Atendida en Celular
        </span>
      );
    }

    switch (status) {
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Atendida
          </span>
        );
      case 'ANSWERED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-teal-500" />
            En curso
          </span>
        );
      case 'IN_QUEUE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 animate-pulse">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            En Cola
          </span>
        );
      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Rechazada por Asesor
          </span>
        );
      case 'MISSED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/30">
            <span className="h-2 w-2 rounded-full bg-orange-500" />
            No Contestada / Abandonada
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
            {status}
          </span>
        );
    }
  }

  const { metrics, calls } = data;
  const hasInsufficientFunds = calls.some((c) => c.outcome === 'INSUFFICIENT_FUNDS');

  return (
    <div className="min-h-full bg-slate-100 dark:bg-[#0a131f] text-slate-800 dark:text-[#E0F7FA] p-6 space-y-6 transition-colors duration-200">
      {/* 1. ENCABEZADO Y TABS DE NAVEGACIÓN */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#06a1b9]/10 dark:bg-[#06a1b9]/20 text-[#06a1b9] dark:text-[#80deea] border border-[#06a1b9]/30 dark:border-[#06a1b9]/40 text-2xl shadow-xs">
              📋
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <span>Monitor y Auditoría de Telefonía PBX</span>
                <span className="text-[10px] bg-[#06a1b9]/10 dark:bg-[#06a1b9]/20 text-[#06a1b9] dark:text-[#80deea] border border-[#06a1b9]/30 dark:border-[#06a1b9]/40 px-2 py-0.5 rounded-full font-bold uppercase">
                  Auditoría En Vivo
                </span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Historial completo de llamadas entrantes, colas web, desvíos a celular Standby y diagnósticos de troncal.
              </p>
            </div>
          </div>
        </div>

        {/* Switcher de Vistas */}
        <div className="flex items-center gap-1.5 bg-slate-200/80 dark:bg-black/40 border border-slate-200 dark:border-white/10 p-1 rounded-xl">
          <NavLink
            to="/telefonia"
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
          >
            <span>🔴 Monitoreo en Vivo</span>
          </NavLink>
          <NavLink
            to="/telefonia/cola"
            className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5 transition"
          >
            <span>⏳ Cola en Vivo</span>
          </NavLink>
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#06a1b9] text-white shadow-md">
            <span>📋 Monitor y Auditoría</span>
          </div>
        </div>
      </div>

      {/* ALERTA DE SALDO INSUFICIENTE O ERROR DE TRONCAL */}
      {hasInsufficientFunds && (
        <div className="rounded-2xl bg-rose-500/15 border-2 border-rose-500/40 p-4 text-rose-800 dark:text-rose-200 flex items-start gap-3 shadow-md animate-pulse">
          <span className="text-2xl">⚠️</span>
          <div className="flex-1">
            <h4 className="text-sm font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Alerta de Troncal: Llamadas fallidas por falta de saldo o congestión en Zadarma
            </h4>
            <p className="text-xs text-rose-700/90 dark:text-rose-300/90 mt-0.5 leading-relaxed">
              Asterisk detectó llamadas rechazadas hacia teléfonos celulares de guardia por saldo insuficiente (SIP 402) o congestión en la troncal Zadarma. Por favor recarga el saldo en tu panel de Zadarma para garantizar los desvíos fuera de horario.
            </p>
          </div>
        </div>
      )}

      {/* 2. TARJETAS DE MÉTRICAS (KPIs) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-white/10 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Llamadas</p>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{metrics.totalCalls}</p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Registros auditados</p>
        </div>

        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Atendidas</p>
            <span className="text-[10px] font-black bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded">
              {metrics.answerRatePercent}%
            </span>
          </div>
          <p className="text-2xl font-black text-emerald-800 dark:text-emerald-300 mt-1">{metrics.completedCalls}</p>
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400/80 mt-0.5">Completadas con éxito</p>
        </div>

        <div className="rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider">Rechazadas</p>
          <p className="text-2xl font-black text-rose-800 dark:text-rose-300 mt-1">{metrics.rejectedCalls}</p>
          <p className="text-[10px] text-rose-600 dark:text-rose-400/80 mt-0.5">Por decisión de asesor</p>
        </div>

        <div className="rounded-2xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200 dark:border-orange-500/20 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-orange-700 dark:text-orange-400 uppercase tracking-wider">No Contestadas</p>
          <p className="text-2xl font-black text-orange-800 dark:text-orange-300 mt-1">{metrics.missedCalls}</p>
          <p className="text-[10px] text-orange-600 dark:text-orange-400/80 mt-0.5">Abandonadas en cola</p>
        </div>

        <div className="rounded-2xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-sky-700 dark:text-sky-400 uppercase tracking-wider">Espera Media</p>
          <p className="text-2xl font-black text-sky-800 dark:text-sky-300 mt-1 font-mono">{formatTime(metrics.avgWaitTimeSec)}</p>
          <p className="text-[10px] text-sky-600 dark:text-sky-400/80 mt-0.5">En cola antes de respuesta</p>
        </div>

        <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 p-4 shadow-xs">
          <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">Duración Media</p>
          <p className="text-2xl font-black text-indigo-800 dark:text-indigo-300 mt-1 font-mono">{formatTime(metrics.avgDurationSec)}</p>
          <p className="text-[10px] text-indigo-600 dark:text-indigo-400/80 mt-0.5">Tiempo de conversación</p>
        </div>
      </div>

      {/* 3. BARRA DE FILTROS Y BÚSQUEDA */}
      <div className="rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-white/10 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        {/* Filtros de Estado */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
          {[
            { id: 'ALL', label: 'Todas' },
            { id: 'STANDBY', label: '📱 Desvíos Celular (Standby)' },
            { id: 'ANSWERED', label: '✅ Atendidas' },
            { id: 'IN_QUEUE', label: '⏳ En Espera' },
            { id: 'REJECTED', label: '🚫 Rechazadas' },
            { id: 'MISSED', label: '📵 No Contestadas' },
            { id: 'INSUFFICIENT_FUNDS', label: '⚠️ Sin Saldo Zadarma' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer border ${
                filterStatus === tab.id
                  ? 'bg-[#06a1b9] text-white border-[#06a1b9] shadow-xs'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-white/5 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Buscador y Rango de Fechas */}
        <div className="flex items-center gap-2">
          {/* Rango de Fechas */}
          <div className="flex bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-0.5 text-xs font-medium">
            <button
              onClick={() => setDateRange('today')}
              className={`px-2.5 py-1 rounded-lg transition ${dateRange === 'today' ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white font-bold shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
            >
              Hoy
            </button>
            <button
              onClick={() => setDateRange('week')}
              className={`px-2.5 py-1 rounded-lg transition ${dateRange === 'week' ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white font-bold shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
            >
              7 Días
            </button>
            <button
              onClick={() => setDateRange('all')}
              className={`px-2.5 py-1 rounded-lg transition ${dateRange === 'all' ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white font-bold shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
            >
              Todo
            </button>
          </div>

          {/* Formulario de búsqueda */}
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar cliente, clínica, asesor..."
              className="w-56 md:w-64 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#06a1b9]"
            />
            <button
              type="submit"
              className="ml-1.5 rounded-xl bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 transition border border-slate-200 dark:border-transparent"
            >
              🔍
            </button>
          </form>

          <button
            onClick={fetchAuditData}
            title="Recargar datos de auditoría"
            className="rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 border border-slate-200 dark:border-white/10 p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
          >
            🔄
          </button>
        </div>
      </div>

      {/* 4. TABLA DE REGISTROS DE AUDITORÍA */}
      <div className="rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-white/10 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300">
            <thead className="bg-slate-50 dark:bg-white/5 text-[11px] uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="py-3 px-4">Estado / Resolución</th>
                <th className="py-3 px-4">Cliente / Solicitante</th>
                <th className="py-3 px-4">Clínica / Entidad</th>
                <th className="py-3 px-4">Asesor / Teléfono Desvío</th>
                <th className="py-3 px-4">Espera en Cola</th>
                <th className="py-3 px-4">Duración</th>
                <th className="py-3 px-4">Fecha y Hora</th>
                <th className="py-3 px-4 text-right">Auditoría</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {loading && calls.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <span className="inline-block animate-spin mr-2">⏳</span> Cargando historial de llamadas...
                  </td>
                </tr>
              ) : calls.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 dark:text-slate-500">
                    No se encontraron llamadas registradas con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                calls.map((call) => (
                  <tr key={call.id} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {getStatusBadge(call.status, call.outcome)}
                      {call.notes && (
                        <div
                          className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-xs truncate"
                          title={call.notes}
                        >
                          ℹ️ {call.notes}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
                        <span>{call.clientName}</span>
                        {call.callId?.startsWith('standby-') && (
                          <span className="text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 px-1.5 py-0.2 rounded font-mono font-bold">
                            STANDBY
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                        {call.clientPhone ? `📞 ${call.clientPhone}` : 'Sin teléfono'}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {call.clientClinic ? (
                        <span className="font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-500/20">
                          🏥 {call.clientClinic}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">No especificada</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {call.advisorName ? (
                        <div>
                          <span className="font-bold text-slate-800 dark:text-slate-200">{call.advisorName}</span>
                          <span className="ml-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/10">
                            {call.advisorExten?.startsWith('+') || call.advisorExten?.length === 10
                              ? `📱 ${call.advisorExten}`
                              : `Ext. ${call.advisorExten || '101'}`}
                          </span>
                        </div>
                      ) : call.status === 'REJECTED' ? (
                        <span className="text-rose-600 dark:text-rose-400 font-bold text-[11px]">
                          Rechazó: {call.advisorName || `Ext. ${call.advisorExten || '101'}`}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">Sin asesor</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                      <span className={call.waitTimeSec > 25 ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-700 dark:text-slate-300'}>
                        ⏱️ {formatTime(call.waitTimeSec)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold">
                      {call.durationSec > 0 ? (
                        <div>
                          <span className="text-emerald-600 dark:text-emerald-400">🗣️ {formatTime(call.durationSec)}</span>
                          {call.costUSD !== undefined && call.costUSD !== null && call.costUSD > 0 && (
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-normal mt-0.5">
                              💵 ${Number(call.costUSD).toFixed(4)} USD
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-500 dark:text-slate-400 text-[11px]">
                      {formatDate(call.startedAt || call.createdAt)}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelectedCall(call)}
                        className="rounded-lg bg-[#06a1b9]/10 hover:bg-[#06a1b9] text-[#06a1b9] hover:text-white dark:bg-[#06a1b9]/20 dark:text-[#80deea] dark:hover:text-white border border-[#06a1b9]/30 dark:border-[#06a1b9]/40 px-3 py-1 font-bold text-[11px] transition shadow-xs cursor-pointer"
                      >
                        👁️ Ver Eventos
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. MODAL DE AUDITORÍA DETALLADA (Línea de Tiempo / Timeline) */}
      {selectedCall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#111d2e] border border-slate-200 dark:border-[#06a1b9]/40 p-6 text-slate-900 dark:text-white shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#06a1b9] dark:text-[#80deea]">
                  Historial de Auditoría de Llamada
                </span>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                  <span>{selectedCall.clientName}</span>
                  {selectedCall.clientClinic && (
                    <span className="text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-500/20">
                      🏥 {selectedCall.clientClinic}
                    </span>
                  )}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCall(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                ✕
              </button>
            </div>

            {/* Diagnóstico si existe nota explicativa */}
            {selectedCall.notes && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <span className="font-bold flex items-center gap-1.5 uppercase text-[10px] tracking-wider text-amber-700 dark:text-amber-400">
                  <span>ℹ️ Diagnóstico y Resolución del Enrutamiento</span>
                </span>
                <p className="font-medium leading-relaxed">{selectedCall.notes}</p>
              </div>
            )}

            {/* Ficha Resumen de la Llamada */}
            <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Teléfono Cliente</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">{selectedCall.clientPhone || 'No registrado'}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Hora de Inicio</span>
                <span className="font-mono text-slate-700 dark:text-slate-300">{formatDate(selectedCall.startedAt)}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Estado Final</span>
                <div>{getStatusBadge(selectedCall.status, selectedCall.outcome)}</div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Asesor / Destino</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {selectedCall.advisorName || 'Sin respuesta'}
                  {selectedCall.advisorExten && ` (${selectedCall.advisorExten})`}
                </span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Tiempo en Espera/Timbrado</span>
                <span className="font-mono font-bold text-amber-600 dark:text-amber-300">{formatTime(selectedCall.waitTimeSec)}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Duración Conversación</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300">{formatTime(selectedCall.durationSec)}</span>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block mb-0.5">Costo Zadarma</span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-300">
                  {selectedCall.costUSD ? `$${Number(selectedCall.costUSD).toFixed(4)} USD` : '$0.00 USD'}
                </span>
              </div>
            </div>

            {/* Línea de Tiempo Auditada (Timeline) */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-3 flex items-center gap-2">
                <span>⏱️</span>
                <span>Línea de Tiempo de Acciones Auditadas</span>
              </h4>

              <div className="relative border-l-2 border-[#06a1b9]/30 ml-3 space-y-4 py-2">
                {selectedCall.events && selectedCall.events.length > 0 ? (
                  selectedCall.events.map((ev, i) => (
                    <div key={i} className="relative pl-6">
                      {/* Punto en la línea de tiempo */}
                      <span
                        className={`absolute -left-[9px] top-1 h-4 w-4 rounded-full border-2 border-white dark:border-[#001726] ${
                          ev.type === 'ANSWERED'
                            ? 'bg-emerald-500 ring-2 ring-emerald-500/40'
                            : ev.type === 'REJECTED'
                            ? 'bg-rose-500 ring-2 ring-rose-500/40'
                            : ev.type === 'ABANDONED'
                            ? 'bg-orange-500 ring-2 ring-orange-500/40'
                            : ev.type === 'RINGING'
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-[#06a1b9]'
                        }`}
                      />

                      <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-3 text-xs">
                        <div className="flex items-center justify-between font-bold">
                          <span
                            className={
                              ev.type === 'ANSWERED'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : ev.type === 'REJECTED'
                                ? 'text-rose-700 dark:text-rose-300'
                                : ev.type === 'ABANDONED'
                                ? 'text-orange-700 dark:text-orange-300'
                                : 'text-[#06a1b9] dark:text-[#80deea]'
                            }
                          >
                            {ev.type === 'INITIATED' && '📲 Llamada Iniciada'}
                            {ev.type === 'RINGING' && '🔔 Timbrando en Central / Celular'}
                            {ev.type === 'ANSWERED' && '📞 Llamada Contestada'}
                            {ev.type === 'REJECTED' && '🚫 Llamada Rechazada'}
                            {ev.type === 'ABANDONED' && '📵 Llamada Abandonada (Sin respuesta)'}
                            {ev.type === 'ENDED' && '🏁 Llamada Finalizada'}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {formatDate(ev.at)}
                          </span>
                        </div>

                        <p className="text-slate-700 dark:text-slate-300 mt-1 font-medium">{ev.details}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Actor responsable: <strong className="text-slate-700 dark:text-slate-300">{ev.actor}</strong>
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 dark:text-slate-500 pl-4 italic">No hay eventos detallados registrados para esta llamada.</p>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setSelectedCall(null)}
                className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/10 dark:hover:bg-white/20 dark:text-white px-5 py-2 text-xs font-bold transition cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
