import { useState, useEffect, useRef, useCallback } from 'react';
import { api, resolveMediaUrl } from '../api';
import { useSession } from '../context/SessionContext';
import { useRealtime } from '../context/RealtimeContext';
import { StatusPill } from '../components/StatusPill';
import { Avatar } from '../components/Avatar';
import { StandbyCallModal } from '../components/StandbyCallModal';
import { ImageViewerModal } from '../components/ImageViewerModal';
import { useSupportSchedule } from '../hooks/useSupportSchedule';
import { formatTime } from '../format';
import type { ChatDetail, Message } from '../types';

interface ChatDetailPageProps {
  chatId: string;
  onBack: () => void;
}

export function ChatDetailPage({ chatId, onBack }: ChatDetailPageProps) {
  const { user } = useSession();
  const { version, previews, setTyping } = useRealtime();

  const [detail, setDetail] = useState<ChatDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [requestingHuman, setRequestingHuman] = useState(false);
  const [closing, setClosing] = useState(false);

  // Imágenes
  const [selectedImage, setSelectedImage] = useState<{
    base64: string;
    filename: string;
    previewUrl: string;
    mimeType?: string;
  } | null>(null);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const { isConventional, callLabel, callActionText } = useSupportSchedule();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const preview = previews[chatId];

  const loadChat = useCallback(async (silent = false) => {
    try {
      const data = await api.getChat(chatId);
      setDetail(data);
      setError(null);
    } catch (err: any) {
      if (!silent) {
        setError(err?.message || 'Error cargando la consulta');
      }
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  useEffect(() => {
    loadChat(true);
  }, [version, loadChat]);

  // Scroll al final al recibir mensajes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail?.messages.length, preview?.typing, preview?.preview]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Por favor selecciona un archivo de imagen (PNG, JPG, WEBP).');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      setSelectedImage({
        base64,
        filename: file.name,
        previewUrl,
        mimeType: file.type,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!text.trim() && !selectedImage) || sending || detail?.chat.status === 'CLOSED') {
      return;
    }

    const messageText = text.trim();
    setText('');
    setSending(true);

    try {
      let imageUrl: string | null = null;
      if (selectedImage) {
        const uploadRes = await api.uploadImage(
          selectedImage.base64,
          selectedImage.filename,
          selectedImage.mimeType,
        );
        imageUrl = uploadRes.url;
        setSelectedImage(null);
      }

      await api.sendMessage(chatId, messageText, imageUrl);
      setTyping(chatId, false);
      await loadChat(true);
    } catch (err: any) {
      alert(err?.message || 'No se pudo enviar el mensaje.');
      setText(messageText);
    } finally {
      setSending(false);
    }
  };

  const handleRequestHuman = async () => {
    if (!window.confirm('¿Deseas transferir esta conversación a un consultor humano de soporte?')) {
      return;
    }
    setRequestingHuman(true);
    try {
      await api.requestHuman(chatId);
      await loadChat(true);
    } catch (err: any) {
      alert(err?.message || 'Error solicitando asesor.');
    } finally {
      setRequestingHuman(false);
    }
  };

  const handleCloseChat = async () => {
    if (!window.confirm('¿Confirmas que tu consulta fue resuelta y deseas cerrarla?')) {
      return;
    }
    setClosing(true);
    try {
      await api.closeChat(chatId);
      await loadChat(true);
    } catch (err: any) {
      alert(err?.message || 'Error cerrando consulta.');
    } finally {
      setClosing(false);
    }
  };

  const isClosed = detail?.chat.status === 'CLOSED';

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-[#0a131f] overflow-hidden">
      <StandbyCallModal
        isOpen={callModalOpen}
        onClose={() => setCallModalOpen(false)}
        isConventional={isConventional}
      />
      <ImageViewerModal
        isOpen={!!viewerUrl}
        imageUrl={viewerUrl}
        onClose={() => setViewerUrl(null)}
      />

      {/* Input oculto de imagen */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageSelect}
      />

      {/* Encabezado Superior */}
      <header className="flex-shrink-0 bg-white dark:bg-[#121f33] border-b border-slate-200 dark:border-[#1a2d47] px-4 py-2.5 shadow-xs">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1c2e47] text-slate-700 dark:text-slate-200 hover:bg-slate-200 transition cursor-pointer flex-shrink-0 text-base"
              title="Volver a la lista"
            >
              ←
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {detail?.chat.title || 'Consulta de Soporte'}
              </h2>
              <div className="flex items-center gap-2 mt-0.5">
                {detail && (
                  <StatusPill
                    status={detail.chat.status}
                    queuePosition={detail.chat.queuePosition}
                    consultantName={detail.chat.consultant?.name}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {/* Botón de Llamar Soporte / Standby en cabecera */}
            <button
              type="button"
              onClick={() => setCallModalOpen(true)}
              className={`flex h-9 items-center gap-1.5 px-3 rounded-xl ${
                isConventional
                  ? 'bg-[#06a1b9] hover:bg-[#00838f]'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              } text-white font-bold text-xs shadow-xs transition active:scale-95 cursor-pointer`}
              title={callLabel}
            >
              <span>📞</span>
              <span className="hidden sm:inline">{callActionText}</span>
            </button>

            {detail?.chat.status === 'BOT' && (
              <button
                type="button"
                onClick={handleRequestHuman}
                disabled={requestingHuman}
                className="flex h-9 items-center gap-1 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-white font-semibold text-xs shadow-xs transition cursor-pointer"
                title="Hablar con un asesor humano"
              >
                <span>👤</span>
                <span className="hidden sm:inline">Pedir Asesor</span>
              </button>
            )}

            {!isClosed && (
              <button
                type="button"
                onClick={handleCloseChat}
                disabled={closing}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#1c2e47] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
                title="Finalizar consulta"
              >
                ✓
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Área de Mensajes */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="max-w-3xl mx-auto space-y-3.5">
          {loading ? (
            <div className="py-12 text-center text-slate-400 text-sm">
              Cargando mensajes...
            </div>
          ) : error ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-600">
              {error}
            </div>
          ) : (
            detail?.messages.map((msg: Message) => {
              const isMe = msg.authorType === 'USER';
              const isBot = msg.authorType === 'BOT';
              const isConsultant = msg.authorType === 'CONSULTANT';
              const isSystem = msg.authorType === 'SYSTEM';

              if (isSystem) {
                return (
                  <div key={msg.id} className="text-center py-1">
                    <span className="inline-block rounded-full bg-slate-200/80 dark:bg-[#192b45] px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      ℹ️ {msg.content}
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMe && (
                    <Avatar
                      variant={isBot ? 'bot' : 'consultant'}
                      name={isBot ? 'Asistente' : detail.chat.consultant?.name || 'Consultor'}
                      size="sm"
                    />
                  )}

                  <div
                    className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-xs ${
                      isMe
                        ? 'bg-gradient-to-r from-[#002b49] to-[#06a1b9] text-white rounded-br-xs'
                        : 'bg-white dark:bg-[#16253b] border border-slate-200/90 dark:border-[#203450] text-slate-800 dark:text-slate-100 rounded-bl-xs'
                    }`}
                  >
                    {!isMe && (
                      <div className="text-[11px] font-bold text-[#06a1b9] dark:text-[#80deea] mb-1">
                        {isBot ? 'Asistente SismaSalud' : detail.chat.consultant?.name || 'Consultor Sisma'}
                      </div>
                    )}

                    {/* Imagen adjunta */}
                    {msg.imageUrl && (
                      <div className="mb-2 overflow-hidden rounded-xl">
                        <img
                          src={resolveMediaUrl(msg.imageUrl)}
                          alt="Adjunto"
                          onClick={() => setViewerUrl(resolveMediaUrl(msg.imageUrl))}
                          className="max-h-64 w-auto object-cover rounded-xl cursor-pointer hover:opacity-95 transition"
                        />
                      </div>
                    )}

                    {/* Texto del mensaje */}
                    <div className="text-sm whitespace-pre-wrap leading-relaxed select-text">
                      {msg.content}
                    </div>

                    <div
                      className={`text-[10px] mt-1 text-right ${
                        isMe ? 'text-white/70' : 'text-slate-400'
                      }`}
                    >
                      {formatTime(msg.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {/* Indicador de escritura del agente o consultor */}
          {preview?.typing && (
            <div className="flex items-center gap-2 text-xs text-[#06a1b9] dark:text-[#80deea] animate-pulse">
              <Avatar variant="bot" size="sm" />
              <div className="rounded-2xl bg-white dark:bg-[#16253b] border border-[#06a1b9]/30 px-3 py-2 text-xs">
                <span>Escribiendo respuesta...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Barra Inferior de Entrada */}
      <div className="flex-shrink-0 bg-white dark:bg-[#121f33] border-t border-slate-200 dark:border-[#1a2d47] p-3">
        <div className="max-w-3xl mx-auto">
          {/* Vista previa de imagen seleccionada */}
          {selectedImage && (
            <div className="relative inline-block mb-2 p-1 rounded-xl bg-slate-100 dark:bg-[#1c2e47] border border-slate-300 dark:border-slate-700">
              <img
                src={selectedImage.previewUrl}
                alt="Para enviar"
                className="h-16 w-16 object-cover rounded-lg"
              />
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white text-xs font-bold shadow-sm"
              >
                ✕
              </button>
            </div>
          )}

          {isClosed ? (
            <div className="py-2 text-center text-xs text-slate-500 font-medium">
              Esta consulta fue finalizada. Puedes iniciar una nueva consulta desde la pantalla principal.
            </div>
          ) : (
            <form onSubmit={handleSendMessage} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 dark:bg-[#1c2e47] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-[#253c5c] transition cursor-pointer text-xl flex-shrink-0"
                title="Adjuntar captura de pantalla o imagen"
              >
                📷
              </button>

              <input
                type="text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setTyping(chatId, e.target.value.length > 0);
                }}
                placeholder="Escribe tu mensaje o duda..."
                className="flex-1 rounded-2xl border border-slate-200 dark:border-[#223854] bg-slate-50 dark:bg-[#0c1624] px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#06a1b9]"
              />

              <button
                type="submit"
                disabled={(!text.trim() && !selectedImage) || sending}
                className="flex h-11 px-4 items-center justify-center rounded-2xl bg-gradient-to-r from-[#002b49] via-[#06a1b9] to-[#00838f] text-white font-bold text-sm shadow-md transition disabled:opacity-40 cursor-pointer active:scale-95 flex-shrink-0"
              >
                {sending ? '...' : 'Enviar'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
