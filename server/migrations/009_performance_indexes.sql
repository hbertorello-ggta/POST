-- 009: índices de rendimiento para consultas frecuentes
-- Aplicar en orden lexicográfico después de migraciones existentes

-- user_sites: joins frecuentes por site_code (acceso por sitio, filtrado)
CREATE INDEX IF NOT EXISTS user_sites_site_idx ON user_sites (site_code);

-- host_config: lookups por hostid + user_id (configuración por host)
-- Ya tiene PK (user_id, hostid), pero consultas por hostid solo son comunes
CREATE INDEX IF NOT EXISTS host_config_hostid_idx ON host_config (hostid);

-- audit_log: consultas por action + created_at (filtros UI)
CREATE INDEX IF NOT EXISTS audit_log_action_created_idx ON audit_log (action, created_at DESC);

-- chat_sessions: ya tiene idx user_id + updated_at DESC

-- chat_messages: idx session_id + created_at existe
-- chat_commands: idx created_at DESC existe

-- user_settings: ya tiene PK (user_id, key)

-- site_topologies: PK es site_code

-- sessions: ya tiene idx user_id y expires_at

-- users: ya tiene idx role_code, username_lower, external_id

-- permissions: ya tiene idx module

-- user_permissions: ya tiene idx permission_code

-- roles: pequeña, sin índices extra necesarios

-- device_categories: pequeña, sin índices extra necesarios

-- sites: PK es code, queries ordenadas por sort_order
CREATE INDEX IF NOT EXISTS sites_sort_order_idx ON sites (sort_order, code);