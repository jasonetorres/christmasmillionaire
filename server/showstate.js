import { query } from './db.js';
import { HttpError } from './http.js';

// What the stream display shows: the screen the host picked and every game board.
// The display reads this from any browser, so it no longer has to share one with the host panel.
// Nothing here is secret: the questions and answers already ship in the page's code.
const KEY = /^(room|board:[a-z]{2,20}|callcmd|callstatus)$/;
/** The display reports the Santa call's status without the host code. It only says how the call is going. */
export const PUBLIC_KEYS = new Set(['callstatus']);
let ready;

function ensureTable() {
  ready ??= query(`CREATE TABLE IF NOT EXISTS show_state (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    sent_at bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`).catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}

export async function readShow() {
  await ensureTable();
  const rows = await query('SELECT key, value FROM show_state');
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export async function writeShow({ key, value, sentAt }) {
  if (typeof key !== 'string' || !KEY.test(key)) throw new HttpError(400, 'Unknown show key');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Show state must be an object');
  const text = JSON.stringify(value);
  if (text.length > 100000) throw new HttpError(413, 'Show state is too large');
  const at = Number.isSafeInteger(sentAt) ? sentAt : Date.now();
  await ensureTable();
  // A slow request that arrives late must not undo a newer change.
  await query(
    `INSERT INTO show_state (key, value, sent_at, updated_at) VALUES ($1, $2::jsonb, $3, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, sent_at = EXCLUDED.sent_at, updated_at = now()
     WHERE show_state.sent_at <= EXCLUDED.sent_at`,
    [key, text, at],
  );
  return { ok: true };
}
