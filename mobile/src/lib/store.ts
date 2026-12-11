import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { api, errorMessage } from './api';
import type { Settings, User } from './types';

/**
 * Everything fetched from the API is remembered here and saved on the phone, so a screen shows
 * what it had last time at once and then quietly brings itself up to date. Without this every
 * tab change and every app launch would wait on the network.
 */

/** Data younger than this is shown as is; older data is shown and refreshed in the background. */
const FRESH_MS = 30_000;
const STORAGE_KEY = 'rz_cache_v1';
const MAX_SAVED = 60;

interface Entry { data?: unknown; at: number; error: string | null }
interface Saved { user: User; settings: Settings | null; entries: Record<string, { data: unknown; at: number }> }

const entries = new Map<string, Entry>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;
/** Bumped on sign-out so answers still on their way are ignored. */
let generation = 0;
let session: { user: User; settings: Settings | null } | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  version++;
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function saveSoon() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!session) return;
    const recent = [...entries].filter(([, e]) => e.data !== undefined).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_SAVED);
    const saved: Saved = { ...session, entries: Object.fromEntries(recent.map(([k, e]) => [k, { data: e.data, at: e.at }])) };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(() => {});
  }, 400);
}

/** Restores what was saved last time. Returns the signed-in user it belonged to, if any. */
export async function restore(): Promise<{ user: User; settings: Settings | null } | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (!saved?.user) return null;
    for (const [path, e] of Object.entries(saved.entries ?? {})) entries.set(path, { data: e.data, at: e.at, error: null });
    session = { user: saved.user, settings: saved.settings ?? null };
    emit();
    return session;
  } catch {
    return null;
  }
}

/** Records who is signed in, so the cache is saved under their name. */
export function startSession(user: User, settings: Settings | null) {
  session = { user, settings };
  saveSoon();
}

/** Forgets everything: used on sign-out so the next person never sees the previous one's figures. */
export async function clearStore() {
  generation++;
  session = null;
  entries.clear();
  inflight.clear();
  if (saveTimer) clearTimeout(saveTimer);
  emit();
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

/** Fetches `path` unless a fresh copy is already held. `force` always fetches. */
export function load(path: string, force = false): Promise<void> {
  const held = entries.get(path);
  if (!force && held?.data !== undefined && Date.now() - held.at < FRESH_MS) return Promise.resolve();
  const running = inflight.get(path);
  if (running) return running;

  const gen = generation;
  const request = api(path).then(
    data => {
      if (gen !== generation) return;
      entries.set(path, { data, at: Date.now(), error: null });
      saveSoon();
    },
    e => {
      if (gen !== generation) return;
      // Keep showing what we have; the error only matters when there is nothing to show.
      entries.set(path, { ...(entries.get(path) ?? { at: 0 }), error: errorMessage(e) });
    },
  ).finally(() => {
    if (inflight.get(path) === request) inflight.delete(path);
    emit();
  });
  inflight.set(path, request);
  return request;
}

/** Fetches again every held path that matches, e.g. after posting something. */
export function invalidate(matches: (path: string) => boolean): Promise<void[]> {
  return Promise.all([...entries.keys()].filter(matches).map(p => load(p, true)));
}

/** Warms the cache for the main tabs right after sign-in. */
export function prefetch(paths: string[]) {
  paths.forEach(p => { load(p); });
}

export interface ApiState<T> {
  data: T | null;
  /** Set only when there is nothing to show */
  error: string | null;
  loading: boolean;
  /** True during a pull-to-refresh */
  refreshing: boolean;
  refresh: () => Promise<void>;
}

/** Several API paths at once; `data` is ready when all of them are. Pass null to wait. */
export function useApis<T extends unknown[]>(paths: string[] | null): ApiState<T> {
  useSyncExternalStore(subscribe, () => version, () => version);
  const [refreshing, setRefreshing] = useState(false);
  const key = paths ? paths.join('\n') : null;

  const ensure = useCallback((force: boolean) => {
    if (key === null) return Promise.resolve([]);
    return Promise.all(key.split('\n').map(p => load(p, force)));
  }, [key]);

  useEffect(() => { ensure(false); }, [ensure]);
  useFocusEffect(useCallback(() => { ensure(false); }, [ensure]));

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await ensure(true); } finally { setRefreshing(false); }
  }, [ensure]);

  const held = paths ? paths.map(p => entries.get(p)) : [];
  const ready = paths !== null && held.every(e => e?.data !== undefined);
  const error = ready ? null : held.find(e => e?.error)?.error ?? null;
  return {
    data: ready ? (held.map(e => e!.data) as T) : null,
    error,
    loading: paths !== null && !ready && !error,
    refreshing,
    refresh,
  };
}

export function useApi<T>(path: string | null): ApiState<T> {
  const state = useApis<[T]>(path === null ? null : [path]);
  return { ...state, data: state.data ? state.data[0] : null };
}
