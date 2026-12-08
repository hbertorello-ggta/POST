export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  authProvider: 'local' | 'ad';
  externalId?: string | null;
  role: { code: string; label: string; isSuperadmin: boolean };
  isActive: boolean;
  isSystem: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  permissions: string[];
  sites: string[];
}

export interface SiteOption {
  code: string;
  name: string;
  location: string | null;
  active: boolean;
}

export interface RoleDef {
  code: string;
  label: string;
  description: string | null;
  is_superadmin: boolean;
}

export const USERNAME_RE = /^[A-Za-z0-9._-]{3,64}$/;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
