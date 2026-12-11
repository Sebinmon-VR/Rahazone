import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { API_HOST, API_URL } from './config';

const TOKEN_KEY = 'rz_token';
/** The database sleeps when idle, so the first request after a quiet spell can take a minute. */
const TIMEOUT_MS = 90_000;

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Reads the saved sign-in token: the device keystore on phones, localStorage in a browser. */
export async function loadToken(): Promise<string | null> {
  try {
    token = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(TOKEN_KEY) ?? null
      : await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    token = null;
  }
  return token;
}

export async function saveToken(next: string | null) {
  token = next;
  try {
    if (Platform.OS === 'web') {
      if (next) globalThis.localStorage?.setItem(TOKEN_KEY, next);
      else globalThis.localStorage?.removeItem(TOKEN_KEY);
    } else if (next) await SecureStore.setItemAsync(TOKEN_KEY, next);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    /* the token still works for this session */
  }
}

export const getToken = () => token;

/** Called when the server rejects the saved token (expired or the account was removed). */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Options = { method?: string; body?: unknown };

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: string | undefined;
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method: opts.method || (body ? 'POST' : 'GET'), headers, body, signal: abort.signal,
    });
  } catch {
    throw new ApiError(0, abort.signal.aborted
      ? 'The server took too long to respond. Please try again.'
      : `Cannot reach the server (${API_HOST}). Check your internet connection and try again.`);
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON: handled below */ }

  if (!res.ok) {
    if (res.status === 401 && token) {
      await saveToken(null);
      onUnauthorized?.();
    }
    // An address the server has never heard of: it is running an older version than this app.
    if (res.status === 404 && (!data || data.error === 'Not found')) {
      throw new ApiError(404, 'This part of the app is not available on the server yet. The server needs to be updated.');
    }
    throw new ApiError(res.status, data?.error || `Something went wrong (${res.status}). Please try again.`);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
