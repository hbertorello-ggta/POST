import React, { useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PublicUser } from './userAdminTypes';

interface DeleteUserDialogProps {
  user: PublicUser;
  onClose: () => void;
  onDeleted: (message: string) => void;
}

export const DeleteUserDialog: React.FC<DeleteUserDialogProps> = ({ user, onClose, onDeleted }) => {
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const matches = confirmation.trim() === user.username;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!matches) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch('/api/admin/users/' + user.id, { method: 'DELETE' });
      onDeleted('Usuario eliminado: ' + user.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm px-3 py-6">
      <form onSubmit={submit} className="w-full max-w-md theme-card-elevated shadow-2xl">
        <div className="flex items-start justify-between gap-3 px-5 py-4 theme-divider-b">
          <div>
            <div
              className="text-[10px] font-mono uppercase tracking-widest"
              style={{ color: 'var(--status-crit-text)' }}
            >
              Eliminar usuario
            </div>
            <h2 className="text-lg font-bold theme-heading">{user.displayName}</h2>
            <p className="text-[11px] font-mono theme-text-muted">{user.username}</p>
          </div>
          <button type="button" onClick={onClose} className="theme-btn p-1.5 cursor-pointer" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="theme-status-critical px-3.5 py-2.5 text-[11px] leading-snug flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Esta acción es permanente. Se eliminan la cuenta, sus sesiones, permisos, sitios y preferencias asociadas.
              No se puede deshacer.
            </span>
          </div>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
              Escriba {user.username} para confirmar
            </span>
            <input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              className="w-full theme-input px-3 py-2 text-sm font-mono"
              autoComplete="off"
              autoFocus
            />
          </label>
          {error && (
            <div className="theme-status-critical px-3.5 py-2.5 text-[11px] flex items-start gap-2" role="alert">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
        <div className="px-5 py-3.5 theme-divider-t flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="theme-btn px-3.5 py-2 text-xs cursor-pointer">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={deleting || !matches}
            className="px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--status-crit-bg)] border border-[var(--status-crit-border)] text-[var(--status-crit-text)] hover:brightness-110"
            style={{ borderRadius: 'var(--radius-button)' }}
          >
            {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Eliminar definitivamente
          </button>
        </div>
      </form>
    </div>
  );
};
