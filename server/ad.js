import { Client, InvalidCredentialsError } from 'ldapts';

export class AdUnavailableError extends Error {
  constructor(message = 'No se pudo conectar con Active Directory', cause = null) {
    super(message);
    this.name = 'AdUnavailableError';
    this.cause = cause;
  }
}

export function formatBindPrincipal(username, domain) {
  const clean = String(username ?? '').trim();
  if (!clean) return '';
  if (clean.includes('@') || clean.includes('\\')) return clean;
  return domain ? `${clean}@${domain}` : clean;
}

export function isInvalidCredentialsError(err) {
  if (!err) return false;
  if (err instanceof InvalidCredentialsError) return true;
  return err.name === 'InvalidCredentialsError' || Number(err.code) === 49;
}

/**
 * Cliente LDAP para validar credenciales contra Active Directory con failover
 * entre Domain Controllers (principal -> secundario).
 */
export function createAdClient(adConfig = {}) {
  const domain = String(adConfig.domain ?? '').trim();
  const urls = Array.isArray(adConfig.urls)
    ? adConfig.urls.map((u) => String(u).trim()).filter(Boolean)
    : [];
  const startTls = Boolean(adConfig.startTls);
  const validateCerts = Boolean(adConfig.validateCerts);
  const timeoutMs = Number(adConfig.timeoutMs ?? 4000);
  const configured = urls.length > 0 && Boolean(domain);

  async function authenticate(username, password) {
    const principal = formatBindPrincipal(username, domain);
    // Nunca permitir anonymous bind con clave vacia.
    if (!principal || typeof password !== 'string' || password.length === 0) {
      return false;
    }
    if (!configured) {
      throw new AdUnavailableError('Active Directory no esta configurado en el servidor');
    }

    let lastError = null;
    for (const url of urls) {
      const isLdaps = url.toLowerCase().startsWith('ldaps://');
      const tlsOptions = { rejectUnauthorized: validateCerts };
      const client = new Client({
        url,
        timeout: timeoutMs,
        connectTimeout: timeoutMs,
        ...(isLdaps ? { tlsOptions } : {}),
      });
      try {
        if (startTls && !isLdaps) {
          await client.startTLS(tlsOptions);
        }
        await client.bind(principal, password);
        return true;
      } catch (err) {
        if (isInvalidCredentialsError(err)) {
          // Credenciales invalidas: no reintentar en el DC secundario para no duplicar intentos fallidos.
          return false;
        }
        lastError = err;
      } finally {
        await client.unbind().catch(() => {});
      }
    }

    throw new AdUnavailableError('No se pudo contactar a los controladores de dominio de Active Directory', lastError);
  }

  return {
    configured,
    domain,
    urls,
    authenticate,
  };
}
