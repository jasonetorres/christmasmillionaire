import { useEffect, useState } from 'react';
import { getHostCode } from '../lib/api';

export type Drawing = {
  id: number;
  slug: string;
  title: string;
  prize: string;
  sponsor: string;
  kind: 'normal' | 'practice';
  status: string;
  accepting: boolean;
  count: number;
  winners: string[];
  winnersCount: number;
};

export type LiveDrawing = Drawing & {
  names: string[];
  credit: { name: string; logo: string; ink: boolean } | null;
};

export type GiveawayFeed = {
  current: LiveDrawing | null;
  open: { slug: string; title: string; kind: string; count: number; enterUrl: string }[];
  rulesUrl: string;
};

export type GiveawayAction = 'list' | 'show' | 'open' | 'close' | 'draw' | 'redraw';

const CODE_KEY = 'north-pole-giveaway-code';
export const getGiveawayCode = () => sessionStorage.getItem(CODE_KEY) || '';
export const setGiveawayCode = (code: string) => (code ? sessionStorage.setItem(CODE_KEY, code) : sessionStorage.removeItem(CODE_KEY));

export function useGiveaway(everyMs: number) {
  const [feed, setFeed] = useState<GiveawayFeed | null>(null);
  useEffect(() => {
    let mounted = true;
    let timer = 0;
    const load = async () => {
      try {
        const response = await fetch('/api/giveaway');
        if (response.ok && mounted) setFeed(await response.json() as GiveawayFeed);
      } catch { /* keep the last drawing on screen and try again */ }
      if (mounted) timer = window.setTimeout(load, everyMs);
    };
    void load();
    return () => { mounted = false; window.clearTimeout(timer); };
  }, [everyMs]);
  return feed;
}

export async function giveawayAction(action: GiveawayAction, slug = ''): Promise<Drawing[]> {
  const response = await fetch('/api/giveaway', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-host-code': getHostCode(), 'x-giveaway-code': encodeURIComponent(getGiveawayCode()) },
    body: JSON.stringify({ action, slug }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'The giveaway did not respond') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return body.drawings as Drawing[];
}
