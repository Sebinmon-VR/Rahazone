import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { api } from './api';
import { API_URL } from './config';

/**
 * What the office chose for the look of the app: the company's name and the picture at the top
 * (Settings → App appearance on the website). It needs no sign-in, so the sign-in screen has it
 * too, and it is remembered on the phone so the picture is there at once the next time.
 */
export interface Branding { company_name: string; cover_url: string | null }

const KEY = 'rz_branding_v1';
const listeners = new Set<() => void>();
let held: Branding | null = null;
let asked = false;

function set(next: Branding) {
  held = next;
  listeners.forEach(l => l());
}

async function refresh() {
  try {
    if (!held) {
      const saved = await AsyncStorage.getItem(KEY);
      if (saved && !held) set(JSON.parse(saved) as Branding);
    }
  } catch { /* nothing saved, or unreadable: the server's answer will do */ }
  try {
    const fresh = await api<Branding>('/branding');
    set({ company_name: fresh.company_name || 'Rahazone', cover_url: fresh.cover_url ?? null });
    AsyncStorage.setItem(KEY, JSON.stringify(held)).catch(() => {});
  } catch { /* an older server, or no connection: keep what we have */ }
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useBranding(): Branding | null {
  const value = useSyncExternalStore(subscribe, () => held, () => held);
  useEffect(() => {
    if (asked) return;
    asked = true;
    refresh();
  }, []);
  return value;
}

/** The full address of the picture at the top of the app, or null when the office has not added one. */
export const coverSource = (b: Branding | null) => (b?.cover_url ? { uri: `${API_URL}${b.cover_url}` } : null);
