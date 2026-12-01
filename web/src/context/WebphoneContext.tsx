import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as JsSIP from 'jssip';
import { useAuth } from './AuthContext';
import { api } from '../lib/api';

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

class HtmlRingtone {
  public audio: HTMLAudioElement | null = null;
  private isRinging = false;
  public isUnlocked = false;

  public init() {
    if (typeof window === 'undefined') return;
    if (!this.audio) {
      this.audio = new Audio('/ringtone.wav');
      this.audio.loop = true;
      this.audio.preload = 'auto';
    }
  }

  public unlock() {
    this.init();
    if (!this.audio || this.isUnlocked) return;

    try {
      this.audio.volume = 0.01;
      const playPromise = this.audio.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            if (!this.isRinging && this.audio) {
              this.audio.pause();
              this.audio.currentTime = 0;
              this.audio.volume = 1.0;
            }
            this.isUnlocked = true;
            console.log('[Webphone] Motor de sonido desbloqueado correctamente');
          })
          .catch((err) => {
            console.debug('[Webphone] Desbloqueo de sonido pendiente de interacción:', err);
          });
      }
    } catch (_) {}
  }

  public play() {
    this.init();
    this.isRinging = true;

    if (this.audio) {
      this.audio.currentTime = 0;
      this.audio.volume = 1.0;
      const playPromise = this.audio.play();

      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            this.isUnlocked = true;
          })
          .catch((err) => {
            console.warn('[Webphone] Autoplay bloqueado por Chrome hasta el primer clic:', err.message);

            // Escuchar inmediatamente cualquier interacción (clic, tecla, foco, toque)
            // para disparar el sonido al instante en cuanto el usuario toque cualquier parte
            const startOnInteraction = () => {
              if (this.isRinging && this.audio) {
                this.audio.currentTime = 0;
                this.audio.volume = 1.0;
                this.audio.play().catch(console.warn);
                this.isUnlocked = true;
              }
              window.removeEventListener('click', startOnInteraction, true);
              window.removeEventListener('keydown', startOnInteraction, true);
              window.removeEventListener('pointerdown', startOnInteraction, true);
              window.removeEventListener('focus', startOnInteraction, true);
            };

            window.addEventListener('click', startOnInteraction, true);
            window.addEventListener('keydown', startOnInteraction, true);
            window.addEventListener('pointerdown', startOnInteraction, true);
            window.addEventListener('focus', startOnInteraction, true);
          });
      }
    }
  }

  public stop() {
    this.isRinging = false;
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
    }
  }
}

const ringtone = new HtmlRingtone();

export interface IncomingCallInfo {
  callerNum: string;
  callerName: string;
  clinic?: string;
  phone?: string;
  email?: string;
}

export interface ActiveCallInfo {
  callerNum: string;
  callerName: string;
  clinic?: string;
  phone?: string;
  email?: string;
  duration: number;
  isMuted: boolean;
  isRinging?: boolean;
  isOutbound?: boolean;
}

interface WebphoneContextType {
  isRegistered: boolean;
  userExten: string | null;
  dndStatus: boolean;
  pausedStatus: boolean;
  incomingCall: IncomingCallInfo | null;
  activeCall: ActiveCallInfo | null;
  isAnswering: boolean;
  answerCall: () => void;
  rejectCall: () => void;
  hangupCall: () => void;
  toggleMute: () => void;
  sendDTMF: (tone: string) => void;
  setDND: (enabled: boolean) => Promise<void>;
  setPause: (paused: boolean) => Promise<void>;
  requestNotificationPermission: () => void;
  notificationGranted: boolean;
  audioUnlocked: boolean;
  unlockAudio: () => void;
  makeCall: (targetNumber: string, targetName?: string) => Promise<void>;
}

const WebphoneContext = createContext<WebphoneContextType | null>(null);


function attachIceGatheringHelper(session: any, label: string) {
  let iceDone = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let latestReady: (() => void) | null = null;

  const finish = () => {
    if (iceDone) return;
    iceDone = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (latestReady) {
      try {
        latestReady();
      } catch {}
    }
  };

  session.on('icecandidate', (eventData: any) => {
    const cand = eventData.candidate?.candidate || '';
    console.log(`[${label}] ICE candidate:`, cand || '(complete)');
    if (typeof eventData.ready === 'function') {
      latestReady = eventData.ready;
    }
    if (iceDone || !latestReady) return;
    if (cand.includes('typ relay') || !eventData.candidate) {
      finish();
    } else if (!fallbackTimer) {
      fallbackTimer = setTimeout(finish, cand.includes('typ srflx') ? 600 : 1200);
    }
  });
}

export function WebphoneProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [isRegistered, setIsRegistered] = useState(false);
  const [dndStatus, setDndStatus] = useState(false);
  const [pausedStatus, setPausedStatus] = useState(false);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(null);
  const [isAnswering, setIsAnswering] = useState(false);
  
  // Guardar estado persistente en localStorage para que no vuelva a pedirlo tras Ctrl + F5
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('webphone_audio_enabled') === 'true';
    }
    return false;
  });

  const [notificationGranted, setNotificationGranted] = useState(
    typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );

  const phoneRef = useRef<JsSIP.UA | null>(null);
  const currentSessionRef = useRef<any>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeTimerRef = useRef<any>(null);
  const titleTimerRef = useRef<any>(null);
  const originalTitleRef = useRef<string>('SismaSalud Soporte');
  const activeNotificationRef = useRef<Notification | null>(null);

  const userExten = user?.sipExtension || null;
  const userPassword = user?.sipPassword || '';

  const unlockAudio = () => {
    ringtone.unlock();
    setAudioUnlocked(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('webphone_audio_enabled', 'true');
    }
  };

  const requestNotificationPermission = () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      Notification.requestPermission().then((perm) => {
        setNotificationGranted(perm === 'granted');
      });
    }
  };

  useEffect(() => {
    originalTitleRef.current = document.title || 'SismaSalud Soporte';

    // Si ya fue desbloqueado previamente en este navegador, inicializar el audio
    if (typeof window !== 'undefined' && localStorage.getItem('webphone_audio_enabled') === 'true') {
      ringtone.init();
    }

    // Desbloquear motor de audio en el primer clic/tecla global
    const handleGlobalInteraction = () => {
      unlockAudio();
    };

    window.addEventListener('click', handleGlobalInteraction, { capture: true });
    window.addEventListener('keydown', handleGlobalInteraction, { capture: true });
    window.addEventListener('pointerdown', handleGlobalInteraction, { capture: true });

    const audio = document.createElement('audio');
    audio.autoplay = true;
    audioRef.current = audio;
    document.body.appendChild(audio);

    if (!userExten || !userPassword) {
      setIsRegistered(false);
      return () => {
        audio.remove();
        window.removeEventListener('click', handleGlobalInteraction, { capture: true });
        window.removeEventListener('keydown', handleGlobalInteraction, { capture: true });
        window.removeEventListener('pointerdown', handleGlobalInteraction, { capture: true });
      };
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsHost = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? 'soporte.factorres.com'
      : window.location.host;

    const socket = new JsSIP.WebSocketInterface(`${wsProtocol}//${wsHost}/ws`);
    const configuration = {
      sockets: [socket],
      uri: `sip:${userExten}@${wsHost}`,
      password: userPassword,
      register: true,
      session_timers: false,
    };

    const ua = new JsSIP.UA(configuration);
    phoneRef.current = ua;

    ua.on('registered', () => {
      console.log(`[Webphone] Extensión ${userExten} registrada en Asterisk vía WebRTC`);
      setIsRegistered(true);
    });

    ua.on('unregistered', () => {
      console.log(`[Webphone] Extensión ${userExten} desregistrada`);
      setIsRegistered(false);
    });

    ua.on('registrationFailed', (e) => {
      console.warn(`[Webphone] Error registrando extensión ${userExten}:`, e.cause);
      setIsRegistered(false);
    });

    ua.on('newRTCSession', (data: any) => {
      const session = data.session;
      if (session.direction === 'incoming') {
        // VERIFICACIÓN DE OCUPADO: Si ya está en llamada activa o ya hay una llamada timbrando, rechazar inmediatamente con 486 Busy Here
        if (currentSessionRef.current && !currentSessionRef.current.isEnded()) {
          console.warn(`[Webphone] Extensión ${userExten} ocupada. Rechazando llamada entrante adicional con 486 Busy.`);
          try {
            session.terminate({
              status_code: 486,
              reason_phrase: 'Busy Here',
            });
          } catch (e) {
            console.warn('[Webphone] Error rechazando llamada ocupada:', e);
          }
          return;
        }

        currentSessionRef.current = session;
        setIsAnswering(false);
        let rawNum = session.remote_identity.uri.user || 'Desconocido';
        let rawName = session.remote_identity.display_name || 'Cliente Standby';

        // Parsear independientemente nombre y clínica desde el display_name del SIP INVITE: "Nombre (Clinica)"
        let parsedCallerName = rawName;
        let parsedClinic = '';
        const clinicMatch = rawName.match(/^(.*?)\s*\((.*?)\)$/);
        if (clinicMatch) {
          parsedCallerName = clinicMatch[1].trim();
          parsedClinic = clinicMatch[2].trim();
        }

        setIncomingCall({
          callerNum: rawNum,
          callerName: parsedCallerName,
          clinic: parsedClinic || undefined,
          phone: rawNum,
        });

        // 1. INTRUSIVO: Tono HTML5 en bucle continuo
        ringtone.play();

        // 2. INTRUSIVO: Notificación de Windows persistente con acción directa
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            const notif = new Notification('🚨 LLAMADA ENTRANTE DE SOPORTE', {
              body: `Cliente: ${rawName} (${rawNum})\nHaz clic para contestar de inmediato.`,
              icon: '/sismasalud.png',
              requireInteraction: true,
              tag: 'support-call-incoming',
            });
            notif.onclick = () => {
              window.focus();
              ringtone.play();
              notif.close();
            };
            activeNotificationRef.current = notif;
          } catch (err) {
            console.warn('Error mostrando notificación:', err);
          }
        }

        // 3. INTRUSIVO: Título alternante en la pestaña
        let flip = false;
        if (titleTimerRef.current) clearInterval(titleTimerRef.current);
        titleTimerRef.current = setInterval(() => {
          document.title = flip ? '🚨 ¡LLAMADA ENTRANTE! 🚨' : `📞 TIMBRANDO (Ext. ${userExten})`;
          flip = !flip;
        }, 800);

        // 4. INTRUSIVO: Vibración solo en dispositivos móviles
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator && /Mobi|Android/i.test(navigator.userAgent)) {
          try {
            navigator.vibrate([500, 250, 500, 250, 1000]);
          } catch (_) {}
        }

        // 5. Esperar candidato TURN relay / srflx antes de enviar 200 OK
        attachIceGatheringHelper(session, 'Webphone Incoming');

        // 6. Vincular audio remoto inmediatamente cuando se cree el peerconnection
        session.on('peerconnection', (pData: any) => {
          const pc = pData.peerconnection as RTCPeerConnection;
          pc.addEventListener('track', (e: RTCTrackEvent) => {
            console.log('[Webphone] Pista de audio remoto recibida:', e.track);
            const remoteStream = (e.streams && e.streams.length > 0 && e.streams[0])
              ? e.streams[0]
              : new MediaStream([e.track]);

            if (audioRef.current) {
              audioRef.current.srcObject = remoteStream;
              audioRef.current.volume = 1.0;
              audioRef.current.play().catch((err) => console.warn('[Webphone] Audio play error:', err));
            }

            e.track.onunmute = () => {
              console.log('[Webphone] Pista de audio remoto desmuteada por Asterisk');
              if (audioRef.current) {
                audioRef.current.play().catch(console.warn);
              }
            };
          });
        });

        session.on('connecting', () => {
          ringtone.stop();
        });

        const establishActiveCall = () => {
          stopAlerts();
          const currentInfo = incomingCall;
          setIncomingCall(null);
          setIsAnswering(false);
          setActiveCall((prev) => {
            if (prev) return prev;
            return {
              callerNum: currentInfo?.callerNum || rawNum,
              callerName: currentInfo?.callerName || rawName,
              clinic: currentInfo?.clinic,
              phone: currentInfo?.phone,
              email: currentInfo?.email,
              duration: 0,
              isMuted: false,
            };
          });
          if (audioRef.current) {
            audioRef.current.play().catch(console.warn);
          }
          // Notificación delegada a answerCall con los metadatos completos del llamante
        };

        session.on('accepted', () => {
          console.log('[Webphone] Llamada aceptada (200 OK enviado)');
          establishActiveCall();
        });

        session.on('confirmed', () => {
          console.log('[Webphone] Llamada confirmada (ACK recibido de Asterisk)');
          establishActiveCall();
        });

        session.on('ended', () => cleanupCall());
        session.on('failed', () => cleanupCall());
      }
    });

    ua.start();

    return () => {
      stopAlerts();
      if (audioRef.current) audioRef.current.remove();
      if (phoneRef.current) phoneRef.current.stop();
      window.removeEventListener('click', handleGlobalInteraction, { capture: true });
      window.removeEventListener('keydown', handleGlobalInteraction, { capture: true });
      window.removeEventListener('pointerdown', handleGlobalInteraction, { capture: true });
    };
  }, [userExten, userPassword]);

  useEffect(() => {
    if (activeCall) {
      activeTimerRef.current = setInterval(() => {
        setActiveCall((prev) => (prev && !prev.isRinging ? { ...prev, duration: prev.duration + 1 } : prev));
      }, 1000);
    } else {
      if (activeTimerRef.current) clearInterval(activeTimerRef.current);
      activeTimerRef.current = null;
    }
    return () => {
      if (activeTimerRef.current) clearInterval(activeTimerRef.current);
    };
  }, [activeCall]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && activeCall && audioRef.current?.paused) {
        audioRef.current.play().catch(console.warn);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [activeCall]);

  const stopAlerts = () => {
    ringtone.stop();
    if (titleTimerRef.current) {
      clearInterval(titleTimerRef.current);
      titleTimerRef.current = null;
      document.title = originalTitleRef.current;
    }
    if (activeNotificationRef.current) {
      activeNotificationRef.current.close();
      activeNotificationRef.current = null;
    }
  };

  const cleanupCall = (reason: string = 'SESSION_ENDED') => {
    stopAlerts();
    const currExt = userExten || '101';
    setIncomingCall(null);
    setActiveCall(null);
    setIsAnswering(false);
    currentSessionRef.current = null;
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.srcObject = null;
    }
    api('/api/telephony/ended', {
      method: 'POST',
      body: { exten: currExt, reason },
    }).catch((err) => console.warn('[Webphone] Error notificando llamada finalizada:', err));
  };

  const answerCall = async () => {
    const session = currentSessionRef.current;
    if (!session || isAnswering) return;

    if (session.isEstablished && session.isEstablished()) {
      console.log('[Webphone] Llamada ya establecida');
      return;
    }

    setIsAnswering(true);
    stopAlerts();
    unlockAudio();

    try {
      // 1. Obtener acceso al micrófono primero
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        localStreamRef.current = stream;
      } catch (micErr: any) {
        console.error('[Webphone] Permiso de micrófono falló:', micErr);
        alert(`No se pudo acceder al micrófono: ${micErr.name || micErr.message}. Revisa los permisos de tu navegador.`);
        setIsAnswering(false);
        return;
      }

      // 2. Comprobar que la sesión sigue en estado válido (STATUS_WAITING_FOR_ANSWER = 4)
      if (session.status !== undefined && session.status !== 4) {
        console.warn('[Webphone] La sesión ya no está esperando respuesta (estado ' + session.status + ')');
        setIsAnswering(false);
        return;
      }

      // 3. Ocultar modal de inmediato y mostrar widget de llamada activa
      const fallbackNum = session.remote_identity.uri.user || 'Desconocido';
      const fallbackName = session.remote_identity.display_name || 'Cliente Standby';
      const currentInfo = incomingCall;
      setIncomingCall(null);
      setActiveCall({
        callerNum: currentInfo?.callerNum || fallbackNum,
        callerName: currentInfo?.callerName || fallbackName,
        clinic: currentInfo?.clinic,
        phone: currentInfo?.phone,
        email: currentInfo?.email,
        duration: 0,
        isMuted: false,
      });

      // 4. Contestar la llamada pasando el stream de audio del micrófono
      session.answer({
        mediaStream: stream,
        mediaConstraints: { audio: true, video: false },
        pcConfig: {
          iceServers: getWebRtcIceServers(),
        },
      });
      api('/api/telephony/answered', {
        method: 'POST',
        body: {
          exten: userExten || '101',
          advisorName: user?.name,
          advisorId: user?.id,
          callerName: currentInfo?.callerName || fallbackName,
          callerClinic: currentInfo?.clinic || '',
          callerPhone: currentInfo?.callerNum || fallbackNum,
          callerDisplayName: fallbackName,
        },
      }).catch(console.warn);
      setIsAnswering(false);
    } catch (err: any) {
      console.error('[Webphone] Error al contestar:', err);
      setIsAnswering(false);
    }
  };

  const rejectCall = () => {
    const info = incomingCall;
    if (currentSessionRef.current) {
      try {
        currentSessionRef.current.terminate({
          status_code: 486,
          reason_phrase: 'Busy Here',
        });
      } catch (e) {
        console.warn('[Webphone] Error terminando llamada:', e);
      }
    }
    api('/api/telephony/call-rejected', {
      method: 'POST',
      body: {
        exten: userExten || '101',
        advisorName: user?.name,
        advisorId: user?.id,
        callerName: info?.callerName,
        callerClinic: info?.clinic,
      },
    }).catch(console.warn);
    cleanupCall('REJECTED');
  };

  const hangupCall = () => {
    const call = activeCall;
    if (currentSessionRef.current) {
      try {
        currentSessionRef.current.terminate();
      } catch (e) {
        console.warn('[Webphone] Error colgando llamada:', e);
      }
    }
    api('/api/telephony/ended', {
      method: 'POST',
      body: {
        exten: userExten || '101',
        reason: 'ADVISOR_HUNG_UP',
        callerClinic: call?.clinic,
        callerName: call?.callerName,
      },
    }).catch(console.warn);
    cleanupCall('ADVISOR_HUNG_UP');
  };

  const toggleMute = () => {
    if (currentSessionRef.current && activeCall) {
      if (activeCall.isMuted) {
        currentSessionRef.current.unmute();
        setActiveCall({ ...activeCall, isMuted: false });
      } else {
        currentSessionRef.current.mute();
        setActiveCall({ ...activeCall, isMuted: true });
      }
    }
  };

  const sendDTMF = (tone: string) => {
    if (currentSessionRef.current) {
      try {
        currentSessionRef.current.sendDTMF(tone);
      } catch (e) {
        console.warn('[Webphone] Error enviando DTMF:', e);
      }
    }
  };

  const setDND = async (enabled: boolean) => {
    if (!userExten) return;
    try {
      await api('/api/telephony/dnd', {
        method: 'POST',
        body: { exten: userExten, enabled },
      });
      setDndStatus(enabled);
    } catch (err: any) {
      alert(`Error cambiando DND: ${err.message}`);
    }
  };

  const setPause = async (paused: boolean) => {
    if (!userExten) return;
    try {
      await api('/api/telephony/pause', {
        method: 'POST',
        body: { exten: userExten, paused },
      });
      setPausedStatus(paused);
    } catch (err: any) {
      alert(`Error pausando extensión: ${err.message}`);
    }
  };

  const makeCall = async (targetNumber: string, targetName?: string) => {
    if (!phoneRef.current) {
      alert('El Webphone no está inicializado.');
      return;
    }
    const cleanNum = targetNumber.replace(/[^0-9]/g, '');
    if (!cleanNum) {
      alert('Ingresa un número válido para llamar.');
      return;
    }

    unlockAudio();

    try {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        localStreamRef.current = stream;
      } catch (micErr: any) {
        alert(`No se pudo acceder al micrófono: ${micErr.message}`);
        return;
      }

      // Normalizar número a 10 dígitos para celular Colombia (ej: 3245760052)
      let dialedNum = cleanNum;
      if (dialedNum.length === 12 && dialedNum.startsWith('57')) {
        dialedNum = dialedNum.substring(2);
      }
      const targetUri = `sip:${dialedNum}@192.155.95.48`;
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
          try {
            latestIceReady();
          } catch {}
        }
      };

      const options = {
        mediaStream: stream,
        mediaConstraints: { audio: true, video: false },
        pcConfig: {
          iceServers: getWebRtcIceServers(),
        },
        eventHandlers: {
          icecandidate: (eventData: any) => {
            const cand = eventData.candidate?.candidate || '';
            console.log('[Webphone Outbound] ICE candidate:', cand || '(complete)');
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
          peerconnection: (pData: any) => {
            const pc = pData.peerconnection as RTCPeerConnection;
            console.log('[Webphone Outbound] PeerConnection creado, vinculando audio remoto...');
            pc.addEventListener('iceconnectionstatechange', () => {
              console.log('[Webphone Outbound] ICE state:', pc.iceConnectionState);
            });
            pc.addEventListener('track', (e: RTCTrackEvent) => {
              console.log('[Webphone] Pista de audio remoto de llamada saliente recibida:', e.track);
              const remoteStream = (e.streams && e.streams.length > 0 && e.streams[0])
                ? e.streams[0]
                : new MediaStream([e.track]);

              if (audioRef.current) {
                audioRef.current.srcObject = remoteStream;
                audioRef.current.volume = 1.0;
                audioRef.current.play().catch((err) => console.warn('[Webphone] Audio play error:', err));
              }

              e.track.onunmute = () => {
                if (audioRef.current) {
                  audioRef.current.play().catch(console.warn);
                }
              };
            });
          },
          progress: () => {
            console.log('[Webphone] Llamada saliente en progreso (timbrando en destino)...');
          },
          confirmed: () => {
            console.log('[Webphone] Llamada saliente contestada con éxito');
            setActiveCall((prev) => (prev ? { ...prev, isRinging: false, duration: 0 } : null));
            if (audioRef.current && audioRef.current.paused && audioRef.current.srcObject) {
              audioRef.current.play().catch(console.warn);
            }
          },
          ended: () => {
            console.log('[Webphone] Llamada saliente terminada');
            cleanupCall('OUTBOUND_ENDED');
          },
          failed: (e: any) => {
            console.warn('[Webphone] Llamada saliente falló:', e?.cause, e);
            cleanupCall('OUTBOUND_FAILED');
          },
        },
      };

      console.log(`[Webphone] Iniciando llamada WebRTC saliente hacia ${targetUri}...`);
      const session = phoneRef.current.call(targetUri, options);
      currentSessionRef.current = session;

      setActiveCall({
        callerNum: dialedNum,
        callerName: targetName || `Cliente (+57 ${dialedNum})`,
        duration: 0,
        isMuted: false,
        isRinging: true,
        isOutbound: true,
      });
    } catch (err: any) {
      console.error('[Webphone] Error originando llamada:', err);
      alert('Error al originar llamada: ' + (err.message || 'Error'));
    }
  };

  return (
    <WebphoneContext.Provider
      value={{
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
        makeCall,
      }}
    >
      {children}
    </WebphoneContext.Provider>
  );
}

export function useWebphone() {
  const ctx = useContext(WebphoneContext);
  if (!ctx) {
    throw new Error('useWebphone must be used within a WebphoneProvider');
  }
  return ctx;
}
