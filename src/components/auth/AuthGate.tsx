import React, { useState } from 'react';
import { Activity, KeyRound, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../../lib/auth';

const Shell: React.FC<{ children: React.ReactNode; subtitle: string }> = ({ children, subtitle }) => (
  <div className="min-h-screen theme-app-shell flex items-center justify-center px-4 py-10">
    <div className="w-full max-w-md space-y-5">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-14 h-14 theme-pill-accent">
          <Activity className="w-7 h-7" />
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-widest font-semibold theme-text-accent font-mono">
            POST NOC · Centro de Soporte
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight theme-heading mt-1">
            Consola de Operaciones
          </h1>
          <p className="text-xs theme-text-muted mt-1">{subtitle}</p>
        </div>
      </div>
      <div className="theme-card p-6 sm:p-8 space-y-5">{children}</div>
      <p className="text-[10px] text-center theme-text-muted font-mono">
        Acceso restringido · Las operaciones sensibles quedan auditadas
      </p>
    </div>
  </div>
);

const FieldError: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <div className="text-[11px] font-medium px-3 py-2 theme-status-critical leading-snug" role="alert">
      {message}
    </div>
  ) : null;

export const LoginView: React.FC = () => {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError('Ingrese usuario y clave');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesion');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Shell subtitle="Inicie sesion con su cuenta corporativa para continuar">
      <form onSubmit={handleSubmit} className="space-y-4" autoComplete="on">
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
            Usuario
          </label>
          <div className="relative">
            <User className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              className="w-full theme-input pl-9 pr-3 py-2.5 text-sm"
              placeholder="usuario"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
            Clave
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 theme-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="password"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className="w-full theme-input pl-9 pr-3 py-2.5 text-sm"
              placeholder="••••••••"
            />
          </div>
        </div>

        <FieldError message={error} />

        <button
          type="submit"
          disabled={submitting}
          className="w-full theme-btn-accent py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          <span>{submitting ? 'Verificando...' : 'Ingresar'}</span>
        </button>
      </form>
    </Shell>
  );
};

export const ChangePasswordView: React.FC = () => {
  const { session, changePassword, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword.length < 10) {
      setError('La nueva clave debe tener al menos 10 caracteres');
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('La nueva clave debe combinar letras y numeros');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('La confirmacion no coincide con la nueva clave');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await changePassword(currentPassword, newPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la clave');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Shell subtitle={'Hola ' + (session?.user.displayName ?? '') + ': debe definir una nueva clave antes de continuar'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2.5 px-3 py-2.5 theme-surface-subtle text-[11px] leading-snug theme-text-secondary">
          <ShieldCheck className="w-4 h-4 theme-text-accent shrink-0 mt-0.5" />
          <span>
            La clave inicial es temporal. Por seguridad, elija una clave propia de al menos 10
            caracteres con letras y numeros.
          </span>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
            Clave actual
          </label>
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            className="w-full theme-input px-3 py-2.5 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
            Nueva clave
          </label>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            className="w-full theme-input px-3 py-2.5 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">
            Confirmar nueva clave
          </label>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            className="w-full theme-input px-3 py-2.5 text-sm"
          />
        </div>

        <FieldError message={error} />

        <button
          type="submit"
          disabled={submitting}
          className="w-full theme-btn-accent py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>{submitting ? 'Guardando...' : 'Cambiar clave'}</span>
        </button>

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full theme-btn py-2 text-xs font-medium cursor-pointer"
        >
          Cerrar sesion
        </button>
      </form>
    </Shell>
  );
};

const Splash: React.FC<{ text: string }> = ({ text }) => (
  <div className="min-h-screen theme-app-shell flex flex-col items-center justify-center gap-3">
    <div className="w-9 h-9 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
    <div className="text-xs font-mono theme-text-muted">{text}</div>
  </div>
);

export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, loading } = useAuth();
  if (loading) return <Splash text="Verificando sesion..." />;
  if (!session) return <LoginView />;
  if (session.user.mustChangePassword) return <ChangePasswordView />;
  return <>{children}</>;
};
