import { getHostCode } from '../lib/api';
import { passwords, prices, puzzles, surveys } from './catalog';

export type ShowId = 'idle' | 'price' | 'feud' | 'wheel' | 'deal' | 'password' | 'millionaire';

export type PlayBoard = {
  item?: string;
  settled?: boolean;
  price?: number | null;
  prompt?: string;
  revealed?: number;
  total?: number;
  category?: string;
  called?: string[];
  solved?: boolean;
  offer?: number | null;
  phase?: 'waiting' | 'playing' | 'offer' | 'done';
  prize?: number | null;
  clues?: string[];
};

export type PlayTally = {
  count?: number;
  letters?: Record<string, number>;
  deal?: number;
  no?: number;
};

export type PlayMine = { value: string; correct?: boolean } | null;

export type PlayHost = {
  median?: number | null;
  guesses?: { value: string; count?: number; correct?: boolean }[];
};

export type Playalong = {
  gameId: ShowId;
  round: number;
  epoch: number;
  board: PlayBoard;
  tally: PlayTally;
  mine: PlayMine;
  host?: PlayHost;
};

export type BoardSnap = {
  round: number;
  epoch?: number;
  settled: boolean;
  revealed: number[];
  letters: string[];
  gifts: number[];
  offer: number | null;
  prize: number | null;
  clues?: string[];
};

export const money = (cents: number) => new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: cents % 100 ? 2 : 0,
}).format(cents / 100);

export function buildSnapshot(gameId: string, board: BoardSnap) {
  const round = board.round || 0;
  const epoch = board.epoch || 0;
  if (gameId === 'price') {
    const [item, answer] = prices[round % prices.length];
    return { gameId, round, epoch, secret: null, board: { item, settled: board.settled, price: board.settled ? answer : null } };
  }
  if (gameId === 'feud') {
    const [prompt, answers] = surveys[round % surveys.length];
    return { gameId, round, epoch, secret: null, board: { prompt, revealed: board.revealed.length, total: answers.length, settled: board.settled } };
  }
  if (gameId === 'wheel') {
    const [category] = puzzles[round % puzzles.length];
    return { gameId, round, epoch, secret: null, board: { category, called: board.letters, solved: board.settled } };
  }
  if (gameId === 'deal') {
    const phase = !board.gifts.length ? 'waiting' : board.settled ? 'done' : board.offer !== null ? 'offer' : 'playing';
    return { gameId, round, epoch, secret: null, board: { offer: board.offer, phase, prize: board.settled ? board.prize : null } };
  }
  if (gameId === 'password') {
    return {
      gameId,
      round,
      epoch,
      secret: passwords[round % passwords.length],
      board: { clues: (board.clues || []).slice(-8), settled: board.settled },
    };
  }
  return { gameId, round, epoch, secret: null, board: {} };
}

async function readPlayalong(response: Response): Promise<Playalong> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not reach the audience play-along');
  return body as Playalong;
}

export async function fetchPlayalong(actorKey?: string): Promise<Playalong> {
  const url = actorKey ? '/api/playalong?actor=' + encodeURIComponent(actorKey) : '/api/playalong';
  return readPlayalong(await fetch(url, { cache: 'no-store' }));
}

export async function fetchHostPlayalong(): Promise<Playalong> {
  return readPlayalong(await fetch('/api/playalong', {
    cache: 'no-store',
    headers: { 'x-host-code': getHostCode() },
  }));
}

export async function submitPlayalong(actorKey: string, action: string, value: string) {
  return readPlayalong(await fetch('/api/playalong', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, value, actorKey }),
  }));
}

export function publishSnapshot(gameId: string, board: BoardSnap) {
  const code = getHostCode();
  if (!code) return;
  const body = { ...buildSnapshot(gameId, board), sentAt: Date.now() };
  void fetch('/api/playalong', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-host-code': code },
    body: JSON.stringify(body),
  }).catch(() => undefined);
}

export function publishGame(gameId: string) {
  const code = getHostCode();
  if (!code) return;
  void fetch('/api/playalong', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-host-code': code },
    body: JSON.stringify({ gameId, sentAt: Date.now() }),
  }).catch(() => undefined);
}

export function hostPulse(gameId: string, data: Playalong) {
  if (data.gameId !== gameId) return '';
  const count = data.tally.count || 0;
  if (gameId === 'price') {
    if (!count) return '';
    const median = data.host?.median;
    return count + (count === 1 ? ' audience bid' : ' audience bids') + (median ? ' · median ' + money(median) : '');
  }
  if (gameId === 'feud') {
    const guesses = data.host?.guesses || [];
    if (!guesses.length) return '';
    return 'Audience guesses: ' + guesses.slice(0, 5).map((guess) => guess.value + ' (' + guess.count + ')').join(', ');
  }
  if (gameId === 'wheel') {
    const letters = Object.entries(data.tally.letters || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!letters.length) return '';
    return 'Audience letters: ' + letters.slice(0, 6).map(([letter, votes]) => letter + ' ' + votes).join(' · ');
  }
  if (gameId === 'deal') {
    const deal = data.tally.deal || 0;
    const pass = data.tally.no || 0;
    const total = deal + pass;
    if (!total) return data.board.phase === 'offer' ? 'Audience has not voted on this offer yet' : '';
    return 'Audience: Deal ' + Math.round(deal / total * 100) + '% · No deal ' + Math.round(pass / total * 100) + '%';
  }
  if (gameId === 'password') {
    const guesses = data.host?.guesses || [];
    if (!guesses.length) return '';
    return 'Audience guesses: ' + guesses.slice(0, 6).map((guess) => guess.value + (guess.correct ? ' ✓' : '')).join(', ');
  }
  return '';
}
