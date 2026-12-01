import { useState, useEffect, useRef } from 'react';
import * as JsSIP from 'jssip';
import { API_URL } from '../api';
import { useSession } from '../context/SessionContext';
import { useSupportSchedule } from '../hooks/useSupportSchedule';

function getWebRtcIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }];
  const turnUrl = (import.meta.env.VITE_TURN_URL as string | undefined)?.trim();
  const turnUser = (import.meta.env.VITE_TURN_USERNAME as string | undefined)?.trim();
  const turnCred = (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined)?.trim();
  if (turnUrl && turnUser && turnCred) {
    servers.push({ urls: [turnUrl], username: turnUser, credential: turnCred });
  }
  return servers;
}

interface StandbyCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  isConventional?: boolean;
}

export function StandbyCallModal({ isOpen, onClose, isConventional }: StandbyCallModalProps) {
  const scheduleInfo = useSupportSchedule();
  const conventional = isConventional ?? scheduleInfo.isConventional;
  const { session } = useSession();
  const [status, setStatus] = useState<
    'idle' | 'connecting' | 'calling' | 'in_queue' | 'connected' | 'error' | 'ended'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [callDuration, setCallDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isSpeaker, setIsSpeaker] = useState<boolean>(true);
  const [isScreenProtected, setIsScreenProtected] = useState<boolean>(false);

  // Posición y estado dinámico en la cola
  const [queuePosition, setQueuePosition] = useState<number>(1);
  const [isAdvisorRinging, setIsAdvisorRinging] = useState<boolean>(false);
  const [answeredAdvisor, setAnsweredAdvisor] = useState<{ exten: string; name: string } | null>(null);

  // Datos de identificación tomados automáticamente del usuario registrado
  const clientName = session?.user?.name || 'Cliente';
  const clientEmail = session?.user?.email || '';
  const clientPhone = session?.user?.phone || 'WebRTC';

  const phoneRef = useRef<JsSIP.UA | null>(null);
  const sessionRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<any>(null);

  // Al abrir el modal, iniciar inmediatamente la llamada con los datos registrados
  useEffect(() => {
    if (isOpen) {
      setErrorMessage('');
      setQueuePosition(1);
      setIsAdvisorRinging(false);
      setAnsweredAdvisor(null);
      startCall();
    } else {
      cleanupResources();
    }
  }, [isOpen]);

  useEffect(() => {
    if (status === 'connected' || status === 'in_queue') {
      timerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setCallDuration(0);
      setIsScreenProtected(false);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status]);

  // Sincronización en tiempo real vía eventos del WebSocket
  useEffect(() => {
    const handleAnswered = (e: any) => {
      const detail = e.detail;
      if (!detail) return;
      console.log('[StandbyCallModal] Evento telephony:call_answered recibido:', detail);

      const myClinic = clientName.trim().toLowerCase();
      const myName = clientName.trim().toLowerCase();
      const evClinic = (detail.callerClinic || '').trim().toLowerCase();
      const evName = (detail.callerName || '').trim().toLowerCase();
      const evDisplay = (detail.callerDisplayName || '').trim().toLowerCase();

      // Verificar si la respuesta corresponde exactamente a esta clínica o a este llamante
      const isForMe =
        (evClinic && myClinic && evClinic === myClinic) ||
        (evName && myName && evName === myName) ||
        (evDisplay && myClinic && evDisplay.includes(myClinic)) ||
        (evDisplay && myName && evDisplay.includes(myName));

      if (isForMe) {
        console.log('[StandbyCallModal] ¡Nuestra llamada fue contestada por el asesor!', detail);
        if (detail.exten) {
          setAnsweredAdvisor({
            exten: detail.exten,
            name: detail.advisorName || `Ext. ${detail.exten}`,
          });
        }
        setIsAdvisorRinging(false);
        setStatus('connected');
      }
    };

    window.addEventListener('telephony:call_answered', handleAnswered);

    return () => {
      window.removeEventListener('telephony:call_answered', handleAnswered);
    };
  }, [clientName]);

  // Polling complementario mientras está en cola para actualizar posición exacta y estado de timbrado
  useEffect(() => {
    if (status !== 'in_queue') return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/api/telephony/status`);
        if (!res.ok) return;
        const data = await res.json();

        // 1. Actualizar posición en cola específicamente para este llamante
        const myName = clientName.trim().toLowerCase();
        const targetQueue = conventional ? (data.queues?.['400'] || data.queue) : (data.queues?.['500'] || data.queue);
        const callersList = targetQueue?.callers || data.queue?.callers || [];

        let foundPos = 0;
        if (Array.isArray(callersList) && callersList.length > 0) {
          const match = callersList.find((c: any) => {
            const cName = (c.callerName || '').toLowerCase();
            return myName && cName.includes(myName);
          });
          if (match && match.position) {
            foundPos = match.position;
          } else {
            foundPos = callersList.length;
          }
        } else if (data.callsWaiting && data.callsWaiting > 0) {
          foundPos = data.callsWaiting;
        }

        if (foundPos > 0) {
          setQueuePosition(foundPos);
        }

        // 2. Detectar si la llamada ya fue contestada (puenteada con el asesor o salió de cola)
        const standbyExt = data.extensions?.find((e: any) => e.exten === 'STANDBY');
        if (data.isBridged || standbyExt?.status === 'in_call') {
          setIsAdvisorRinging(false);
          setStatus('connected');
          return;
        }

        // 3. Detectar si un asesor está timbrando en este momento
        const ringingExt = data.extensions?.find((e: any) => e.status === 'ringing');
        setIsAdvisorRinging(!!ringingExt || !!data.isRinging);
      } catch {}
    }, 1200);

    return () => clearInterval(interval);
  }, [status, clientName]);

  // Recuperar audio inmediatamente cuando el usuario sale y vuelve a la pestaña o cambia de app
  useEffect(() => {
    const resumeAudio = () => {
      if (status !== 'in_queue' && status !== 'connected') return;

      console.log('[StandbyCallModal] Verificando y reanudando audio tras cambio de app/pestaña...');

      if (audioRef.current) {
        if (remoteStreamRef.current && audioRef.current.srcObject !== remoteStreamRef.current) {
          audioRef.current.srcObject = remoteStreamRef.current;
        }
        if (audioRef.current.paused) {
          audioRef.current.play().catch((err) => {
            console.warn('[StandbyCallModal] Reanudación de audio pospuesta:', err);
          });
        }
      }

      if (sessionRef.current && sessionRef.current.connection) {
        try {
          const receivers = sessionRef.current.connection.getReceivers();
          receivers.forEach((r: any) => {
            if (r.track && !r.track.enabled) {
              r.track.enabled = true;
            }
          });
        } catch {}
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resumeAudio();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', resumeAudio);
    window.addEventListener('touchstart', resumeAudio);
    window.addEventListener('click', resumeAudio);

    const keepAliveInterval = setInterval(() => {
      if (status === 'in_queue' || status === 'connected') {
        if (audioRef.current && audioRef.current.paused && remoteStreamRef.current) {
          audioRef.current.play().catch(() => {});
        }
      }
    }, 3000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', resumeAudio);
      window.removeEventListener('touchstart', resumeAudio);
      window.removeEventListener('click', resumeAudio);
      clearInterval(keepAliveInterval);
    };
  }, [status, isMuted]);

  function initUA(): JsSIP.UA {
    if (phoneRef.current) {
      if (phoneRef.current.isConnected()) {
        return phoneRef.current;
      }
      try {
        phoneRef.current.stop();
      } catch {}
      phoneRef.current = null;
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsHost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? 'soporte.factorres.com'
        : window.location.host;
    const socket = new JsSIP.WebSocketInterface(`${wsProtocol}//${wsHost}/ws`);
    const displayName = clientName;

    const configuration = {
      sockets: [socket],
      uri: `sip:web-caller@${wsHost}`,
      password: import.meta.env.VITE_PBX_WEBCALLER_PASS || '',
      display_name: displayName,
      register: false,
      session_timers: false,
      connection_recovery_min_interval: 2,
      connection_recovery_max_interval: 4,
    };

    const ua = new JsSIP.UA(configuration);
    phoneRef.current = ua;

    ua.on('connected', () => {
      console.log('[WebRTC] WebSocket conectado listo para llamadas');
    });

    ua.on('disconnected', () => {
      console.log('[WebRTC] WebSocket desconectado');
    });

    ua.start();
    return ua;
  }

  async function startCall() {
    setStatus('connecting');
    setErrorMessage('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('error');
      setErrorMessage(
        'El navegador bloqueó el micrófono (getUserMedia no disponible). Entra por https://soporteclientes.factorres.com'
      );
      return;
    }

    let userStream: MediaStream;
    try {
      userStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = userStream;
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(`Permiso de micrófono denegado: ${err.name || err.message}`);
      return;
    }

    const finalName = clientName;
    const finalClinic = clientName;
    const finalPhone = clientPhone;
    const finalEmail = clientEmail;

    fetch(`${API_URL}/api/telephony/caller-info`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: finalName,
        clinic: finalClinic,
        phone: finalPhone,
        email: finalEmail,
      }),
    }).catch(() => {});

    try {
      const ua = initUA();

      const makeCall = () => {
        console.log('[WebRTC] Iniciando sesión de llamada...');
        setStatus('calling');

        let iceDone = false;
        let iceTimer: ReturnType<typeof setTimeout> | null = null;
        let latestIceReady: (() => void) | null = null;
        const finishIce = () => {
          if (iceDone) return;
          iceDone = true;
          if (iceTimer) {
            clearTimeout(iceTimer);
            iceTimer = null;
          }
          if (latestIceReady) {
            try { latestIceReady(); } catch {}
          }
        };

        const eventHandlers = {
          icecandidate: (eventData: any) => {
            const cand = eventData.candidate?.candidate || '';
            console.log('[WebRTC] ICE candidate:', cand || '(complete)');
            if (typeof eventData.ready === 'function') {
              latestIceReady = eventData.ready;
            }
            if (iceDone || !latestIceReady) return;
            if (cand.includes('typ relay') || !eventData.candidate) {
              finishIce();
            } else if (!iceTimer) {
              iceTimer = setTimeout(finishIce, cand.includes('typ srflx') ? 600 : 1200);
            }
          },
          progress: () => {
            console.log('[WebRTC] Progreso de llamada recibido...');
            if (!conventional) {
              setIsAdvisorRinging(true);
            }
          },
          failed: (e: any) => {
            console.error('[WebRTC] Llamada fallida:', e);
            setStatus('error');
            setErrorMessage(`Llamada terminada: ${e.cause || 'Desconectado'}`);
            stopLocalStream();
          },
          ended: () => {
            console.log('[WebRTC] Llamada finalizada en Asterisk');
            setStatus('ended');
            stopLocalStream();
          },
          confirmed: () => {
            console.log('[WebRTC] Conectado a la central. Entrando a cola de atención...');
            // Permanece en in_queue con música de espera hasta que un asesor conteste
            setStatus('in_queue');
            if (audioRef.current) {
              audioRef.current.play().catch(console.warn);
            }
          },
          peerconnection: (data: any) => {
            console.log('[WebRTC] PeerConnection creado, vinculando stream de audio...');
            const pc = data.peerconnection as RTCPeerConnection;
            pc.addEventListener('track', (e: RTCTrackEvent) => {
              console.log('[WebRTC] Pista de audio remoto recibida:', e.track, e.streams);
              const remoteStream =
                e.streams && e.streams.length > 0 && e.streams[0]
                  ? e.streams[0]
                  : new MediaStream([e.track]);

              remoteStreamRef.current = remoteStream;

              if (audioRef.current) {
                audioRef.current.srcObject = remoteStream;
                audioRef.current.play().catch((err) => console.warn('Audio play:', err));
              }
            });
          },
        };

        const options = {
          eventHandlers,
          mediaStream: userStream,
          mediaConstraints: { audio: true, video: false },
          extraHeaders: [
            `X-Client-Name: ${finalName}`,
            `X-Client-Clinic: ${finalClinic}`,
            `X-Client-Phone: ${finalPhone}`,
            `X-Client-Email: ${finalEmail}`,
          ],
          pcConfig: {
            iceServers: getWebRtcIceServers(),
          },
        };

        const host = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') ? 'soporte.factorres.com' : window.location.host;
        const session = ua.call(`sip:standby@${host}`, options);
        sessionRef.current = session;

        session.on('icecandidate', (eventData: any) => {
          const cand = eventData.candidate?.candidate || '';
          if (cand.includes('typ relay') || cand.includes('typ srflx')) {
            if (typeof eventData.ready === 'function') eventData.ready();
          } else if (typeof eventData.ready === 'function') {
            setTimeout(() => { try { eventData.ready(); } catch {} }, 1000);
          }
        });

        session.on('reinvite', (e: any) => {
          console.log('[WebRTC] re-INVITE recibido en sesión:', e);
        });
        session.on('update', (e: any) => {
          console.log('[WebRTC] UPDATE recibido de Asterisk en sesión activa:', e);
          setIsAdvisorRinging(false);
          setStatus((curr) => (curr === 'in_queue' || curr === 'calling' ? 'connected' : curr));
        });
      };

      if (ua.isConnected()) {
        makeCall();
      } else {
        let called = false;
        const onConnected = () => {
          if (called) return;
          called = true;
          makeCall();
        };
        ua.on('connected', onConnected);
      }
    } catch (err: any) {
      stopLocalStream();
      setStatus('error');
      setErrorMessage(`Error inicializando llamada WebRTC: ${err.message}`);
    }
  }

  function stopLocalStream() {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  }

  function toggleMute() {
    if (!sessionRef.current) return;
    if (isMuted) {
      sessionRef.current.unmute({ audio: true });
      setIsMuted(false);
    } else {
      sessionRef.current.mute({ audio: true });
      setIsMuted(true);
    }
  }

  async function toggleSpeaker() {
    const nextSpeaker = !isSpeaker;
    setIsSpeaker(nextSpeaker);

    if (audioRef.current && 'setSinkId' in HTMLMediaElement.prototype) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioOutputs = devices.filter((d) => d.kind === 'audiooutput');

        if (audioOutputs.length > 1) {
          const targetDevice = nextSpeaker
            ? audioOutputs.find(
                (d) =>
                  d.label.toLowerCase().includes('speaker') ||
                  d.label.toLowerCase().includes('altavoz')
              ) || audioOutputs[audioOutputs.length - 1]
            : audioOutputs.find(
                (d) =>
                  d.deviceId === 'default' ||
                  d.label.toLowerCase().includes('earpiece') ||
                  d.label.toLowerCase().includes('auricular')
              ) || audioOutputs[0];

          if (targetDevice) {
            await (audioRef.current as any).setSinkId(targetDevice.deviceId);
            console.log('[WebRTC] Salida de audio cambiada a:', targetDevice.label || targetDevice.deviceId);
          }
        }
      } catch (err) {
        console.warn('[WebRTC] No se pudo cambiar dispositivo de salida:', err);
      }
    }
  }

  function cleanupResources() {
    stopLocalStream();
    setIsScreenProtected(false);
    remoteStreamRef.current = null;
    if (sessionRef.current) {
      try {
        sessionRef.current.terminate();
      } catch {}
      sessionRef.current = null;
    }
    if (phoneRef.current) {
      try {
        phoneRef.current.stop();
      } catch {}
      phoneRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.srcObject = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCallDuration(0);
    setIsAdvisorRinging(false);
    setAnsweredAdvisor(null);
  }

  function endCall() {
    if (sessionRef.current) {
      try {
        sessionRef.current.terminate();
      } catch {}
    }
    stopLocalStream();
    setStatus('ended');
  }

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remSecs.toString().padStart(2, '0')}`;
  };

  function handleClose() {
    cleanupResources();
    setStatus('idle');
    onClose();
  }

  if (!isOpen) return null;

  return (
    <>
      {/* MODO OREJA / PANTALLA APAGADA PARA MÓVILES */}
      {isScreenProtected && (status === 'calling' || status === 'in_queue' || status === 'connected') && (
        <div
          className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-between p-8 select-none"
          onDoubleClick={() => setIsScreenProtected(false)}
        >
          <div className="text-center pt-8">
            <div className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse mx-auto mb-3" />
            <p className="text-xs font-mono text-slate-400">
              {status === 'in_queue'
                ? `En cola (Posición #${queuePosition})`
                : conventional
                ? 'Llamada a Soporte'
                : 'Llamada a Stand by'} (
              {formatTime(callDuration)})
            </p>
          </div>

          <div className="text-center px-4">
            <div className="text-4xl mb-3 opacity-30">📱</div>
            <p className="text-xs text-slate-500 max-w-xs">
              Modo oreja activo (Pantalla protegida para llamadas).
            </p>
            <p className="text-[11px] text-slate-600 mt-2 font-medium">
              👉 Toca dos veces la pantalla para ver los controles
            </p>
            <button
              onClick={() => setIsScreenProtected(false)}
              className="mt-6 rounded-full border border-slate-700 bg-slate-900/50 px-4 py-2 text-xs text-slate-400 hover:text-white"
            >
              Mostrar pantalla
            </button>
          </div>

          <div className="pb-8">
            <button
              onClick={endCall}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600/90 text-white text-2xl shadow-xl active:scale-90 transition cursor-pointer"
              title="Colgar llamada"
            >
              📞
            </button>
          </div>
        </div>
      )}

      {/* MODAL PRINCIPAL */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
      >
        <audio ref={audioRef} autoPlay playsInline />

        <div className="relative w-full max-w-md rounded-2xl bg-[#001d32] border border-[#06a1b9]/40 p-6 shadow-2xl text-white">
          {/* Cabecera */}
          <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#06a1b9]/20 text-[#80deea] border border-[#06a1b9]/30">
                📞
              </div>
              <div>
                <h3 className="font-bold text-sm text-slate-100">
                  {conventional ? 'Llamada a Soporte' : 'Llamada a Stand by'}
                </h3>
                <p className="text-xs text-slate-400">
                  {conventional ? 'Atención en Horario Regular' : 'Guardia de Turno Standby'}
                </p>
              </div>
            </div>
            <button
              onClick={handleClose}
              className="text-slate-400 hover:text-white transition rounded-lg p-1 hover:bg-white/10 cursor-pointer"
              title="Cerrar ventana"
            >
              ✕
            </button>
          </div>

          {/* Badge del Usuario Registrado */}
          <div className="w-full flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3.5 py-2 mb-3 text-xs">
            <div className="flex items-center gap-2 text-left">
              <span className="text-base">🏥</span>
              <div>
                <p className="font-bold text-white text-xs">{clientName}</p>
                <p className="text-[11px] text-slate-400">{clientEmail}</p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
              Autenticado
            </span>
          </div>

          {/* Cuerpo del Estado de Llamada */}
          <div className="flex flex-col items-center justify-center py-2 text-center">

            {status === 'connecting' && (
              <>
                <div className="h-20 w-20 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-3xl mb-4 animate-spin">
                  ⏳
                </div>
                <p className="text-sm font-semibold text-amber-300">Conectando con la central...</p>
                <p className="text-xs text-slate-400 mt-1">Abriendo canal de voz directo...</p>
              </>
            )}

            {status === 'calling' && (
              <>
                <div className="h-20 w-20 rounded-full bg-[#06a1b9]/20 border-2 border-[#06a1b9] flex items-center justify-center text-3xl mb-4 text-[#80deea] animate-ping">
                  📲
                </div>
                <p className="text-sm font-semibold text-[#80deea]">Contactando Central...</p>
                <p className="text-xs text-slate-300 mt-1">Ingresando a la cola de atención...</p>
              </>
            )}

            {status === 'in_queue' && (
              <>
                <div className="relative mb-3 flex items-center justify-center">
                  <div className="h-20 w-20 rounded-full bg-indigo-500/20 border-2 border-indigo-400 flex items-center justify-center text-3xl text-indigo-300 animate-pulse">
                    🎵
                  </div>
                  <div className="absolute -bottom-1 -right-1 h-6 w-6 rounded-full bg-emerald-500 flex items-center justify-center text-[10px] text-white font-bold animate-ping" />
                </div>

                <span className="rounded-full bg-indigo-500/20 px-3 py-0.5 text-xs font-bold text-indigo-300 border border-indigo-500/30">
                  EN COLA DE ESPERA
                </span>

                {/* Indicador destacado de Posición en Cola */}
                <div className="mt-3 flex flex-col items-center gap-1">
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-xs shadow-sm">
                    <span>🔢</span>
                    <span>Posición en fila: #{queuePosition > 0 ? queuePosition : 1}</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    {queuePosition <= 1
                      ? '¡Eres el siguiente! Un consultor te atenderá en breve.'
                      : `Hay ${queuePosition - 1} persona(s) delante de ti.`}
                  </p>
                </div>

                {/* Estado dinámico de timbrado / búsqueda */}
                {isAdvisorRinging ? (
                  <div className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-400 animate-pulse bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                    <span>🔔 Conectando con asesor... Timbrando en soporte</span>
                  </div>
                ) : (
                  <p className="text-xs text-slate-300 mt-2.5 max-w-xs">
                    Escuchas la música de espera mientras un técnico de soporte toma tu llamada.
                  </p>
                )}

                <p className="text-xl font-mono font-bold text-white mt-3">{formatTime(callDuration)}</p>
              </>
            )}

            {status === 'connected' && (
              <>
                <div className="h-20 w-20 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center text-3xl mb-3 text-emerald-300 animate-pulse">
                  🗣️
                </div>
                <span className="rounded-full bg-emerald-500/20 px-3.5 py-0.5 text-xs font-bold text-emerald-300 border border-emerald-500/30">
                  {conventional ? 'EN LLAMADA CON SOPORTE' : 'EN LLAMADA A STAND BY'}
                </span>
                <p className="text-xs text-emerald-300 font-semibold mt-1.5">
                  {answeredAdvisor
                    ? `Atendido por: ${answeredAdvisor.name} (Ext. ${answeredAdvisor.exten})`
                    : 'Conectado con técnico de turno'}
                </p>
                <p className="text-2xl font-mono font-bold text-white mt-2">{formatTime(callDuration)}</p>
              </>
            )}

            {status === 'ended' && (
              <>
                <div className="h-20 w-20 rounded-full bg-slate-700 flex items-center justify-center text-3xl mb-4 text-slate-400">
                  📵
                </div>
                <p className="text-sm font-semibold text-slate-300">Llamada finalizada</p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  <button
                    onClick={startCall}
                    className="rounded-lg bg-gradient-to-r from-[#06a1b9] to-[#0288d1] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110 active:scale-95 transition cursor-pointer"
                  >
                    Volver a llamar
                  </button>
                  <button
                    onClick={handleClose}
                    className="rounded-lg bg-white/10 hover:bg-white/15 px-4 py-2.5 text-xs font-semibold text-slate-300 transition cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </>
            )}

            {status === 'error' && (
              <div className="text-left bg-rose-950/40 border border-rose-500/40 rounded-xl p-4 text-rose-200">
                <div className="flex items-center gap-2 font-bold text-sm text-rose-300 mb-1">
                  <span>⚠️</span> Error en la llamada
                </div>
                <p className="text-xs leading-relaxed">{errorMessage}</p>
                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => {
                      setStatus('idle');
                      startCall();
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 transition cursor-pointer"
                  >
                    Reintentar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Controles de Llamada Activa */}
          {(status === 'calling' || status === 'in_queue' || status === 'connected') && (
            <div className="border-t border-white/10 pt-4 mt-2 space-y-3">
              <div className="flex items-center justify-center gap-4">
                {/* Botón Silenciar Micrófono */}
                <button
                  onClick={toggleMute}
                  className={`flex h-12 w-12 items-center justify-center rounded-full text-lg transition cursor-pointer ${
                    isMuted
                      ? 'bg-rose-500/30 text-rose-300 border border-rose-500/50'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                  title={isMuted ? 'Activar Micrófono' : 'Silenciar Micrófono'}
                >
                  {isMuted ? '🔇' : '🎙️'}
                </button>

                {/* Botón Altavoz / Auricular */}
                <button
                  onClick={toggleSpeaker}
                  className={`flex h-12 w-12 items-center justify-center rounded-full text-lg transition cursor-pointer ${
                    isSpeaker
                      ? 'bg-sky-600/40 text-sky-300 border border-sky-400/40'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                  title={
                    isSpeaker
                      ? 'Salida: Altavoz (Cambiar a Auricular)'
                      : 'Salida: Auricular (Cambiar a Altavoz)'
                  }
                >
                  {isSpeaker ? '🔊' : '👂'}
                </button>

                {/* Botón Modo Oreja / Pantalla Negra */}
                <button
                  onClick={() => setIsScreenProtected(true)}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 text-lg transition cursor-pointer"
                  title="Apagar pantalla / Modo oreja (Evita toques involuntarios al acercar a la oreja)"
                >
                  📱
                </button>

                {/* Botón Colgar */}
                <button
                  onClick={endCall}
                  className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-600 text-white text-lg shadow-lg hover:bg-rose-500 active:scale-90 transition cursor-pointer"
                  title="Colgar llamada"
                >
                  📞
                </button>
              </div>

              {/* Indicadores informativos */}
              <div className="flex items-center justify-center gap-4 text-[11px] text-slate-400 text-center">
                <span>{isSpeaker ? '🔊 Altavoz activo' : '👂 Auricular'}</span>
                <span>•</span>
                <button
                  onClick={() => setIsScreenProtected(true)}
                  className="text-[#80deea] underline hover:text-white cursor-pointer"
                >
                  Modo Oreja (apagar pantalla)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
