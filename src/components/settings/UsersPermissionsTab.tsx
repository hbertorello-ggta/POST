import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { apiFetch, jsonBody } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { sound } from '../../lib/audio';
import { PermissionDef } from './PermissionMatrix';
import { UserFormModal } from './UserFormModal';
import { UserPasswordResetModal } from './UserPasswordResetModal';
import { DeleteUserDialog } from './DeleteUserDialog';
import { AuditLogPanel } from './AuditLogPanel';
import { PublicUser, RoleDef, SiteOption } from './userAdminTypes';

const fmtDate = (value: string | null | undefined): string => {
  if (!value) return 'Nunca';
  try {
    return new Date(value).toLocaleString('es-AR');
  } catch {
    return value;
  }
};

export const UsersPermissionsTab: React.FC = () => {
  const { session, can } = useAuth();
  const canManageUsers = can('users.manage');
  const canManagePermissions = can('permissions.manage');
  const canViewAudit = can('audit.view');

  const [users, setUsers] = useState<PublicUser[]>([]);
  const [permissions, setPermissions] = useState<PermissionDef[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const [sites, setSites] = useState<SiteOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<PublicUser | null>(null);
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<PublicUser | null>(null);
  const [deleting, setDeleting] = useState<PublicUser | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, permsRes, sitesRes] = await Promise.all([
        apiFetch<{ users: PublicUser[] }>('/api/admin/users'),
        apiFetch<{ permissions: PermissionDef[]; roles: RoleDef[] }>('/api/admin/permissions'),
        apiFetch<{ sites: SiteOption[] }>('/api/admin/sites'),
      ]);
      setUsers(usersRes.users ?? []);
      setPermissions(permsRes.permissions ?? []);
      setRoles(permsRes.roles ?? []);
      setSites(sitesRes.sites ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la administración de usuarios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        u.role.label.toLowerCase().includes(q),
    );
  }, [users, search]);

  const activeCount = users.filter((u) => u.isActive).length;

  const toggleActive = async (user: PublicUser) => {
    if (!canManageUsers) return;
    setBusyUserId(user.id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/admin/users/' + user.id, {
        method: 'PUT',
        body: jsonBody({ isActive: !user.isActive }),
      });
      setNotice((user.isActive ? 'Cuenta desactivada: ' : 'Cuenta activada: ') + user.username);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la cuenta.');
    } finally {
      setBusyUserId(null);
    }
  };

  if (!can('users.view')) {
    return (
      <div className="theme-card p-8 text-center space-y-2">
        <Users className="w-6 h-6 mx-auto theme-text-muted" />
        <h2 className="text-base font-bold theme-heading">Acceso restringido</h2>
        <p className="text-xs theme-text-muted">
          Su cuenta no tiene el permiso <span className="font-mono">users.view</span>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Barra de acciones */}
      <div className="theme-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 flex items-center justify-center theme-pill-accent shrink-0"
            style={{ borderRadius: 'var(--radius-button)' }}
          >
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold theme-heading">Usuarios y permisos</h2>
            <p className="text-[11px] theme-text-muted">
              {users.length} cuentas · {activeCount} activas · {permissions.length} permisos en el registro
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar usuario, nombre o rol"
              className="theme-input pl-8 pr-3 py-1.5 text-[11px] w-full sm:w-60"
            />
          </div>
          <button type="button" onClick={() => void load()} className="theme-btn p-2 cursor-pointer" title="Actualizar">
            <RefreshCw className={'w-3.5 h-3.5 ' + (loading ? 'animate-spin' : '')} />
          </button>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                setCreating(true);
              }}
              className="theme-btn-accent px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo usuario
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="theme-status-critical px-4 py-3 text-[11px] flex items-start gap-2" role="alert">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="theme-status-normal px-4 py-3 text-[11px] flex items-start gap-2" role="status">
          <UserCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Tabla */}
      <div className="theme-card overflow-hidden">
        <div>
          <table className="w-full table-fixed text-[11px]">
            <colgroup>
              <col style={{ width: 'calc((100% - 128px) * 0.30)' }} />
              <col style={{ width: 'calc((100% - 128px) * 0.13)' }} />
              <col style={{ width: 'calc((100% - 128px) * 0.12)' }} />
              <col style={{ width: 'calc((100% - 128px) * 0.18)' }} />
              <col style={{ width: 'calc((100% - 128px) * 0.10)' }} />
              <col style={{ width: 'calc((100% - 128px) * 0.17)' }} />
              <col style={{ width: '128px' }} />
            </colgroup>
            <thead>
              <tr className="text-left theme-text-muted font-mono uppercase tracking-wide theme-divider-b">
                <th className="px-3 py-2.5 font-medium">Usuario</th>
                <th className="px-3 py-2.5 font-medium">Rol</th>
                <th className="px-3 py-2.5 font-medium">Permisos</th>
                <th className="px-3 py-2.5 font-medium">Sitios</th>
                <th className="px-3 py-2.5 font-medium">Estado</th>
                <th className="px-3 py-2.5 font-medium">Último acceso</th>
                <th className="px-2 py-2.5 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center theme-text-muted">
                    <Loader2 className="w-4 h-4 animate-spin inline-block mr-2" />
                    Cargando usuarios...
                  </td>
                </tr>
              )}
              {!loading && filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center theme-text-muted">
                    No hay usuarios que coincidan con la búsqueda.
                  </td>
                </tr>
              )}
              {filteredUsers.map((user) => {
                const isSelf = user.id === session?.user.id;
                const isBusy = busyUserId === user.id;
                return (
                  <tr key={user.id} className="theme-divider-t align-top">
                    <td className="px-3 py-3 min-w-0">
                      <div className="font-semibold theme-text-primary flex items-center gap-1.5 flex-wrap break-words [overflow-wrap:anywhere]">
                        {user.displayName}
                        {isSelf && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            usted
                          </span>
                        )}
                        {user.isSystem && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 theme-surface-subtle theme-text-muted">
                            sistema
                          </span>
                        )}
                      </div>
                      <div className="font-mono theme-text-muted break-words [overflow-wrap:anywhere]">
                        {user.username}
                      </div>
                      <div className="text-[10px] theme-text-muted mt-0.5">
                        {user.authProvider === 'ad' ? 'Directorio (AD)' : 'Clave local'}
                        {user.mustChangePassword ? ' · debe cambiar clave' : ''}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          'inline-block max-w-full px-2 py-0.5 text-[10px] font-mono uppercase tracking-wide leading-tight break-words [overflow-wrap:anywhere] ' +
                          (user.role.isSuperadmin ? 'theme-pill-accent' : 'theme-surface-subtle theme-text-secondary')
                        }
                      >
                        {user.role.label}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {user.role.isSuperadmin ? (
                        <span className="theme-text-accent font-mono break-words leading-tight">Total (automático)</span>
                      ) : (
                        <span className="theme-text-secondary font-mono break-words leading-tight">
                          {user.permissions.length} asignados
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top">
                      {user.role.isSuperadmin ? (
                        <span className="theme-text-accent font-mono">Todos</span>
                      ) : user.sites.length === 0 ? (
                        <span className="theme-text-muted font-mono">Ninguno</span>
                      ) : (
                        <div
                          className="line-clamp-3 break-words theme-text-secondary font-mono leading-snug"
                          title={user.sites.join(', ')}
                        >
                          {user.sites.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          'inline-flex items-center gap-1 font-mono ' +
                          (user.isActive ? 'theme-text-accent' : 'theme-status-critical')
                        }
                      >
                        {user.isActive ? <UserCheck className="w-3 h-3" /> : <UserX className="w-3 h-3" />}
                        {user.isActive ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono theme-text-muted leading-snug break-words">
                      {fmtDate(user.lastLoginAt)}
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex items-center justify-end gap-1 shrink-0 flex-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            sound.playClick();
                            setEditing(user);
                          }}
                          className="theme-btn p-1.5 cursor-pointer"
                          title="Editar usuario"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        {canManageUsers && user.authProvider === 'local' && !user.isSystem && (
                          <button
                            type="button"
                            onClick={() => {
                              sound.playClick();
                              setResetting(user);
                            }}
                            className="theme-btn p-1.5 cursor-pointer"
                            title="Restablecer clave"
                          >
                            <KeyRound className="w-3 h-3" />
                          </button>
                        )}
                        {canManageUsers && !isSelf && !user.isSystem && (
                          <button
                            type="button"
                            onClick={() => void toggleActive(user)}
                            disabled={isBusy}
                            className="theme-btn p-1.5 cursor-pointer disabled:opacity-50"
                            title={user.isActive ? 'Desactivar cuenta' : 'Activar cuenta'}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : user.isActive ? (
                              <UserX className="w-3 h-3" />
                            ) : (
                              <UserCheck className="w-3 h-3" />
                            )}
                          </button>
                        )}
                        {canManageUsers &&
                          !isSelf &&
                          !user.isSystem &&
                          (!user.role.isSuperadmin || Boolean(session?.user.role.isSuperadmin)) && (
                            <button
                              type="button"
                              onClick={() => {
                                sound.playClick();
                                setDeleting(user);
                              }}
                              className="theme-btn p-1.5 cursor-pointer hover:text-[var(--status-crit-text)] hover:border-[var(--status-crit-border)]"
                              title="Eliminar usuario"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2 text-[10px] theme-text-muted font-mono theme-divider-t">
          El rol administrador tiene acceso total automático, incluidos los permisos y módulos futuros. Los permisos
          individuales se asignan por casilla y nunca se infieren del menú.
        </div>
      </div>

      {canViewAudit && <AuditLogPanel />}

      {creating && (
        <UserFormModal
          mode="create"
          user={null}
          permissions={permissions}
          sites={sites}
          roles={roles}
          canManagePermissions={canManagePermissions}
          canManageUsers={canManageUsers}
          isSuperadminViewer={Boolean(session?.user.role.isSuperadmin)}
          currentUserId={session?.user.id ?? ''}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setNotice('Usuario creado correctamente.');
            void load();
          }}
        />
      )}

      {editing && (
        <UserFormModal
          mode="edit"
          user={editing}
          permissions={permissions}
          sites={sites}
          roles={roles}
          canManagePermissions={canManagePermissions}
          canManageUsers={canManageUsers}
          isSuperadminViewer={Boolean(session?.user.role.isSuperadmin)}
          currentUserId={session?.user.id ?? ''}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setNotice(message ?? 'Usuario actualizado correctamente.');
            void load();
          }}
        />
      )}

      {resetting && (
        <UserPasswordResetModal
          user={resetting}
          onClose={() => setResetting(null)}
          onDone={(message) => {
            setResetting(null);
            setNotice(message);
            void load();
          }}
        />
      )}

      {deleting && (
        <DeleteUserDialog
          user={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setDeleting(null);
            setNotice(message);
            void load();
          }}
        />
      )}
    </div>
  );
};
