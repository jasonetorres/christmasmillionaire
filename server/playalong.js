import { HttpError } from './http.js';
import { query } from './db.js';

const GAMES = ['idle', 'price', 'feud', 'wheel', 'deal', 'password', 'millionaire'];
const ACTIONS = { price: 'bid', feud: 'guess', wheel: 'letter', deal: 'call', password: 'guess' };

function clip(value, max) {
  return String(value || '').trim().slice(0, max);
}

function clampInt(value, min, max, fallback = min) {
  const n = Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function lettersOnly(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z]/g, '');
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
  if (gameId === 'password') {
    const clues = Array.isArray(src.clues)
      ? src.clues.map((clue) => clip(clue, 32)).filter(Boolean).slice(-8)
      : [];
    return { clues, settled: Boolean(src.settled) };
  }
  return {};
}

function cleanSecret(gameId, secret) {
  if (gameId !== 'password') return null;
  const word = clip(secret, 32);
  return /^[a-z]+$/i.test(word) ? word : null;
}

async function getRow() {
  const rows = await query(
    `SELECT game_id, round, epoch, board, secret, sent_at
     FROM show_playalong WHERE id = 1`,
  );
  if (rows[0]) return rows[0];
  await query(
    `INSERT INTO show_playalong (id, game_id) VALUES (1, 'idle')
     ON CONFLICT (id) DO NOTHING`,
  );
  const again = await query(
    `SELECT game_id, round, epoch, board, secret, sent_at
     FROM show_playalong WHERE id = 1`,
  );
  return again[0];
}

function bucketFor(row) {
  const epoch = String(row.epoch || 0);
  if (row.game_id === 'deal') {
    const offer = row.board && Number.isInteger(row.board.offer) ? row.board.offer : 'none';
    return `${epoch}:${offer}`;
  }
  return epoch;
}

function actionFor(row) {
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
    [row.game_id, row.round, bucketFor(row), action],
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
  return { count };
}

async function hostExtras(row, grouped) {
  const action = actionFor(row);
  if (!action) return {};
  if (row.game_id === 'price') {
    const bids = await query(
      `SELECT value FROM playalong_entries
       WHERE game_id = $1 AND round = $2 AND bucket = $3 AND action = 'bid'`,
      [row.game_id, row.round, bucketFor(row)],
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
  if (row.game_id === 'password') {
    const recent = await query(
      `SELECT value FROM playalong_entries
       WHERE game_id = $1 AND round = $2 AND bucket = $3 AND action = 'guess'
       ORDER BY created_at DESC
       LIMIT 12`,
      [row.game_id, row.round, bucketFor(row)],
    );
    const secret = lettersOnly(row.secret);
    return {
      guesses: recent.map((guess) => ({
        value: guess.value,
        correct: Boolean(secret) && lettersOnly(guess.value) === secret,
      })),
    };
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
    [row.game_id, row.round, bucketFor(row), actorKey, action],
  );
  if (!rows[0]) return null;
  const mine = { value: rows[0].value };
  if (row.game_id === 'password' && row.secret) {
    mine.correct = lettersOnly(rows[0].value) === lettersOnly(row.secret);
  }
  return mine;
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
      [gameId, sentAt],
    );
    return getPlayalong();
  }

  const round = clampInt(body.round, 0, 10000);
  const epoch = clampInt(body.epoch, 0, Number.MAX_SAFE_INTEGER);
  const board = cleanBoard(gameId, body.board);
  const secret = cleanSecret(gameId, body.secret);
  await query(
    `UPDATE show_playalong
     SET game_id = $1, round = $2, epoch = $3, board = $4::jsonb, secret = $5,
         sent_at = $6, updated_at = now()
     WHERE id = 1 AND sent_at <= $6`,
    [gameId, round, epoch, JSON.stringify(board), secret, sentAt],
  );
  await query(
    `DELETE FROM playalong_entries
     WHERE game_id = $1 AND split_part(bucket, ':', 1) <> $2`,
    [gameId, String(epoch)],
  );
  return getPlayalong();
}

function cleanPlay(row, action, value) {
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
  const guess = clip(value, 32);
  if (!/^[a-z]{2,32}$/i.test(guess)) throw new HttpError(400, 'Guess one word, letters only');
  return guess;
}

export async function audienceAction(body) {
  assertActor(body.actorKey);
  const row = await getRow();
  const value = cleanPlay(row, body.action, body.value);
  const action = actionFor(row);
  const bucket = bucketFor(row);
  const existing = await query(
    `SELECT created_at FROM playalong_entries
     WHERE game_id = $1 AND round = $2 AND bucket = $3 AND actor_key = $4 AND action = $5`,
    [row.game_id, row.round, bucket, body.actorKey, action],
  );
  if (existing[0] && Date.now() - new Date(existing[0].created_at).getTime() < 800) {
    throw new HttpError(429, 'Give it a second before changing that');
  }
  await query(
    `INSERT INTO playalong_entries (game_id, round, bucket, actor_key, action, value)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (game_id, round, bucket, actor_key, action)
     DO UPDATE SET value = EXCLUDED.value, created_at = now()`,
    [row.game_id, row.round, bucket, body.actorKey, action, value],
  );
  return getPlayalong({ actorKey: body.actorKey });
}
