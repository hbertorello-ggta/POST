import pg from 'pg';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });

/**
 * In-memory query cache for frequent, read-heavy DB queries.
 * TTL-based expiration with simple Map storage.
 * Key: SQL text + JSON.stringify(params)
 * Not suitable for write queries or personalized data.
 */
const queryCache = new Map();
const QUERY_CACHE_TTL = 30_000; // 30s default TTL
const MAX_CACHE_ENTRIES = 200;

function makeCacheKey(text, params) {
  return text + '|' + JSON.stringify(params ?? []);
}

export function cachedQuery(text, params, ttl = QUERY_CACHE_TTL) {
  const key = makeCacheKey(text, params);
  const now = Date.now();
  const entry = queryCache.get(key);
  if (entry && entry.expires > now) {
    return entry.result;
  }
  const result = pool.query(text, params);
  queryCache.set(key, { result, expires: now + ttl });

  // Periodic cleanup
  if (queryCache.size > MAX_CACHE_ENTRIES) {
    for (const [k, v] of queryCache.entries()) {
      if (v.expires <= now) queryCache.delete(k);
    }
  }
  return result;
}

export function invalidateQueryCache(pattern) {
  if (!pattern) {
    queryCache.clear();
    return;
  }
  const regex = new RegExp(pattern);
  for (const key of queryCache.keys()) {
    if (regex.test(key)) queryCache.delete(key);
  }
}

export function clearQueryCache() {
  queryCache.clear();
}

export const query = (text, params) => pool.query(text, params);
