import { HttpError } from './http.js';
import { query } from './db.js';

const GAMES = ['idle', 'price', 'feud', 'wheel', 'deal', 'sleigh', 'millionaire'];
const ACTIONS = { price: 'bid', feud: 'guess', wheel: 'letter', deal: 'call' };
const SLEIGH_ACTIONS = { write: 'idea', vote: 'vote' };
// The live table only allows the game ids it was created with. Sleigh What?
// replaced North Pole Password, so it is stored under that id.
const storedId = (gameId) => (gameId === 'sleigh' ? 'password' : gameId);
const publicId = (gameId) => (gameId === 'password' ? 'sleigh' : gameId);
const MAX_BALLOT = 8;
// Skipped when the host deals at random. The host can still add one by hand.
const SKIP_WORDS = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'cunt', 'piss',
  'nigger', 'nigga', 'faggot', 'retard', 'slut', 'whore',
];
const IDEA_SPLIT = '\u001f';

function clip(value, max) {
  return String(value || '').trim().slice(0, max);
}

function clampInt(value, min, max, fallback = min) {
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanBoard(gameId, board) {
  const src = board && typeof board === 'object' ? board : {};
  if (gameId === 'price') {
    const settled = Boolean(src.settled);
    const price = Number(src.price);
    return {
      item: clip(src.item, 80),
      settled,
      price: settled && Number.isInteger(price) ? price : null,
    };
  }
  if (gameId === 'feud') {
    return {
      prompt: clip(src.prompt, 180),
      revealed: clampInt(src.revealed, 0, 8),
      total: clampInt(src.total, 0, 8),
      settled: Boolean(src.settled),
    };
  }
  if (gameId === 'wheel') {
    const called = Array.isArray(src.called)
      ? [...new Set(src.called.map((letter) => String(letter || '').toUpperCase()).filter((letter) => /^[A-Z]$/.test(letter)))].slice(0, 26)
      : [];
    return { category: clip(src.category, 80), called, solved: Boolean(src.solved) };
  }
  if (gameId === 'deal') {
    const offer = Number(src.offer);
    const phase = ['waiting', 'playing', 'offer', 'done'].includes(src.phase) ? src.phase : 'waiting';
    const prize = Number(src.prize);
    return {
      offer: Number.isInteger(offer) ? offer : null,
      phase,
      prize: phase === 'done' && Number.isInteger(prize) ? prize : null,
    };
  }
  if (gameId === 'sleigh') {
    const phase = ['ready', 'write', 'vote', 'final', 'won'].includes(src.phase) ? src.phase : 'ready';
    const ballot = (Array.isArray(src.ballot) ? src.ballot : []).slice(0, MAX_BALLOT)
      .map((idea) => ({ text: cleanLine(idea?.text, 80), name: cleanLine(idea?.name, 24) }));
    const onBallot = (index) => Number.isInteger(index) && index >= 0 && index < ballot.length;
    return {
      prompt: clip(src.prompt, 180),
      phase,
      ballot,
      current: clampInt(src.current, 0, MAX_BALLOT - 1),
      heat: (Array.isArray(src.heat) ? src.heat : []).slice(0, MAX_BALLOT).map((percent) => clampInt(percent, 0, 100)),
      finalists: (Array.isArray(src.finalists) ? src.finalists : []).filter(onBallot).slice(0, 2),
      winner: onBallot(src.winner) ? src.winner : null,
    };
  }
  return {};
}

/** One plain line: no control or direction characters, and no stacked accents. */
function cleanLine(value, max) {
  return clip(String(value || '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (char) => (char === '\u200d' ? char : ' '))
    .replace(/\p{M}{3,}/gu, '')
    .replace(/\s+/g, ' '), max);
}

async function getRow() {
  const rows = await query(
    `SELECT game_id, round, epoch, board, sent_at
     FROM show_playalong WHERE id = 1`,
  );
  if (rows[0]) return { ...rows[0], game_id: publicId(rows[0].game_id) };
  await query(
    `INSERT INTO show_playalong (id, game_id) VALUES (1, 'idle')
     ON CONFLICT (id) DO NOTHING`,
  );
  const again = await query(
    `SELECT game_id, round, epoch, board, sent_at
     FROM show_playalong WHERE id = 1`,
  );
  return again[0] && { ...again[0], game_id: publicId(again[0].game_id) };
}

function bucketFor(row) {
  const epoch = String(row.epoch || 0);
  if (row.game_id === 'sleigh' && row.board?.phase === 'vote') return `${epoch}:${row.board.current || 0}`;
  if (row.game_id === 'deal') {
    const offer = row.board && Number.isInteger(row.board.offer) ? row.board.offer : 'none';
    return `${epoch}:${offer}`;
  }
  return epoch;
}

function actionFor(row) {
  if (row.game_id === 'sleigh') return SLEIGH_ACTIONS[row.board?.phase] || null;
  return ACTIONS[row.game_id] || null;
}

async function counts(row, action) {
  if (!action) return [];
  return query(
    `SELECT min(value) AS value, count(*)::int AS count
     FROM playalong_entries
     WHERE game_id = $1 AND round = $2 AND bucket = $3 AND action = $4
     GROUP BY lower(value)
     ORDER BY count DESC, min(value) ASC`,
    [storedId(row.game_id), row.round, bucketFor(row), action],
  );
}

function publicTally(gameId, rows) {
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  if (gameId === 'wheel') {
    const letters = {};
    for (const row of rows) letters[row.value] = row.count;
    return { count, letters };
  }
  if (gameId === 'deal') {
    const tally = { count, deal: 0, no: 0 };
    for (const row of rows) {
      if (row.value === 'deal' || row.value === 'no') tally[row.value] = row.count;
    }
    return tally;
  }
  if (gameId === 'sleigh') return { count, hot: rows.find((row) => row.value === 'hot')?.count || 0 };
  return { count };
}

function shouldSkip(text) {
  if (/https?:|www\.|\.(com|net|org|io|gg|ly)\b|\S@\S/i.test(text)) return true;
  const plain = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[013457@$!]/g, (char) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' })[char]);
  return SKIP_WORDS.some((word) => new RegExp(`\\b${word}`).test(plain));
}

async function sleighExtras(row) {
  if (row.board?.phase === 'vote') {
    const ratings = (row.board.ballot || []).map(() => ({ hot: 0, not: 0 }));
    const rows = await query(
      `SELECT split_part(bucket, ':', 2) AS idea, value, count(*)::int AS count
       FROM playalong_entries
       WHERE game_id = $1 AND round = $2 AND split_part(bucket, ':', 1) = $3 AND action = 'vote'
       GROUP BY 1, 2`,
      [storedId(row.game_id), row.round, String(row.epoch || 0)],
    );
    for (const { idea, value, count } of rows) if (ratings[Number(idea)]) ratings[Number(idea)][value] = count;
    return { ratings };
  }
  if (row.board?.phase !== 'write') return {};
  const rows = await query(
    `SELECT value FROM playalong_entries
     WHERE game_id = $1 AND round = $2 AND bucket = $3 AND action = 'idea'
     ORDER BY created_at DESC
     LIMIT 500`,
    [storedId(row.game_id), row.round, bucketFor(row)],
  );
  return { ideas: rows.map(({ value }) => {
    const [text, name = ''] = value.split(IDEA_SPLIT);
    return { text, name, skip: shouldSkip(text + ' ' + name) };
  }) };
}

async function hostExtras(row, grouped) {
  if (row.game_id === 'sleigh') return sleighExtras(row);
  const action = actionFor(row);
  if (!action) return {};
  if (row.game_id === 'price') {
    const bids = await query(
      `SELECT value FROM playalong_entries
       WHERE game_id = $1 AND round = $2 AND bucket = $3 AND action = 'bid'`,
      [storedId(row.game_id), row.round, bucketFor(row)],
    );
    const amounts = bids.map((bid) => Number(bid.value)).filter((amount) => Number.isInteger(amount)).sort((a, b) => a - b);
    if (!amounts.length) return { median: null };
    const mid = Math.floor(amounts.length / 2);
    const median = amounts.length % 2 ? amounts[mid] : Math.round((amounts[mid - 1] + amounts[mid]) / 2);
    return { median };
  }
  if (row.game_id === 'feud') {
    return { guesses: grouped.slice(0, 8).map((guess) => ({ value: guess.value, count: guess.count })) };
  }
  return {};
}

async function mineFor(row, actorKey) {
  const action = actionFor(row);
  if (!action || !actorKey) return null;
  const rows = await query(
    `SELECT value FROM playalong_entries
     WHERE game_id = $1 AND round = $2 AND bucket = $3 AND actor_key = $4 AND action = $5
     LIMIT 1`,
    [storedId(row.game_id), row.round, bucketFor(row), actorKey, action],
  );
  if (!rows[0]) return null;
  return { value: rows[0].value.split(IDEA_SPLIT)[0] };
}

function assertActor(actorKey) {
  if (typeof actorKey !== 'string' || !/^[a-zA-Z0-9-]{12,80}$/.test(actorKey)) {
    throw new HttpError(400, 'A valid session is required');
  }
}

export async function getPlayalong({ actorKey, host = false } = {}) {
  const row = await getRow();
  if (!row) return { gameId: 'idle', round: 0, epoch: 0, board: {}, tally: { count: 0 }, mine: null };
  const grouped = await counts(row, actionFor(row));
  const payload = {
    gameId: row.game_id,
    round: row.round,
    epoch: Number(row.epoch) || 0,
    board: row.board || {},
    tally: publicTally(row.game_id, grouped),
    mine: await mineFor(row, actorKey),
  };
  if (host) payload.host = await hostExtras(row, grouped);
  return payload;
}

export async function hostUpdate(body) {
  const gameId = body.gameId;
  if (!GAMES.includes(gameId)) throw new HttpError(400, 'Unknown game');
  const sentAt = Number(body.sentAt);
  if (!Number.isSafeInteger(sentAt)) throw new HttpError(400, 'Missing update time');

  const current = await getRow();
  if (current && sentAt < Number(current.sent_at)) return getPlayalong();

  if (body.board === undefined) {
    await query(
      `UPDATE show_playalong
       SET game_id = $1, sent_at = $2, updated_at = now()
       WHERE id = 1 AND sent_at <= $2`,
      [storedId(gameId), sentAt],
    );
    return getPlayalong();
  }

  const round = clampInt(body.round, 0, 10000);
  const epoch = clampInt(body.epoch, 0, Number.MAX_SAFE_INTEGER);
  const board = cleanBoard(gameId, body.board);
  await query(
    `UPDATE show_playalong
     SET game_id = $1, round = $2, epoch = $3, board = $4::jsonb, secret = NULL,
         sent_at = $5, updated_at = now()
     WHERE id = 1 AND sent_at <= $5`,
    [storedId(gameId), round, epoch, JSON.stringify(board), sentAt],
  );
  await query(
    `DELETE FROM playalong_entries
     WHERE game_id = $1 AND split_part(bucket, ':', 1) <> $2`,
    [storedId(gameId), String(epoch)],
  );
  return getPlayalong();
}

function cleanPlay(row, action, value, name) {
  const expected = actionFor(row);
  if (!expected) throw new HttpError(409, 'This segment is not taking audience play');
  if (action !== expected) throw new HttpError(400, 'That action does not match this game');
  const board = row.board || {};
  if (row.game_id === 'price') {
    if (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > 10000000) {
      throw new HttpError(400, 'Enter a price up to $100,000');
    }
    return String(value);
  }
  if (row.game_id === 'feud') {
    const guess = clip(value, 40).replace(/\s+/g, ' ');
    if (!/^[a-z][a-z '\-]{1,39}$/i.test(guess)) throw new HttpError(400, 'Use a short answer, letters only');
    return guess;
  }
  if (row.game_id === 'wheel') {
    const letter = String(value || '').toUpperCase();
    if (!/^[A-Z]$/.test(letter)) throw new HttpError(400, 'Pick one letter');
    if ((board.called || []).includes(letter)) throw new HttpError(409, 'That letter was already called');
    return letter;
  }
  if (row.game_id === 'deal') {
    if (board.phase !== 'offer' || !Number.isInteger(board.offer)) {
      throw new HttpError(409, 'The banker has not made an offer');
    }
    if (value !== 'deal' && value !== 'no') throw new HttpError(400, 'Choose deal or no deal');
    return value;
  }
  if (action === 'idea') {
    const text = cleanLine(value, 80);
    if (text.length < 2) throw new HttpError(400, 'Write something first');
    return text + IDEA_SPLIT + cleanLine(name, 24);
  }
  // The phone names the answer it was showing, so a late tap cannot land on the next one.
  const [idea, rating] = String(value).split(':');
  if (!['hot', 'not'].includes(rating)) throw new HttpError(400, 'Choose Sleigh or Nay');
  if (Number(idea) !== board.current) throw new HttpError(409, 'That one’s done. Here comes the next.');
  return rating;
}

export async function audienceAction(body) {
  assertActor(body.actorKey);
  const row = await getRow();
  const value = cleanPlay(row, body.action, body.value, body.name);
  const action = actionFor(row);
  const bucket = bucketFor(row);
  const existing = await query(
    `SELECT created_at FROM playalong_entries
     WHERE game_id = $1 AND round = $2 AND bucket = $3 AND actor_key = $4 AND action = $5`,
    [storedId(row.game_id), row.round, bucket, body.actorKey, action],
  );
  if (existing[0] && Date.now() - new Date(existing[0].created_at).getTime() < 800) {
    throw new HttpError(429, 'Give it a second before changing that');
  }
  await query(
    `INSERT INTO playalong_entries (game_id, round, bucket, actor_key, action, value)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (game_id, round, bucket, actor_key, action)
     DO UPDATE SET value = EXCLUDED.value, created_at = now()`,
    [storedId(row.game_id), row.round, bucket, body.actorKey, action, value],
  );
  return getPlayalong({ actorKey: body.actorKey });
}
