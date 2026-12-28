const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'yes'].includes(String(v).toLowerCase()));

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  trustProxy: process.env.TRUST_PROXY ?? 'loopback',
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
  // Active Directory (LDAP)
  ad: {
    domain: process.env.AD_DOMAIN ?? 'intranet.granjatresarroyos.com.ar',
    urls: String(
      process.env.AD_URLS ??
        'ldap://TUTTLE.intranet.granjatresarroyos.com.ar:389,ldap://DANIEL.intranet.granjatresarroyos.com.ar:389'
    )
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean),
    startTls: bool(process.env.AD_STARTTLS, false),
    validateCerts: bool(process.env.AD_VALIDATE_CERTS, false),
    timeoutMs: Number(process.env.AD_TIMEOUT_MS ?? 4000),
  },
  // Asistente (chat con sesiones y shell en el servidor).
  assistant: {
    enabled: bool(process.env.CHAT_ENABLED, true),
    baseUrl: process.env.AI_BASE_URL,
    apiKey: process.env.AI_API_KEY,
    model: process.env.AI_MODEL ?? 'auto',
    validateCerts: bool(process.env.AI_VALIDATE_CERTS, true),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 120000),
    maxTokens: Number(process.env.AI_MAX_TOKENS ?? 1200),
    maxSteps: Number(process.env.CHAT_MAX_STEPS ?? 4),
    commandTimeoutMs: Number(process.env.CHAT_COMMAND_TIMEOUT_MS ?? 120000),
    maxOutputChars: Number(process.env.CHAT_MAX_OUTPUT_CHARS ?? 8000),
  },
  // Administrador inicial (solo se usa si no existe ningun administrador activo).
  initialAdmin: {
    username: process.env.INITIAL_ADMIN_USERNAME,
    password: process.env.INITIAL_ADMIN_PASSWORD,
    displayName: process.env.INITIAL_ADMIN_DISPLAY_NAME ?? 'Administrador',
    email: process.env.INITIAL_ADMIN_EMAIL ?? null,
  },
};
