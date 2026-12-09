import React, { useMemo, useState } from 'react';
import { AlertTriangle, KeyRound, Loader2, Save, ShieldCheck, X } from 'lucide-react';
import { apiFetch, jsonBody } from '../../lib/api';
import { PermissionMatrix, PermissionDef } from './PermissionMatrix';
import { UserPasswordResetModal } from './UserPasswordResetModal';
import { EMAIL_RE, PublicUser, RoleDef, SiteOption, USERNAME_RE } from './userAdminTypes';

interface UserFormModalProps {
  mode: 'create' | 'edit';
  user: PublicUser | null;
  permissions: PermissionDef[];
  sites: SiteOption[];
  roles: RoleDef[];
  canManagePermissions: boolean;
  canManageUsers: boolean;
  isSuperadminViewer: boolean;
  currentUserId: string;
  onClose: () => void;
  onSaved: (message?: string) => void;
}

const Field: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <label className="block space-y-1.5">
    <span className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary font-mono">{label}</span>
    {children}
    {hint && <span className="block text-[10px] theme-text-muted">{hint}</span>}
  </label>
);

export const UserFormModal: React.FC<UserFormModalProps> = ({
  mode,
  user,
  permissions,
  sites,
  roles,
  canManagePermissions,
  canManageUsers,
  isSuperadminViewer,
  currentUserId,
  onClose,
  onSaved,
}) => {
  const isEdit = mode === 'edit';
  const isSelf = isEdit && user?.id === currentUserId;
  const targetIsSuperadmin = Boolean(user?.role.isSuperadmin);
  const targetIsSystem = Boolean(user?.isSystem);

  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [roleCode, setRoleCode] = useState(user?.role.code ?? 'user');
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [useAd, setUseAd] = useState(user?.authProvider === 'ad');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(user?.permissions ?? []);
  const [selectedSites, setSelectedSites] = useState<string[]>(user?.sites ?? []);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const permissionsBlocked = targetIsSuperadmin || isSelf || targetIsSystem || !canManagePermissions;
  const permissionsReason = targetIsSuperadmin
    ? 'Un administrador tiene acceso total de forma automática; no requiere permisos individuales.'
    : isSelf
      ? 'No puede modificar sus propios permisos (auto-escalada bloqueada).'
      : targetIsSystem
        ? 'El usuario técnico del sistema no admite cambios.'
        : 'Su cuenta no tiene el permiso permissions.manage.';

  const sitesBlocked = targetIsSuperadmin || isSelf || targetIsSystem || !canManagePermissions;
  const sitesReason = targetIsSuperadmin
    ? 'Un administrador accede a todos los sitios, incluso los que se creen en el futuro.'
    : isSelf
      ? 'No puede modificar sus propios accesos a sitios.'
      : targetIsSystem
        ? 'El usuario técnico del sistema no admite cambios.'
        : 'Su cuenta no tiene el permiso permissions.manage.';

  const roleLocked = !isSuperadminViewer || isSelf || targetIsSystem;
  const initialIsAd = user?.authProvider === 'ad';
  const needsLocalPassword = !useAd && (!isEdit || initialIsAd);

  const allSitesSelected = useMemo(
    () => sites.length > 0 && sites.every((s) => selectedSites.includes(s.code)),
    [sites, selectedSites],
  );

  const validate = (): string | null => {
    if (!USERNAME_RE.test(username.trim())) {
      return 'Usuario inválido: 3 a 64 caracteres (letras, números, punto, guión y guión bajo).';
    }
    if (!displayName.trim()) return 'El nombre visible es obligatorio.';
    if (email.trim() && !EMAIL_RE.test(email.trim())) return 'El email no es válido.';
    if (needsLocalPassword) {
      if (password.length < 10) return 'La clave debe tener al menos 10 caracteres.';
      if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        return 'La clave debe combinar letras y números.';
      }
      if (password !== confirmPassword) return 'La confirmación no coincide con la clave.';
    }
    return null;
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const base = {
        displayName: displayName.trim(),
        email: email.trim() || null,
        roleCode,
        isActive,
      };
      if (!isEdit) {
        await apiFetch('/api/admin/users', {
          method: 'POST',
          body: jsonBody({
            ...base,
            username: username.trim(),
            authProvider: useAd ? 'ad' : 'local',
            ...(useAd ? {} : { password }),
            permissions: selectedPermissions,
            sites: selectedSites,
          }),
        });
      } else if (user) {
        const providerChanged = useAd !== initialIsAd;
        await apiFetch('/api/admin/users/' + user.id, {
          method: 'PUT',
          body: jsonBody({
            ...base,
            ...(providerChanged
              ? {
                  authProvider: useAd ? 'ad' : 'local',
                  ...(!useAd ? { password } : {}),
                }
              : {}),
          }),
        });
        const before = [...user.permissions].sort().join('|');
        const after = [...selectedPermissions].sort().join('|');
        if (!permissionsBlocked && before !== after) {
          await apiFetch('/api/admin/users/' + user.id + '/permissions', {
            method: 'PUT',
            body: jsonBody({ codes: selectedPermissions }),
          });
        }
        const beforeSites = [...user.sites].sort().join('|');
        const afterSites = [...selectedSites].sort().join('|');
        if (!sitesBlocked && beforeSites !== afterSites) {
          await apiFetch('/api/admin/users/' + user.id + '/sites', {
            method: 'PUT',
            body: jsonBody({ codes: selectedSites }),
          });
        }
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el usuario.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-black/60 backdrop-blur-sm px-3 py-6">
        <div className="w-full max-w-3xl theme-card-elevated shadow-2xl">
          <div className="flex items-start justify-between gap-3 px-5 py-4 theme-divider-b">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest theme-text-accent">
                {isEdit ? 'Editar usuario' : 'Nuevo usuario'}
              </div>
              <h2 className="text-lg font-bold theme-heading">
                {isEdit ? (user?.displayName ?? 'Usuario') : 'Alta de usuario'}
              </h2>
              {isEdit && user && (
                <p className="text-[11px] font-mono theme-text-muted">
                  {user.username} · {user.authProvider === 'ad' ? 'Directorio (AD)' : 'Clave local'}
                </p>
              )}
            </div>
            <button type="button" onClick={onClose} className="theme-btn p-1.5 cursor-pointer" aria-label="Cerrar">
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="px-5 py-4 space-y-4">
              {targetIsSystem && (
                <div className="theme-status-warning px-3.5 py-2.5 text-[11px] flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  Usuario técnico del sistema: solo lectura.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Field
                  label="Usuario"
                  hint={
                    isEdit
                      ? 'El identificador de acceso no se modifica. Si necesita otro, cree un usuario nuevo.'
                      : 'Identificador de acceso, no se puede repetir.'
                  }
                >
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full theme-input px-3 py-2 text-sm font-mono disabled:opacity-60"
                    disabled={saving || targetIsSystem || isEdit}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Nombre visible">
                  <input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full theme-input px-3 py-2 text-sm"
                    disabled={saving || targetIsSystem}
                  />
                </Field>
                <Field label="Email">
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    type="email"
                    className="w-full theme-input px-3 py-2 text-sm"
                    disabled={saving || targetIsSystem}
                    placeholder="opcional"
                  />
                </Field>
                <Field
                  label="Rol"
                  hint={
                    roleLocked
                      ? isSelf
                        ? 'No puede cambiar su propio rol.'
                        : 'Solo un administrador puede asignar roles.'
                      : 'El rol administrador otorga acceso total automático.'
                  }
                >
                  <select
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value)}
                    className="w-full theme-input px-3 py-2 text-sm"
                    disabled={saving || roleLocked}
                  >
                    {roles.map((role) => (
                      <option key={role.code} value={role.code}>
                        {role.label}
                        {role.is_superadmin ? ' (acceso total)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="space-y-3">
                <label className="flex items-start gap-2.5 text-xs theme-text-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useAd}
                    onChange={(e) => {
                      setUseAd(e.target.checked);
                      setError(null);
                    }}
                    disabled={saving || targetIsSystem || isSelf}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    <span className="font-semibold theme-text-primary">Active Directory</span>
                    <span className="block text-[11px] theme-text-muted">
                      Valida la clave contra el dominio <span className="font-mono">intranet.granjatresarroyos.com.ar</span> usando el mismo nombre de usuario.
                      {isSelf && ' (No puede cambiar su propio proveedor de autenticación.)'}
                    </span>
                  </span>
                </label>

                {needsLocalPassword && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <Field label="Clave inicial" hint="Mínimo 10 caracteres con letras y números.">
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full theme-input px-3 py-2 text-sm"
                        disabled={saving}
                        autoComplete="new-password"
                      />
                    </Field>
                    <Field label="Confirmar clave">
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full theme-input px-3 py-2 text-sm"
                        disabled={saving}
                        autoComplete="new-password"
                      />
                    </Field>
                  </div>
                )}

                {!isEdit && useAd && (
                  <div className="theme-surface-subtle px-3.5 py-2.5 text-[11px] leading-snug theme-text-muted flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    No requiere clave local: el usuario iniciará sesión con su contraseña de Active Directory.
                  </div>
                )}

                {isEdit && user && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-widest font-semibold theme-text-secondary">
                      Clave de acceso
                    </div>
                    {!useAd && !initialIsAd ? (
                      <div className="theme-surface-subtle px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-[11px] theme-text-muted leading-snug">
                          Si el usuario olvidó su clave, defina una temporal. Se cerrarán sus sesiones activas.
                        </p>
                        <button
                          type="button"
                          onClick={() => setResettingPassword(true)}
                          disabled={saving || targetIsSystem || !canManageUsers}
                          className="theme-btn px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Forzar nueva clave
                        </button>
                      </div>
                    ) : useAd ? (
                      <div className="theme-surface-subtle px-3.5 py-2.5 text-[11px] leading-snug theme-text-muted flex items-center gap-2">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        {!initialIsAd
                          ? 'Al guardar, la cuenta pasará a autenticarse contra Active Directory y se eliminará su clave local.'
                          : 'La clave se administra en el proveedor de identidad externo (AD).'}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs theme-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  disabled={saving || targetIsSystem || isSelf}
                  className="accent-[var(--accent-primary)]"
                />
                <span>
                  Cuenta activa
                  {isSelf && <span className="theme-text-muted"> (no puede desactivar su propia cuenta)</span>}
                </span>
              </label>

              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-widest font-semibold theme-text-secondary">
                  Permisos individuales
                </div>
                <PermissionMatrix
                  permissions={permissions}
                  selected={selectedPermissions}
                  onChange={setSelectedPermissions}
                  disabled={saving || permissionsBlocked}
                  inheritedAll={targetIsSuperadmin}
                  disabledReason={permissionsReason}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-mono uppercase tracking-widest font-semibold theme-text-secondary">
                    Sitios autorizados
                  </div>
                  {!sitesBlocked && sites.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSites(allSitesSelected ? [] : sites.map((s) => s.code))}
                      className="text-[10px] font-mono theme-text-accent hover:underline cursor-pointer"
                    >
                      {allSitesSelected ? 'Quitar todos' : 'Seleccionar todos'}
                    </button>
                  )}
                </div>
                {sitesBlocked ? (
                  <div className="theme-surface-subtle px-3.5 py-2.5 text-[11px] leading-snug theme-text-muted flex items-center gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {targetIsSuperadmin ? 'Acceso total a todos los sitios (actuales y futuros).' : sitesReason}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-px theme-card overflow-hidden">
                    {sites.map((site) => {
                      const checked = selectedSites.includes(site.code);
                      return (
                        <label
                          key={site.code}
                          className="flex items-start gap-2.5 px-3.5 py-2.5 cursor-pointer hover:opacity-90"
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 accent-[var(--accent-primary)]"
                            checked={checked}
                            disabled={saving}
                            onChange={() =>
                              setSelectedSites((prev) =>
                                prev.includes(site.code) ? prev.filter((c) => c !== site.code) : [...prev, site.code],
                              )
                            }
                          />
                          <span className="min-w-0">
                            <span className="block text-[11px] font-medium theme-text-primary leading-tight">
                              {site.code} · {site.name}
                            </span>
                            <span className="block text-[10px] theme-text-muted truncate">
                              {site.location ?? 'Sin ubicación'}
                              {!site.active ? ' · inactivo' : ''}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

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
                disabled={saving || targetIsSystem}
                className="theme-btn-accent px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {isEdit ? 'Guardar cambios' : 'Crear usuario'}
              </button>
            </div>
          </form>
        </div>
      </div>

      {resettingPassword && user && (
        <UserPasswordResetModal
          user={user}
          onClose={() => setResettingPassword(false)}
          onDone={(message) => {
            setResettingPassword(false);
            onSaved(message);
          }}
        />
      )}
    </>
  );
};
