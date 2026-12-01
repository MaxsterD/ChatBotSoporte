import { useState } from 'react';
import { useWebphone } from '../context/WebphoneContext';

export function WebphoneWidget() {
  const {
    isRegistered,
    userExten,
    dndStatus,
    pausedStatus,
    incomingCall,
    activeCall,
    isAnswering,
    answerCall,
    rejectCall,
    hangupCall,
    toggleMute,
    sendDTMF,
    setDND,
    setPause,
    requestNotificationPermission,
    notificationGranted,
    audioUnlocked,
    unlockAudio,
  } = useWebphone();

  const [showKeypad, setShowKeypad] = useState(false);
  const [showStatusMenu, setShowStatusMenu] = useState(false);

  function formatDuration(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  if (!userExten) {
    return (
      <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[11px] text-slate-400 flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <span>☎️</span>
          <span>Sin extensión PBX</span>
        </span>
        <span className="text-[9px] text-slate-500 font-semibold uppercase">Inactivo</span>
      </div>
    );
  }

  return (
    <>
      {/* 1. MODAL DE LLAMADA ENTRANTE */}
      {incomingCall && (
        <div
          onClick={unlockAudio}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in"
        >
          <div
            onClick={(e) => {
              e.stopPropagation();
              unlockAudio();
            }}
            className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#002b49] to-[#001726] border-2 border-rose-500/80 p-8 text-center text-white shadow-2xl ring-4 ring-rose-500/40 animate-pulse"
          >
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-rose-500/20 text-rose-400 border-2 border-rose-500/60 text-4xl animate-bounce">
              📞
            </div>

            <span className="inline-block rounded-full bg-rose-500/20 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-rose-300 border border-rose-500/40">
              🚨 LLAMADA ENTRANTE DE SOPORTE
            </span>

            <h2 className="mt-4 text-2xl font-black tracking-tight text-white">
              {incomingCall.callerName}
            </h2>
            {incomingCall.clinic && (
              <p className="mt-1 text-sm font-bold text-[#80deea] flex items-center justify-center gap-1.5">
                <span>🏥</span>
                <span>{incomingCall.clinic}</span>
              </p>
            )}
            <p className="mt-1 font-mono text-sm text-slate-300">
              📞 Contacto: <strong className="text-white">{incomingCall.phone || incomingCall.callerNum}</strong>
            </p>
            {incomingCall.email && (
              <p className="text-xs text-slate-400 mt-0.5">
                ✉️ {incomingCall.email}
              </p>
            )}
            <p className="mt-2 text-xs text-rose-300/90 font-medium">
              Timbrando en tu navegador • Extensión {userExten}
            </p>

            {!audioUnlocked && (
              <div className="mt-4 rounded-2xl bg-amber-500/20 border border-amber-500/40 p-3 text-center">
                <p className="text-xs font-bold text-amber-300">🔊 El navegador pausó el timbre por falta de clics</p>
                <button
                  type="button"
                  onClick={unlockAudio}
                  className="mt-2 rounded-xl bg-amber-500 px-4 py-1.5 text-xs font-black text-slate-950 hover:brightness-110 shadow transition active:scale-95 cursor-pointer"
                >
                  ▶️ Activar Timbre Ahora
                </button>
              </div>
            )}

            <div className="mt-8 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={rejectCall}
                disabled={isAnswering}
                className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-rose-600/80 hover:bg-rose-600 px-6 py-4 text-sm font-bold text-white shadow-lg transition active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <span>✕ Rechazar</span>
              </button>

              <button
                type="button"
                onClick={answerCall}
                disabled={isAnswering}
                className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 px-6 py-4 text-sm font-black text-white shadow-xl shadow-emerald-500/30 transition active:scale-95 cursor-pointer disabled:opacity-50 animate-pulse"
              >
                <span>{isAnswering ? '⏳ Conectando...' : '📞 CONTESTAR'}</span>
              </button>
            </div>

            {!notificationGranted && (
              <button
                type="button"
                onClick={requestNotificationPermission}
                className="mt-6 text-[11px] text-amber-300 hover:underline flex items-center justify-center gap-1.5 mx-auto"
              >
                <span>🔔 Clic aquí para activar alertas de escritorio de Windows</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. BARRA DE LLAMADA ACTIVA */}
      {activeCall && !activeCall.isOutbound && (
        <div className="fixed bottom-5 right-5 z-40 w-80 rounded-2xl bg-[#001d32]/95 backdrop-blur-md border border-[#06a1b9]/50 p-4 text-white shadow-2xl animate-slide-up">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-3 w-3 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" />
              </span>
              <div>
                <h4 className="text-sm font-bold truncate max-w-[170px]">{activeCall.callerName}</h4>
                {activeCall.clinic && (
                  <p className="text-[10px] text-[#80deea] font-semibold truncate max-w-[170px]">🏥 {activeCall.clinic}</p>
                )}
                <p className="text-[11px] text-slate-400 font-mono">{activeCall.phone || activeCall.callerNum}</p>
              </div>
            </div>

            <span className="font-mono text-sm font-extrabold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-lg border border-emerald-500/20">
              {formatDuration(activeCall.duration)}
            </span>
          </div>

          {showKeypad && (
            <div className="my-3 grid grid-cols-3 gap-2 bg-black/40 p-2.5 rounded-xl border border-white/10">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => sendDTMF(k)}
                  className="rounded-lg bg-white/10 py-1.5 text-center font-bold text-white hover:bg-white/20 active:scale-95 transition"
                >
                  {k}
                </button>
              ))}
            </div>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className={`flex-1 rounded-xl py-2 text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                activeCall.isMuted
                  ? 'bg-amber-500 text-slate-950 font-black'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20'
              }`}
            >
              <span>{activeCall.isMuted ? '🔇 Desmutear' : '🎤 Silenciar'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowKeypad(!showKeypad)}
              className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/20 transition"
              title="Abrir teclado numérico"
            >
              🔢
            </button>

            <button
              type="button"
              onClick={hangupCall}
              className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 py-2 text-xs font-bold text-white shadow-md active:scale-95 transition cursor-pointer"
            >
              🔴 Colgar
            </button>
          </div>
        </div>
      )}

      {/* 3. WIDGET DE ESTADO DEL ASESOR */}
      <div className="relative">
        {!audioUnlocked && (
          <button
            type="button"
            onClick={unlockAudio}
            className="w-full mb-2 flex items-center justify-between rounded-xl bg-amber-500/20 border border-amber-500/40 px-3 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-amber-500/30 transition animate-pulse cursor-pointer shadow-sm"
            title="Haz clic para permitir que el timbre suene siempre automáticamente"
          >
            <span className="flex items-center gap-1.5">
              <span>🔊</span>
              <span>Activar Timbre</span>
            </span>
            <span className="text-[9px] bg-amber-500/30 px-1.5 py-0.5 rounded uppercase tracking-wider">Habilitar</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowStatusMenu(!showStatusMenu)}
          className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition border ${
            dndStatus
              ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30'
              : pausedStatus
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
              : isRegistered
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
              : 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
          }`}
          title="Configurar estado de llamadas de tu extensión"
        >
          <div className="flex items-center gap-2 truncate">
            <span
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                dndStatus
                  ? 'bg-purple-500'
                  : pausedStatus
                  ? 'bg-amber-400'
                  : isRegistered
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-rose-500'
              }`}
            />
            <span className="truncate">
              {dndStatus
                ? '🔕 No Molestar'
                : pausedStatus
                ? '⏸️ En Pausa'
                : isRegistered
                ? `🟢 Ext. ${userExten} Lista`
                : `🔴 Ext. ${userExten} Offline`}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 ml-1">⚙️</span>
        </button>

        {showStatusMenu && (
          <div className="absolute bottom-full left-0 mb-2 w-56 rounded-2xl bg-[#001726] border border-[#06a1b9]/40 p-2 text-white shadow-2xl z-50">
            <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/10 mb-1">
              Estado Telefónico (Ext. {userExten})
            </p>

            <button
              type="button"
              onClick={() => {
                if (dndStatus) setDND(false);
                if (pausedStatus) setPause(false);
                setShowStatusMenu(false);
              }}
              className="w-full flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-left hover:bg-white/10 transition text-emerald-300 font-medium cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>🟢 Disponible (Recibir llamadas)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPause(!pausedStatus);
                setShowStatusMenu(false);
              }}
              className="w-full flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-left hover:bg-white/10 transition text-amber-300 font-medium cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>{pausedStatus ? '▶️ Reanudar en Cola' : '⏸️ Pausar en Cola'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setDND(!dndStatus);
                setShowStatusMenu(false);
              }}
              className="w-full flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-left hover:bg-white/10 transition text-purple-300 font-medium cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-purple-400" />
              <span>{dndStatus ? '🔔 Quitar No Molestar' : '🔕 No Molestar (DND)'}</span>
            </button>

            {!notificationGranted && (
              <div className="mt-2 border-t border-white/10 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    requestNotificationPermission();
                    setShowStatusMenu(false);
                  }}
                  className="w-full text-center text-[10px] text-sky-300 hover:underline py-1 cursor-pointer"
                >
                  🔔 Activar alertas de Windows
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
