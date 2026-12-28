/**
 * Cliente HTTP central de la aplicacion.
 * - Envia cookies de sesion (credenciales same-origin).
 * - Adjunta el token CSRF de la sesion en peticiones mutantes.
 * - Normaliza los errores de la API ({ error: "..." }).
 */
/** Base de la API cuando la app se publica bajo un subpath (ej: /post/). */
const API_BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

/** Prefija las rutas /api/... con el base de despliegue. */
export function apiUrl(url: string): string {
  return url.startsWith('/api/') ? API_BASE + url : url;
}

/** Prefija recursos estaticos de /public con el base de despliegue (ej: /post/equipment/...). */
export function assetUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE + path;
}

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const isAuthEndpoint = url.startsWith('/api/auth/');
  url = apiUrl(url);
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers.set('X-CSRF-Token', csrfToken);
  }
  const res = await fetch(url, { ...init, headers, credentials: 'same-origin' });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (res.status === 401 && !isAuthEndpoint) {
    try {
      window.dispatchEvent(new CustomEvent('post:session-expired'));
    } catch {
      // entorno sin window
    }
  }
  if (!res.ok) {
    const message =
      body && typeof body === 'object' && 'error' in body && typeof (body as { error?: unknown }).error === 'string'
        ? ((body as { error: string }).error)
        : 'Error ' + res.status;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

export const jsonBody = (value: unknown): string => JSON.stringify(value);
