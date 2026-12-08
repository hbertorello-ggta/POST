import React, { useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { apiFetch, jsonBody } from '../../lib/api';
import { PublicUser } from './userAdminTypes';

interface UserPasswordResetModalProps {
  user: PublicUser;
  onClose: () => void;
  onDone: (message: string) => void;
}

export const UserPasswordResetModal: React.FC<UserPasswordResetModalProps> = ({ user, onClose, onDone }) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 10) {
      setError('La clave debe tener al menos 10 caracteres.');
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('La clave debe combinar letras y números.');
      return;
    }
    if (password !== confirmPassword) {
      setError('La confirmación no coincide.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/api/admin/users/' + user.id + '/password', {
        method: 'POST',
        body: jsonBody({ password }),
      });
      onDone('Clave restablecida para ' + user.username + '. Deberá cambiarla al ingresar.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restablecer la clave.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm px-3 py-6">
      <form onSubmit={submit} className="w-full max-w-md theme-card-elevated shadow-2xl">
        <div className="px-5 py-4 theme-divider-b">
          <div className="text-[10px] font-mono uppercase tracking-widest theme-text-accent">Reset de clave</div>
          <h2 className="text-lg font-bold theme-heading">{user.displayName}</h2>
          <p className="text-[11px] font-mono theme-text-muted">{user.username} · se cerrarán sus sesiones activas</p>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="theme-surface-subtle px-3.5 py-2.5 text-[11px] leading-snug theme-text-muted flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            Defina una clave temporal. El usuario deberá cambiarla en su próximo ingreso.
          </div>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
              Nueva clave temporal
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full theme-input px-3 py-2 text-sm"
              autoComplete="new-password"
              autoFocus
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
              Confirmar clave
            </span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full theme-input px-3 py-2 text-sm"
              autoComplete="new-password"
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
            disabled={saving}
            className="theme-btn-accent px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
            Restablecer
          </button>
        </div>
      </form>
    </div>
  );
};
