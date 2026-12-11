/**
 * Small in-memory cache for read queries.
 *
 * The database is far from the app server, so every query is a slow round trip, and the P&L
 * figures are recomputed from the same few queries on almost every request. Results are kept
 * here and thrown away as soon as anything is changed through the API (see index.js), so readers
 * never see figures older than the last edit. The time limit only matters for changes made
 * outside the API, such as the import script.
 *
 * The promise is stored, not the result, so requests that arrive together share one query.
 */
const DEFAULT_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 1000;

const store = new Map(); // key -> { expires, promise }

export function cached(key, load, ttlMs = DEFAULT_TTL_MS) {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.promise;
  if (store.size >= MAX_ENTRIES) store.clear();
  const promise = Promise.resolve().then(load);
  const entry = { expires: Date.now() + ttlMs, promise };
  store.set(key, entry);
  promise.catch(() => { if (store.get(key) === entry) store.delete(key); }); // never keep a failure
  return promise;
}

export function clearCache() {
  store.clear();
}
