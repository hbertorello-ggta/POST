-- Rollback de 006: restaura las tablas heredadas y elimina el modelo de auth.
-- ADVERTENCIA: se pierden usuarios, sesiones, permisos y auditoria posteriores.

DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS user_permissions;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS permissions;

DROP FUNCTION IF EXISTS post_guard_last_admin();

DROP TABLE IF EXISTS user_sites;
ALTER TABLE user_sites_legacy RENAME TO user_sites;

DROP TABLE IF EXISTS host_config;
ALTER TABLE host_config_legacy RENAME TO host_config;

DROP TABLE IF EXISTS user_settings;
ALTER TABLE user_settings_legacy RENAME TO user_settings;

DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;
