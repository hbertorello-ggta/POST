-- 006: autenticacion, roles, permisos individuales, sesiones y auditoria.
-- Los IDs de usuario pasan de texto libre ('default') a uuid con FK real.
-- Los datos historicos se conservan en tablas *_legacy y se reasignan al
-- administrador inicial durante el arranque (server/bootstrap.js).

CREATE TABLE roles (
  code          text PRIMARY KEY,
  label         text NOT NULL,
  description   text,
  is_superadmin boolean NOT NULL DEFAULT false,
  sort_order    integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

INSERT INTO roles (code, label, description, is_superadmin, sort_order) VALUES
  ('admin', 'Administrador', 'Acceso total, incluidos permisos y modulos futuros.', true, 0),
  ('user',  'Usuario',       'Acceso segun los permisos asignados individualmente.', false, 10);

CREATE TABLE users (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username             text NOT NULL,
  display_name         text NOT NULL,
  email                text,
  password_hash        text,
  auth_provider        text NOT NULL DEFAULT 'local' CHECK (auth_provider IN ('local', 'ad')),
  external_id          text,
  role_code            text NOT NULL DEFAULT 'user' REFERENCES roles(code) ON UPDATE CASCADE,
  is_active            boolean NOT NULL DEFAULT true,
  is_system            boolean NOT NULL DEFAULT false,
  must_change_password boolean NOT NULL DEFAULT false,
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Nombre de usuario unico sin distinguir mayusculas/minusculas.
CREATE UNIQUE INDEX users_username_lower_uq ON users (lower(username));
-- Identidad externa (AD/SSO) unica por proveedor.
CREATE UNIQUE INDEX users_external_id_uq ON users (auth_provider, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX users_role_idx ON users (role_code);

CREATE TABLE sessions (
  token_hash   text PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token   text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  ip           text,
  user_agent   text
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- Registro central de permisos. Se sincroniza desde server/permissions.js.
CREATE TABLE permissions (
  code        text PRIMARY KEY,
  label       text NOT NULL,
  description text,
  module      text NOT NULL,
  section     text NOT NULL,
  action      text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX permissions_module_idx ON permissions (module, section, action);

CREATE TABLE role_permissions (
  role_code       text NOT NULL REFERENCES roles(code) ON DELETE CASCADE ON UPDATE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE user_permissions (
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE ON UPDATE CASCADE,
  granted_at      timestamptz NOT NULL DEFAULT now(),
  granted_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, permission_code)
);
CREATE INDEX user_permissions_perm_idx ON user_permissions (permission_code);

CREATE TABLE audit_log (
  id             bigserial PRIMARY KEY,
  created_at     timestamptz NOT NULL DEFAULT now(),
  actor_user_id  uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_username text,
  action         text NOT NULL,
  target_type    text,
  target_id      text,
  site_code      text,
  ip             text,
  user_agent     text,
  success        boolean NOT NULL DEFAULT true,
  details        jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_user_id, created_at DESC);
CREATE INDEX audit_log_action_idx ON audit_log (action, created_at DESC);

-- Usuario tecnico que conserva temporalmente los datos del usuario unico 'default'.
DO $mig$
BEGIN
  IF EXISTS (SELECT 1 FROM user_sites)
     OR EXISTS (SELECT 1 FROM host_config)
     OR EXISTS (SELECT 1 FROM user_settings) THEN
    INSERT INTO users (id, username, display_name, role_code, is_active, is_system)
    VALUES ('00000000-0000-0000-0000-0000000000ff', 'legacy.default',
            'Datos heredados del usuario unico', 'user', false, true)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END
$mig$;

-- ---- Sitios autorizados por usuario (antes: seleccion visual sin control) ----
ALTER TABLE user_sites RENAME TO user_sites_legacy;

CREATE TABLE user_sites (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  site_code  text NOT NULL REFERENCES sites(code) ON DELETE CASCADE ON UPDATE CASCADE,
  position   integer NOT NULL DEFAULT 0,
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, site_code)
);
CREATE INDEX user_sites_site_idx ON user_sites (site_code);

INSERT INTO user_sites (user_id, site_code, position)
SELECT '00000000-0000-0000-0000-0000000000ff', site_code, position
FROM user_sites_legacy
WHERE user_id = 'default';

-- ---- Ajustes por host (mismo cambio de identidad) ----
ALTER TABLE host_config RENAME TO host_config_legacy;

CREATE TABLE host_config (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hostid        text NOT NULL,
  display_name  text,
  category_code text REFERENCES device_categories(code) ON DELETE SET NULL ON UPDATE CASCADE,
  criticality   text CHECK (criticality IN ('productive', 'support')),
  hidden        boolean NOT NULL DEFAULT false,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, hostid)
);

INSERT INTO host_config (user_id, hostid, display_name, category_code, criticality, hidden, updated_at)
SELECT '00000000-0000-0000-0000-0000000000ff', hostid, display_name, category_code, criticality, hidden, updated_at
FROM host_config_legacy
WHERE user_id = 'default';

-- ---- Preferencias por usuario ----
ALTER TABLE user_settings RENAME TO user_settings_legacy;

CREATE TABLE user_settings (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        text NOT NULL,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key)
);

INSERT INTO user_settings (user_id, key, value, updated_at)
SELECT '00000000-0000-0000-0000-0000000000ff', key, value, updated_at
FROM user_settings_legacy
WHERE user_id = 'default';

-- ---- Proteccion del ultimo administrador activo (defensa en profundidad) ----
CREATE OR REPLACE FUNCTION post_guard_last_admin() RETURNS trigger AS $guard$
DECLARE
  remaining integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_active AND EXISTS (SELECT 1 FROM roles r WHERE r.code = OLD.role_code AND r.is_superadmin) THEN
      SELECT count(*) INTO remaining
      FROM users u JOIN roles r ON r.code = u.role_code
      WHERE r.is_superadmin AND u.is_active AND u.id <> OLD.id;
      IF remaining = 0 THEN
        RAISE EXCEPTION 'No se puede eliminar el ultimo administrador activo';
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.is_active
     AND EXISTS (SELECT 1 FROM roles r WHERE r.code = OLD.role_code AND r.is_superadmin)
     AND (NOT NEW.is_active OR NEW.role_code <> OLD.role_code) THEN
    SELECT count(*) INTO remaining
    FROM users u JOIN roles r ON r.code = u.role_code
    WHERE r.is_superadmin AND u.is_active AND u.id <> OLD.id;
    IF remaining = 0 THEN
      RAISE EXCEPTION 'Debe existir al menos un administrador activo';
    END IF;
  END IF;
  RETURN NEW;
END
$guard$ LANGUAGE plpgsql;

CREATE TRIGGER users_last_admin_guard
BEFORE UPDATE OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION post_guard_last_admin();
