import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

const QUERY_CACHE_TTL = 30_000; // 30s default TTL
const MAX_CACHE_ENTRIES = 200;

function makeCacheKey(text, params) {
  return text + '|' + JSON.stringify(params ?? []);
}

/**
 * Crea un cache de consultas en memoria ligado a un pool específico.
 * Solo almacena resultados exitosos: si una query falla, se elimina la entrada
 * para no cachear errores transitorios.
 */
export function createQueryCache(targetPool) {
  const queryCache = new Map();

  function prune(now) {
    for (const [k, v] of queryCache.entries()) {
      if (v.expires <= now) queryCache.delete(k);
    }
    while (queryCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = queryCache.keys().next().value;
      if (oldest === undefined) break;
      queryCache.delete(oldest);
    }
  }

  function cachedQuery(text, params, ttl = QUERY_CACHE_TTL) {
    const key = makeCacheKey(text, params);
    const now = Date.now();
    const entry = queryCache.get(key);
    if (entry && entry.expires > now) {
      return entry.result;
    }
    if (queryCache.size >= MAX_CACHE_ENTRIES) prune(now);

    const pending = targetPool.query(text, params).catch((err) => {
      const current = queryCache.get(key);
      if (current && current.result === pending) {
        queryCache.delete(key);
      }
      throw err;
    });
    queryCache.set(key, { result: pending, expires: now + ttl });
    return pending;
  }

  function invalidateQueryCache(pattern) {
    if (!pattern) {
      queryCache.clear();
      return;
    }
    const regex = new RegExp(pattern);
    for (const key of queryCache.keys()) {
      if (regex.test(key)) queryCache.delete(key);
    }
  }

  function clearQueryCache() {
    queryCache.clear();
  }

  return { cachedQuery, invalidateQueryCache, clearQueryCache };
}

const defaultCache = createQueryCache(pool);

export const cachedQuery = defaultCache.cachedQuery;
export const invalidateQueryCache = defaultCache.invalidateQueryCache;
export const clearQueryCache = defaultCache.clearQueryCache;

export const query = (text, params) => pool.query(text, params);
