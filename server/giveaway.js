import { HttpError } from './http.js';

// Entries, official rules and winners live on the stream site. Game Night reads
// its public draw feed and asks it to draw, so there is only one list of entrants.
const DEFAULT_SITE = 'https://jetdemo-xmas-stream-jetbrain.unkey.app';
const SLUG = /^[a-z0-9-]{1,60}$/;
const ACTIONS = { show: '/admin/giveaways/show', open: '/admin/giveaways/open', close: '/admin/giveaways/close', clear: '/admin/giveaways/clear-entries' };

const siteUrl = (path) => new URL(path, process.env.GIVEAWAY_SITE_URL || DEFAULT_SITE).toString();

async function siteFetch(path, options = {}) {
  try {
    return await fetch(siteUrl(path), { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(8000), ...options });
  } catch {
    throw new HttpError(502, 'The giveaway site did not answer. Try again.');
  }
}

async function siteJson(path, options) {
  const response = await siteFetch(path, options);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new HttpError(502, 'The giveaway site did not answer. Try again.');
  return body;
}

const strings = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item) : []);

function drawing(row) {
  return {
    id: Number(row.id) || 0,
    slug: String(row.slug || ''),
    title: String(row.title || ''),
    prize: String(row.prize || ''),
    sponsor: String(row.sponsor || ''),
    kind: row.kind === 'practice' ? 'practice' : 'normal',
    status: String(row.status || ''),
    accepting: row.accepting === true,
    count: Number(row.count) || 0,
    winners: strings(row.winners),
    winnersCount: Number(row.winnersCount) || 1,
  };
}

// Only random drawings come across. A scripted round has its winner typed in
// ahead of time, so it must not run next to a live entry list.
const isRandom = (row) => Boolean(row?.slug) && row.kind !== 'scripted';

export async function getGiveaway() {
  const [live, board] = await Promise.all([
    siteJson('/api/giveaways/live'),
    siteJson('/api/giveaways/board').catch(() => ({ giveaways: [] })),
  ]);
  const current = live.active && isRandom(live) ? {
    ...drawing(live),
    names: strings(live.names).slice(-60),
    credit: live.sponsorCredit?.logo ? {
      name: String(live.sponsorCredit.name || ''),
      logo: siteUrl(String(live.sponsorCredit.logo)),
      ink: Boolean(live.sponsorCredit.ink),
    } : null,
  } : null;
  // Phones get a sign-up form for the activated drawing and nothing else.
  const row = current?.accepting
    ? (Array.isArray(board.giveaways) ? board.giveaways : []).find((item) => item.slug === current.slug)
    : null;
  const signup = row?.formToken ? {
    token: String(row.formToken),
    postUrl: siteUrl('/api/giveaways/' + current.slug + '/enter'),
    pageUrl: siteUrl('/enter/' + current.slug),
    rulesUrl: siteUrl('/rules'),
  } : null;
  return { current, signup };
}

async function signIn(code) {
  if (!code) throw new HttpError(428, 'Enter the stream site admin code to run the drawing.');
  const response = await siteFetch('/admin/login', { method: 'POST', body: new URLSearchParams({ code }) });
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith('stream_session='));
  if (!cookie) {
    const reason = new URL(response.headers.get('location') || '/', siteUrl('/')).searchParams.get('error');
    throw new HttpError(428, reason || 'The stream site did not accept that admin code.');
  }
  return { cookie: cookie.split(';')[0] };
}

async function overview(headers) {
  const body = await siteJson('/api/giveaways/overview', { headers });
  return (body.giveaways || []).filter(isRandom).map(drawing);
}

export async function runGiveaway({ action, slug }, providedCode) {
  const headers = await signIn(process.env.GIVEAWAY_ADMIN_CODE || providedCode);
  if (action === 'list') return { drawings: await overview(headers) };

  if (!SLUG.test(String(slug || ''))) throw new HttpError(400, 'Choose a drawing first.');
  const before = (await overview(headers)).find((row) => row.slug === slug);
  if (!before) throw new HttpError(404, 'That drawing is not available here.');

  if (action === 'draw' || action === 'redraw') {
    const response = await siteFetch('/draw/' + slug, {
      method: 'POST',
      headers,
      body: new URLSearchParams(action === 'redraw' ? { redraw: 'yes' } : {}),
    });
    const page = await response.text();
    const problem = page.match(/id="controls"[^>]*>\s*<p class="banner">([^<]*)</);
    if (problem) throw new HttpError(409, problem[1]);
    if (!response.ok) throw new HttpError(502, 'The drawing did not go through. Check the winner before you try again.');
  } else if (Object.hasOwn(ACTIONS, action)) {
    const response = await siteFetch(ACTIONS[action], {
      method: 'POST',
      headers,
      body: new URLSearchParams({ id: String(before.id), confirm: 'yes' }),
    });
    const problem = new URL(response.headers.get('location') || '/', siteUrl('/')).searchParams.get('error');
    if (problem) throw new HttpError(409, problem);
    if (response.status >= 400) throw new HttpError(502, 'The giveaway site did not save that. Try again.');
  } else {
    throw new HttpError(400, 'Unknown giveaway action');
  }
  return { drawings: await overview(headers) };
}
