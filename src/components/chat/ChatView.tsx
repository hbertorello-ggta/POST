import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  ChatMessage,
  ChatPart,
  ChatSession,
  createChatSession,
  getChatStatus,
  deleteChatSession,
  listChatMessages,
  listChatSessions,
  sendChatMessage,
} from '../../lib/chat';

const POLL_MS = 1800;

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function relativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return 'hace ' + minutes + ' min';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return 'hace ' + hours + ' h';
  const days = Math.round(hours / 24);
  return 'hace ' + days + ' d';
}

const CommandBlock: React.FC<{ part: Extract<ChatPart, { type: 'command' }> }> = ({ part }) => {
  const [open, setOpen] = useState(false);
  const ok = part.exitCode === 0;
  return (
    <div
      className="mt-3 overflow-hidden text-xs"
      style={{
        borderRadius: 'var(--radius-button)',
        borderWidth: 'var(--border-width)',
        borderStyle: 'var(--border-style)',
        borderColor: ok ? 'var(--border-divider)' : 'var(--status-crit-border)',
        backgroundColor: 'var(--bg-surface-subtle)',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors"
        style={{ color: 'var(--text-secondary)' }}
      >
        <Terminal className="h-3.5 w-3.5 shrink-0" style={{ color: ok ? 'var(--status-ok)' : 'var(--status-crit)' }} />
        <code className="min-w-0 flex-1 truncate" style={{ fontFamily: 'var(--font-mono)' }}>
          {part.command.split('\n')[0]}
        </code>
        <span
          className="shrink-0 text-[10px] uppercase tracking-wide"
          style={{ fontFamily: 'var(--font-mono)', color: ok ? 'var(--status-ok)' : 'var(--status-crit)' }}
        >
          exit {part.exitCode} · {(part.durationMs / 1000).toFixed(1)}s
        </span>
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <pre
              className="max-h-72 overflow-auto px-3 py-2 text-[11px] leading-relaxed"
              style={{
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-secondary)',
                borderTop: '1px solid var(--border-divider)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {part.output}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const MessageBubble: React.FC<{ message: ChatMessage }> = ({ message }) => {
  const isUser = message.role === 'user';
  const parts = Array.isArray(message.parts) ? message.parts : [];
  const pending = message.status === 'pending';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn('flex w-full gap-3', isUser ? 'justify-end' : 'justify-start')}
    >
      {!isUser && (
        <div
          className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
        >
          <Bot className="h-4 w-4" />
        </div>
      )}
      <div className={cn('max-w-[min(720px,88%)] min-w-0', isUser && 'text-right')}>
        <div
          className="px-3.5 py-2.5 text-[13.5px] leading-relaxed"
          style={{
            borderRadius: 'var(--radius-card)',
            borderWidth: 'var(--border-width)',
            borderStyle: 'var(--border-style)',
            borderColor: isUser ? 'var(--accent-border)' : 'var(--border-color)',
            backgroundColor: isUser ? 'var(--accent-soft)' : 'var(--bg-surface)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-card)',
            textAlign: 'left',
          }}
        >
          {message.content && (
            <p className="whitespace-pre-wrap" style={{ wordBreak: 'break-word' }}>
              {message.content}
            </p>
          )}

          {parts.map((part, index) => {
            if (part.type === 'command') return <CommandBlock key={index} part={part} />;
            if (part.type === 'error') {
              return (
                <div
                  key={index}
                  className="mt-3 flex items-start gap-2 rounded-md px-3 py-2 text-xs"
                  style={{
                    backgroundColor: 'var(--status-crit-bg)',
                    border: '1px solid var(--status-crit-border)',
                    color: 'var(--status-crit-text)',
                  }}
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 break-words">{part.message}</span>
                </div>
              );
            }
            return null;
          })}

          {pending && (
            <div className="mt-1 flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Trabajando en el servidor...</span>
            </div>
          )}

          {message.status === 'interrupted' && (
            <div className="mt-1 text-[11px]" style={{ color: 'var(--status-warn-text)' }}>
              Turno interrumpido por un reinicio de la API.
            </div>
          )}
        </div>
        <div
          className="mt-1 px-1 text-[10px]"
          style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
        >
          {formatTime(message.created_at)}
        </div>
      </div>
    </motion.div>
  );
};

export const ChatView: React.FC<{ onBackToOverview?: () => void }> = () => {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [model, setModel] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const pending = messages.some((m) => m.status === 'pending');

  const loadSessions = useCallback(async () => {
    const list = await listChatSessions();
    setSessions(list);
    return list;
  }, []);

  const loadMessages = useCallback(async (id: string) => {
    const data = await listChatMessages(id);
    setMessages(data.messages ?? []);
    return data.messages ?? [];
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getChatStatus()
      .then((info) => {
        if (!cancelled && info.model) setModel(info.model);
      })
      .catch(() => undefined);
    (async () => {
      setLoading(true);
      try {
        const list = await loadSessions();
        if (!cancelled && list.length) setActiveId(list[0].id);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'No se pudo cargar el chat');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSessions]);

  useEffect(() => {
    let cancelled = false;
    if (!activeId) {
      setMessages([]);
      return;
    }
    setMessages([]);
    (async () => {
      try {
        const list = await loadMessages(activeId);
        if (!cancelled) setError(null);
        return list;
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'No se pudo cargar la sesion');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId, loadMessages]);

  // Polling mientras el asistente tiene un turno pendiente.
  useEffect(() => {
    if (!activeId || !pending) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const list = await loadMessages(activeId);
        if (!cancelled && !list.some((m) => m.status === 'pending')) {
          void loadSessions().catch(() => undefined);
        }
      } catch {
        // reintenta en el proximo ciclo
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeId, pending, messages, loadMessages, loadSessions]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, activeId]);

  const handleNewSession = async () => {
    try {
      setError(null);
      const session = await createChatSession();
      setSessions((prev) => [session, ...prev]);
      setActiveId(session.id);
      setMessages([]);
      setDraft('');
      window.setTimeout(() => textareaRef.current?.focus(), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la sesion');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteChatSession(id);
      const rest = sessions.filter((s) => s.id !== id);
      setSessions(rest);
      if (activeId === id) setActiveId(rest[0]?.id ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar la sesion');
    }
  };

  const handleSend = async () => {
    const content = draft.trim();
    if (!content || !activeId || sending || pending) return;
    setDraft('');
    setSending(true);
    setError(null);
    const now = new Date().toISOString();
    const tempUser: ChatMessage = {
      id: 'temp-user-' + now,
      role: 'user',
      content,
      parts: [],
      status: 'done',
      created_at: now,
    };
    const tempAssistant: ChatMessage = {
      id: 'temp-assistant-' + now,
      role: 'assistant',
      content: '',
      parts: [],
      status: 'pending',
      created_at: now,
    };
    setMessages((prev) => [...prev, tempUser, tempAssistant]);
    try {
      await sendChatMessage(activeId, content);
      await loadMessages(activeId);
      void loadSessions().catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar el mensaje');
      await loadMessages(activeId).catch(() => setMessages((prev) => prev.slice(0, -2)));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  const activeSession = sessions.find((s) => s.id === activeId) ?? null;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div
            className="text-[10px] uppercase tracking-[2px]"
            style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}
          >
            Operaciones asistidas
          </div>
          <h1 className="mt-1 text-2xl font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>
            Asistente del servidor
          </h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
            Conversa y ejecuta comandos en SETEBOS. Cada sesion queda guardada y auditada.
          </p>
        </div>
        <div
          className="flex items-center gap-2 px-3 py-1.5 text-[11px]"
          style={{
            borderRadius: 'var(--radius-button)',
            border: '1px solid var(--border-color)',
            backgroundColor: 'var(--bg-surface-subtle)',
            color: 'var(--text-secondary)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
          {model ?? 'modelo auto'}
        </div>
      </div>

      {error && (
        <div
          className="mb-3 rounded-md px-3 py-2 text-xs"
          style={{ backgroundColor: 'var(--status-crit-bg)', border: '1px solid var(--status-crit-border)', color: 'var(--status-crit-text)' }}
        >
          {error}
        </div>
      )}

      <div
        className="grid overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)]"
        style={{
          height: 'calc(100vh - 210px)',
          minHeight: '460px',
          borderRadius: 'var(--radius-card)',
          borderWidth: 'var(--border-width)',
          borderStyle: 'var(--border-style)',
          borderColor: 'var(--border-color)',
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Sesiones */}
        <aside
          className="flex min-h-0 flex-col"
          style={{ borderRight: '1px solid var(--border-divider)', backgroundColor: 'var(--bg-surface-subtle)' }}
        >
          <div className="p-3">
            <button
              type="button"
              onClick={handleNewSession}
              className="flex w-full items-center justify-center gap-2 px-3 py-2 text-xs font-medium transition-transform hover:scale-[1.01]"
              style={{
                borderRadius: 'var(--radius-button)',
                border: '1px solid var(--accent-border)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-primary)',
              }}
            >
              <MessageSquarePlus className="h-4 w-4" />
              Nueva sesion
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {loading && (
              <div className="flex items-center gap-2 px-2 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando...
              </div>
            )}
            {!loading && sessions.length === 0 && (
              <p className="px-2 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                Todavia no hay sesiones. Crea una para empezar.
              </p>
            )}
            <div className="space-y-1">
              {sessions.map((session) => {
                const active = session.id === activeId;
                return (
                  <div key={session.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => setActiveId(session.id)}
                      className="w-full px-2.5 py-2 pr-8 text-left transition-colors"
                      style={{
                        borderRadius: 'var(--radius-button)',
                        backgroundColor: active ? 'var(--sidebar-pill-bg)' : 'transparent',
                        border: '1px solid ' + (active ? 'var(--sidebar-pill-border)' : 'transparent'),
                      }}
                    >
                      <div className="truncate text-[12.5px]" style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                        {session.title || 'Nueva sesion'}
                      </div>
                      <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {relativeDate(session.updated_at)} · {session.messages ?? 0} msg
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(session.id)}
                      title="Borrar sesion"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 opacity-0 transition-opacity hover:opacity-100 group-hover:opacity-70"
                      style={{ color: 'var(--status-crit)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Conversacion */}
        <section className="flex min-h-0 min-w-0 flex-col">
          <div
            className="flex items-center justify-between gap-2 px-4 py-2.5"
            style={{ borderBottom: '1px solid var(--border-divider)' }}
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                {activeSession ? activeSession.title : 'Sin sesion activa'}
              </div>
              {activeSession && (
                <div className="text-[10px]" style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {pending ? 'ejecutando...' : 'actualizada ' + relativeDate(activeSession.updated_at)}
                </div>
              )}
            </div>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" style={{ contain: 'layout style paint' }}>
            {!activeId && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <Bot className="h-8 w-8" style={{ color: 'var(--accent-primary)' }} />
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Crea una sesion o elegi una de la lista.
                </p>
              </div>
            )}
            {activeId && messages.length === 0 && !pending && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <Bot className="h-9 w-9" style={{ color: 'var(--accent-primary)' }} />
                <p className="max-w-sm text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Pedime lo que necesites sobre el servidor: estado de la API, espacio en disco, logs,
                  o publicar los cambios en produccion.
                </p>
              </div>
            )}
            {messages.map((message) => (
              <div key={message.id} style={{ contentVisibility: 'auto', containIntrinsicSize: '0 120px' }}>
                <MessageBubble message={message} />
              </div>
            ))}
          </div>

          <div className="px-3 pb-3">
            <div
              className="flex items-end gap-2 p-2"
              style={{
                borderRadius: 'var(--radius-card)',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-input)',
              }}
            >
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                rows={1}
                placeholder={activeId ? 'Escribi un pedido...  (Enter envia, Shift+Enter salto de linea)' : 'Crea una sesion para chatear'}
                disabled={!activeId || sending || pending}
                className="max-h-40 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-2 text-[13.5px] outline-none disabled:opacity-60"
                style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-sans)' }}
              />
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!activeId || !draft.trim() || sending || pending}
                className="flex h-9 w-9 shrink-0 items-center justify-center transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  borderRadius: 'var(--radius-button)',
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--text-on-accent)',
                }}
                title="Enviar"
              >
                {sending || pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-1.5 px-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Los comandos se ejecutan como www-data en SETEBOS y quedan registrados en la auditoria.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};

export default ChatView;
