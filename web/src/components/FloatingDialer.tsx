import { useState, useEffect } from 'react';
import { useWebphone } from '../context/WebphoneContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

export function FloatingDialer() {
  const { user } = useAuth();
  const { isRegistered, activeCall, hangupCall, toggleMute, sendDTMF, makeCall } = useWebphone();

  const [isOpen, setIsOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [clientNameInput] = useState('');
  const [isCalling, setIsCalling] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [callHistory, setCallHistory] = useState<Array<{ num: string; name: string; at: string }>>([]);

  useEffect(() => {
    if (!showHistory) return;
    api<any>('/api/telephony/outbound-history')
      .then((d) => {
        if (d?.ok && Array.isArray(d.history)) {
          setCallHistory(
            d.history.map((h: any) => ({
              num: h.clientPhone || '',
              name: h.clientName || '',
              at: new Date(h.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }))
          );
        }
      })
      .catch(() => {});
  }, [showHistory]);
  const [statusMsg, setStatusMsg] = useState('');

  // Sincronizar estado si hay llamada activa en el Webphone
  useEffect(() => {
    if (activeCall) {
      setIsCalling(true);
    } else {
      setIsCalling(false);
    }
  }, [activeCall]);

  const handleDigit = (digit: string) => {
    if (isCalling) {
      sendDTMF(digit);
    } else {
      if (phoneInput.length < 12) {
        setPhoneInput((prev) => prev + digit);
      }
    }
  };

  const handleBackspace = () => {
    if (!isCalling) {
      setPhoneInput((prev) => prev.slice(0, -1));
    }
  };

  const handleStartCall = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanNum = phoneInput.replace(/[^0-9]/g, '');
    if (!cleanNum || cleanNum.length < 7) {
      setStatusMsg('Ingresa un número telefónico válido (mínimo 7 dígitos).');
      return;
    }

    setStatusMsg('');
    setIsCalling(true);
    const entry = { num: phoneInput.replace(/[^0-9]/g, ""), name: phoneInput, at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
    const nextHist = [entry, ...callHistory].slice(0, 20);
    setCallHistory(nextHist);
    api('/api/telephony/outbound-history', {
      method: 'POST',
      body: JSON.stringify({ phone: entry.num, name: entry.name }),
    }).catch(() => {});

    // 1. Si el Webphone está registrado en el navegador, intentar llamar directo por WebRTC
    if (isRegistered && makeCall) {
      try {
        await makeCall(cleanNum, clientNameInput || `Cliente (+57 ${cleanNum})`);
        return;
      } catch (err: any) {
        console.warn('WebRTC makeCall error, intentando vía troncal:', err);
      }
    }

    // 2. Fallback de llamada directa vía Asterisk / Zadarma
    try {
      setStatusMsg(`📞 Conectando con ${cleanNum}...`);
      const res = await api<{ ok: boolean; message?: string }>('/api/telephony/outbound-call', {
        method: 'POST',
        body: {
          phone: cleanNum,
          clientName: clientNameInput || 'Cliente Telefónico',
          advisorExten: user?.sipExtension || '101',
        },
      });
      if (res && res.ok) {
        setStatusMsg(`📞 Llamando a ${cleanNum}. Timbrando en tu teléfono/extensión...`);
      } else {
        setStatusMsg('No se pudo originar la llamada.');
        setIsCalling(false);
      }
    } catch (err: any) {
      setStatusMsg('Error originando llamada: ' + (err.message || 'Error'));
      setIsCalling(false);
    }
  };

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  };

  return (
    <>
      {/* 1. BOTÓN FLOTANTE INFERIOR DERECHO */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className={`fixed bottom-6 right-6 z-40 flex items-center gap-2.5 rounded-full px-4 py-3 text-white shadow-2xl transition duration-200 active:scale-95 cursor-pointer ${
            activeCall
              ? 'bg-gradient-to-r from-emerald-600 to-teal-500 animate-pulse ring-4 ring-emerald-400/40'
              : 'bg-gradient-to-r from-[#06a1b9] to-[#007b94] hover:from-[#058b9f] hover:to-[#00687e] hover:shadow-cyan-500/25'
          }`}
          title="Abrir teclado telefónico para llamar a clientes"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-base">
            📞
          </div>
          <span className="text-xs font-black tracking-wide pr-1">
            {activeCall ? `En llamada: ${formatTimer(activeCall.duration)}` : 'Marcar a Cliente'}
          </span>
        </button>
      )}

      {/* 2. VENTANA MODAL / TECLADO DIALPAD EXPANDIDO */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-80 sm:w-88 rounded-3xl bg-white dark:bg-[#111d2e] border-2 border-slate-200 dark:border-[#06a1b9]/40 p-4 shadow-2xl animate-fade-in text-slate-800 dark:text-[#E0F7FA] space-y-3.5">
          {/* Cabecera del Marcador */}
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#06a1b9]/15 text-[#06a1b9] dark:text-[#80deea] font-bold text-base">
                📞
              </span>
              <div>
                <h3 className="text-xs font-black text-slate-900 dark:text-white leading-tight">
                  Llamar a Cliente
                </h3>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 block">
                  Vía Telnyx (+57 3005311205)
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold ${
                  isRegistered
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isRegistered ? 'bg-emerald-500' : 'bg-amber-400 animate-pulse'}`} />
                {isRegistered ? 'En Línea' : 'Central PBX'}
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
              >
                ✕
              </button>
            </div>
          </div>

          {/* ESTADO: LLAMADA EN CURSO */}
          {activeCall ? (
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 text-center space-y-3">
              <span className="inline-block animate-bounce text-2xl">🗣️</span>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                  {activeCall.isRinging ? 'Timbrando...' : 'Llamada en Curso'}
                </span>
                <p className="text-sm font-black text-slate-900 dark:text-white mt-0.5 truncate">
                  {activeCall.callerName || activeCall.callerNum}
                </p>
                <p className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                  ⏱️ {formatTimer(activeCall.duration)}
                </p>
              </div>

              {/* Botones de control durante llamada */}
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`rounded-xl px-3 py-2 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    activeCall.isMuted
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-300'
                  }`}
                >
                  <span>{activeCall.isMuted ? '🔇 Desmutear' : '🎙️ Mutear'}</span>
                </button>

                <button
                  type="button"
                  onClick={hangupCall}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-black shadow-md transition active:scale-95 cursor-pointer flex items-center gap-1.5"
                >
                  <span>🔴 Colgar</span>
                </button>
              </div>
            </div>
          ) : (
            /* FORMULARIO DE MARCACIÓN */
            <form onSubmit={handleStartCall} className="space-y-3">
              {/* Pantalla del Número */}
              <div className="relative">
                <div className="flex items-center bg-slate-100 dark:bg-[#001726] border border-slate-200 dark:border-white/10 rounded-2xl px-3 py-2">
                  <span className="text-xs font-bold text-slate-400 dark:text-slate-500 mr-1.5 select-none font-mono">
                    🇨🇴 +57
                  </span>
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="300 531 1205"
                    className="w-full bg-transparent text-sm font-mono font-bold text-slate-900 dark:text-white tracking-wider focus:outline-none placeholder-slate-400"
                    autoFocus
                  />
                  {phoneInput && (
                    <button
                      type="button"
                      onClick={handleBackspace}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-white px-1.5 font-bold text-sm cursor-pointer"
                      title="Borrar dígito"
                    >
                      ⌫
                    </button>
                  )}
                </div>
              </div>

              {/* Teclado Numérico (Keypad 3x4) */}
              <div className="grid grid-cols-3 gap-1.5 select-none">
                {[
                  { num: '1', sub: '' },
                  { num: '2', sub: 'ABC' },
                  { num: '3', sub: 'DEF' },
                  { num: '4', sub: 'GHI' },
                  { num: '5', sub: 'JKL' },
                  { num: '6', sub: 'MNO' },
                  { num: '7', sub: 'PQRS' },
                  { num: '8', sub: 'TUV' },
                  { num: '9', sub: 'WXYZ' },
                  { num: '*', sub: '' },
                  { num: '0', sub: '+' },
                  { num: '#', sub: '' },
                ].map((k) => (
                  <button
                    key={k.num}
                    type="button"
                    onClick={() => handleDigit(k.num)}
                    className="flex flex-col items-center justify-center rounded-xl bg-slate-100/80 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/15 border border-slate-200/60 dark:border-white/5 py-2 transition active:scale-95 cursor-pointer"
                  >
                    <span className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                      {k.num}
                    </span>
                    {k.sub && (
                      <span className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest leading-none mt-0.5">
                        {k.sub}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Mensaje de Estado / Error */}
              {statusMsg && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300 text-center">
                  {statusMsg}
                </div>
              )}

              {/* Botón de Llamar + Historial */}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={!phoneInput || isCalling}
                  className="flex-1 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white py-2.5 text-xs font-black shadow-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>📞</span>
                  <span>{isCalling ? 'Conectando...' : 'Llamar a Cliente (+57)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  title="Ver historial de llamadas salientes"
                  className="px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-200 dark:hover:bg-white/10 transition cursor-pointer"
                >
                  🕒 Historial
                </button>
              </div>
              {showHistory && (
                <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/20 p-2 space-y-1.5">
                  {callHistory.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-2">Sin llamadas salientes recientes</p>
                  ) : (
                    callHistory.map((h, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg hover:bg-white/60 dark:hover:bg-white/5">
                        <div>
                          <span className="font-bold text-slate-700 dark:text-slate-200">+57 {h.num}</span>
                          <span className="ml-2 text-slate-400">{h.at}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => { setPhoneInput(h.num); setShowHistory(false); }}
                          className="text-[#06a1b9] font-semibold hover:underline cursor-pointer"
                        >
                          Marcar
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </>
  );
}
