import { useEffect, useState } from 'react';
import { getHostCode } from '../lib/api';

/**
 * The host panel saves the show to the server and the stream display reads it back,
 * so the two can be in different browsers or on different computers.
 */
type Store = Record<string, unknown>;

let latest: Store | null = null;
let timer = 0;
const listeners = new Set<(store: Store) => void>();

async function poll() {
  try {
    const response = await fetch('/api/show', { cache: 'no-store' });
    if (!response.ok) return;
    latest = await response.json() as Store;
    listeners.forEach(listener => listener(latest as Store));
  } catch { /* the next poll retries */ }
}

/** The display's copy of one key, refreshed every 700 ms. */
export function useShowValue<T>(key: string, enabled = true): T | undefined {
  const [value, setValue] = useState<T | undefined>(() => latest?.[key] as T | undefined);
  useEffect(() => {
    if (!enabled) return undefined;
    const listener = (store: Store) => setValue(store[key] as T | undefined);
    listeners.add(listener);
    if (latest) listener(latest);
    if (!timer) {
      void poll();
      timer = window.setInterval(poll, 700);
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        window.clearInterval(timer);
        timer = 0;
      }
    };
  }, [key, enabled]);
  return value;
}

/** One read when a host page opens, so it picks up where the show is. */
export async function loadShow(): Promise<Store | null> {
  try {
    const response = await fetch('/api/show', { cache: 'no-store' });
    return response.ok ? await response.json() as Store : null;
  } catch {
    return null;
  }
}

export type SyncStatus = 'saved' | 'no-code' | 'rejected' | 'offline';
const pending = new Map<string, number>();
const lastValue = new Map<string, unknown>();

function report(status: SyncStatus) {
  window.top?.dispatchEvent(new CustomEvent('north-pole-show-sync', { detail: status }));
}

async function send(key: string, value: unknown) {
  const code = getHostCode();
  if (!code) { report('no-code'); return; }
  try {
    const response = await fetch('/api/show', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-host-code': code },
      body: JSON.stringify({ key, value, sentAt: Date.now() }),
    });
    report(response.ok ? 'saved' : response.status === 401 ? 'rejected' : 'offline');
  } catch {
    report('offline');
  }
}

export function pushShow(key: string, value: unknown) {
  lastValue.set(key, value);
  window.clearTimeout(pending.get(key));
  pending.set(key, window.setTimeout(() => void send(key, value), 100));
}

// When the host code is entered, send what the display has been missing.
window.addEventListener('north-pole-host-code', () => lastValue.forEach((value, key) => pushShow(key, value)));

export function useSyncStatus() {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  useEffect(() => {
    const listener = (event: Event) => setStatus((event as CustomEvent<SyncStatus>).detail);
    window.addEventListener('north-pole-show-sync', listener);
    return () => window.removeEventListener('north-pole-show-sync', listener);
  }, []);
  return status;
}
