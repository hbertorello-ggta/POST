import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ScrollText } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface AuditEntry {
  id: number;
  created_at: string;
  actor_username: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  site_code: string | null;
  ip: string | null;
  success: boolean;
  details: Record<string, unknown> | null;
}

const fmtDate = (value: string): string => {
  try {
    return new Date(value).toLocaleString('es-AR');
  } catch {
    return value;
  }
};

const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Inicio de sesión',
  'auth.login_failed': 'Sesión rechazada',
  'auth.logout': 'Cierre de sesión',
  'auth.password_change': 'Cambio de clave',
  'user.create': 'Alta de usuario',
  'user.update': 'Edición de usuario',
  'user.deactivate': 'Baja de usuario',
  'user.delete': 'Eliminación de usuario',
  'user.password_reset': 'Reset de clave',
  'user.permissions_update': 'Cambio de permisos',
  'user.site_access_update': 'Cambio de sitios',
  'user.sites_update': 'Cambio de sitios',
  'topology.update': 'Topología modificada',
  'topology.delete': 'Topología restablecida',
  'topology.reset': 'Topología restablecida',
  'site.create': 'Sitio creado',
  'site.update': 'Sitio editado',
  'site.delete': 'Sitio eliminado',
  'category.create': 'Categoría creada',
  'category.update': 'Categoría editada',
  'category.delete': 'Categoría eliminada',
  'host.config_update': 'Ajuste de host actualizado',
  'chat.session_delete': 'Sesión de asistente eliminada',
  'monitoring.config_update': 'Configuración de monitoreo actualizada',
};

const actionLabel = (action: string): string =>
  ACTION_LABELS[action] ?? action.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

// B-08: objetivo legible — usa el nombre guardado en details (username/name/title) en vez del id crudo.
const TARGET_TYPE_LABELS: Record<string, string> = {
  user: 'Usuario',
  site: 'Sitio',
  site_topology: 'Topología de sitio',
  category: 'Categoría',
  chat_session: 'Sesión de asistente',
  host: 'Host',
  group: 'Grupo',
};

const targetLabel = (entry: AuditEntry): string => {
  if (!entry.target_type) return entry.site_code ?? '—';
  const typeLabel = TARGET_TYPE_LABELS[entry.target_type] ?? entry.target_type;
  const details = entry.details ?? {};
  const name =
    (typeof details.username === 'string' && details.username) ||
    (typeof details.name === 'string' && details.name) ||
    (typeof details.title === 'string' && details.title) ||
    entry.target_id;
  return name ? typeLabel + ': ' + name : typeLabel;
};

export const AuditLogPanel: React.FC = () => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ entries: AuditEntry[] }>('/api/admin/audit?limit=40');
      setEntries(res.entries ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la auditoría');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="theme-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 theme-surface-subtle">
        <div className="flex items-center gap-2">
          <ScrollText className="w-4 h-4 theme-text-accent" />
          <span className="text-[11px] font-mono uppercase tracking-widest font-semibold theme-text-primary">
            Registro de auditoría
          </span>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="theme-btn px-2 py-1 text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={'w-3 h-3 ' + (loading ? 'animate-spin' : '')} />
          Actualizar
        </button>
      </div>

      {error && (
        <div className="theme-status-critical px-4 py-2.5 text-[11px] flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-left theme-text-muted font-mono uppercase tracking-wide">
              <th className="px-4 py-2 font-medium">Fecha</th>
              <th className="px-4 py-2 font-medium">Actor</th>
              <th className="px-4 py-2 font-medium">Acción</th>
              <th className="px-4 py-2 font-medium">Objetivo</th>
              <th className="px-4 py-2 font-medium">IP</th>
              <th className="px-4 py-2 font-medium">Resultado</th>
            </tr>
          </thead>
          <tbody>
            {!loading && entries.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center theme-text-muted">
                  Sin eventos registrados.
                </td>
              </tr>
            )}
            {entries.map((entry) => (
              <tr key={entry.id} className="theme-divider-t">
                <td className="px-4 py-2 font-mono theme-text-muted whitespace-nowrap">
                  {fmtDate(entry.created_at)}
                </td>
                <td className="px-4 py-2 theme-text-primary whitespace-nowrap">
                  {entry.actor_username ?? '—'}
                </td>
                <td className="px-4 py-2 theme-text-secondary whitespace-nowrap">
                  {actionLabel(entry.action)}
                </td>
                <td className="px-4 py-2 theme-text-muted">
                  {targetLabel(entry)}
                </td>
                <td className="px-4 py-2 font-mono theme-text-muted whitespace-nowrap">
                  {entry.ip ?? '—'}
                </td>
                <td className="px-4 py-2 whitespace-nowrap">
                  <span className={entry.success ? 'theme-text-accent' : 'theme-status-critical'}>
                    {entry.success ? 'OK' : 'Denegado'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-4 py-2 text-[10px] theme-text-muted font-mono theme-divider-t">
        Se muestran los últimos 40 eventos. Las claves y tokens nunca se almacenan.
      </div>
    </div>
  );
};
