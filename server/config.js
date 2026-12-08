const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  databaseUrl: process.env.DATABASE_URL,
  zabbix: {
    url: process.env.ZABBIX_URL,
    token: process.env.ZABBIX_TOKEN,
    validateCerts: bool(process.env.ZABBIX_VALIDATE_CERTS, true),
    timeoutMs: Number(process.env.ZABBIX_TIMEOUT_MS ?? 15000),
  },
  // Autenticacion / sesiones
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 12),
  cookieSecure: bool(process.env.COOKIE_SECURE, process.env.NODE_ENV === 'production'),
  cookieSameSite: process.env.COOKIE_SAMESITE ?? 'Lax',
  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS ?? 5),
  loginWindowMinutes: Number(process.env.LOGIN_WINDOW_MINUTES ?? 15),
  loginLockMinutes: Number(process.env.LOGIN_LOCK_MINUTES ?? 15),
  // Administrador inicial (solo se usa si no existe ningun administrador activo).
  initialAdmin: {
    username: process.env.INITIAL_ADMIN_USERNAME,
    password: process.env.INITIAL_ADMIN_PASSWORD,
    displayName: process.env.INITIAL_ADMIN_DISPLAY_NAME ?? 'Administrador',
    email: process.env.INITIAL_ADMIN_EMAIL ?? null,
  },
};
