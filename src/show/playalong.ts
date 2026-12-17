import { getHostCode } from '../lib/api';
import { prices, puzzles, sleighPrompts, surveys } from './catalog';

export type ShowId = 'idle' | 'price' | 'feud' | 'wheel' | 'deal' | 'sleigh' | 'millionaire';

/** ready: prompt only. write: ideas come in. vote: one answer at a time, Sleigh (hot) or Nay (not). final: the guest decides. */
export type SleighPhase = 'ready' | 'write' | 'vote' | 'final' | 'won';
export type SleighIdea = { text: string; name: string };
export type SleighBoard = {
  phase: SleighPhase;
  ballot: SleighIdea[];
  /** The answer on screen during the vote. */
  current: number;
  /** Percent Sleigh for each answer, set when the vote ends. */
  heat: number[];
  finalists: number[];
  winner: number | null;
  endsAt: number | null;
};
export const freshSleigh = (): SleighBoard => ({ phase: 'ready', ballot: [], current: 0, heat: [], finalists: [], winner: null, endsAt: null });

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
  phase?: 'waiting' | 'playing' | 'offer' | 'done' | SleighPhase;
  prize?: number | null;
  ballot?: SleighIdea[];
  current?: number;
  heat?: number[];
  finalists?: number[];
  winner?: number | null;
};

export type PlayTally = {
  count?: number;
  letters?: Record<string, number>;
  deal?: number;
  no?: number;
  hot?: number;
};

export type PlayMine = { value: string } | null;

export type PlayHost = {
  median?: number | null;
  guesses?: { value: string; count?: number }[];
  ideas?: (SleighIdea & { skip: boolean })[];
  ratings?: { hot: number; not: number }[];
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
  sleigh?: SleighBoard;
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
    return { gameId, round, epoch, board: { item, settled: board.settled, price: board.settled ? answer : null } };
  }
  if (gameId === 'feud') {
    const [prompt, answers] = surveys[round % surveys.length];
    return { gameId, round, epoch, board: { prompt, revealed: board.revealed.length, total: answers.length, settled: board.settled } };
  }
  if (gameId === 'wheel') {
    const [category] = puzzles[round % puzzles.length];
    return { gameId, round, epoch, board: { category, called: board.letters, solved: board.settled } };
  }
  if (gameId === 'deal') {
    const phase = !board.gifts.length ? 'waiting' : board.settled ? 'done' : board.offer !== null ? 'offer' : 'playing';
    return { gameId, round, epoch, board: { offer: board.offer, phase, prize: board.settled ? board.prize : null } };
  }
  if (gameId === 'sleigh') {
    const { phase, ballot, current, heat, finalists, winner } = board.sleigh ?? freshSleigh();
    const won = phase === 'won';
    // Names stay off the phones until the guest has picked, and answers until their turn.
    return { gameId, round, epoch, board: {
      prompt: sleighPrompts[round % sleighPrompts.length], phase, current, heat, finalists, winner,
      ballot: phase === 'ready' || phase === 'write' ? [] : ballot.map(({ text, name }, index) => ({ text: phase === 'vote' && index > current ? '' : text, name: won ? name : '' })),
    } };
  }
  return { gameId, round, epoch, board: {} };
}

/** Changes whenever a viewer's earlier answer stops applying. */
export const playKey = (data: Playalong) => [data.gameId, data.round, data.epoch, data.board.offer ?? '', data.gameId === 'sleigh' ? `${data.board.phase}${data.board.phase === 'vote' ? data.board.current : ''}` : ''].join(':');

async function readPlayalong(response: Response): Promise<Playalong> {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not reach the audience play-along');
  return body as Playalong;
}

export async function fetchPlayalong(actorKey?: string): Promise<Playalong> {
  // Without a viewer key every phone gets the same cached copy, so a crowd does not flood the database.
  return readPlayalong(await fetch(actorKey ? '/api/playalong?actor=' + encodeURIComponent(actorKey) : '/api/playalong'));
}

export async function fetchHostPlayalong(): Promise<Playalong> {
  return readPlayalong(await fetch('/api/playalong?host=1', {
    cache: 'no-store',
    headers: { 'x-host-code': getHostCode() },
  }));
}

export async function submitPlayalong(actorKey: string, action: string, value: string, name = '') {
  return readPlayalong(await fetch('/api/playalong', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, value, name, actorKey }),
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
  return '';
}
