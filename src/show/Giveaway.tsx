import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getHostCode, setHostCode } from '../lib/api';
import { BroadcastFrame } from './BroadcastFrame';
import { WheelBroadcastAudio } from './WheelBroadcastAudio';
import { Drawing, giveawayAction, GiveawayAction, GiveawayFeed, LiveDrawing, setGiveawayCode, useGiveaway } from './giveaway';
import './giveaway.css';

const SPIN_MS = 6500; // the length of wheel-spin.mp3
const ROW = 76;
const entries = (count: number) => count + (count === 1 ? ' entry' : ' entries');

export default function GiveawayRoute() {
  const [params] = useSearchParams();
  return params.has('display') ? <GiveawayDisplay /> : <GiveawayHost />;
}

/** Enough shuffled names to scroll past, with the winner two rows from the end. */
function buildReel(names: string[], winner: string) {
  const pool = names.filter(name => name !== winner);
  const others = pool.length ? pool : ['✦'];
  const reel: string[] = [];
  while (reel.length < 48) reel.push(...[...others].sort(() => Math.random() - 0.5));
  reel.length = 48;
  return [...reel, winner, others[0], others[others.length - 1]];
}

function GiveawayDisplay() {
  const feed = useGiveaway(1500);
  const current = feed?.current ?? null;
  return <BroadcastFrame game="giveaway" title="Giveaway" detail={current?.kind === 'practice' ? 'Practice round' : 'Live drawing'}>
    <section className="broadcast-board">
      {current
        ? <DrawingBoard key={current.slug} drawing={current} />
        : <><div className="broadcast-star" aria-hidden="true">🎁</div><h2>Giveaway coming up</h2><p>Stay tuned.</p></>}
    </section>
    <p className="broadcast-status" role="status">{!current ? 'Waiting for the next drawing.'
      : current.kind === 'scripted' ? 'Live drawing'
      : current.accepting ? 'Scan to enter · Must be present to win · ' + entries(current.count)
        : entries(current.count) + ' · Entries are closed'}</p>
  </BroadcastFrame>;
}

function DrawingBoard({ drawing }: { drawing: LiveDrawing }) {
  const { names, winners, winnersCount, credit } = drawing;
  const [shown, setShown] = useState(winners);
  const [reel, setReel] = useState<string[] | null>(null);
  const [cursor, setCursor] = useState(0);
  const [spins, setSpins] = useState(0);
  const [landings, setLandings] = useState<string[]>([]);
  const [logoFailed, setLogoFailed] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const latestKey = winners.join('\n');
  const shownKey = shown.join('\n');

  useEffect(() => {
    if (reel || latestKey === shownKey) return;
    const winner = winners[winners.length - 1];
    // Fewer winners than before means the drawing was reset, so there is nothing to spin to.
    if (!winner || winners.length < shown.length) { setShown(winners); return; }
    setReel(buildReel(names, winner));
    setSpins(value => value + 1);
  }, [latestKey, shownKey, reel, names, winners, shown.length]);

  useEffect(() => {
    if (!reel || !strip.current) return undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const distance = (reel.length - 5) * ROW;
    const spin = strip.current.animate(
      [{ transform: 'translateY(0)' }, { transform: `translateY(${-distance}px)` }],
      { duration: reduced ? 1 : SPIN_MS, easing: 'cubic-bezier(.12,.65,.17,1)', fill: 'forwards' },
    );
    spin.onfinish = () => {
      setShown(winners);
      setReel(null);
      setLandings(value => [...value, 'win' + value.length]);
    };
    return () => { spin.onfinish = null; spin.cancel(); };
    // The winner is fixed when the reel is built, so later polls must not restart the spin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reel]);

  useEffect(() => {
    const timer = window.setInterval(() => setCursor(value => value + 1), 1600);
    return () => window.clearInterval(timer);
  }, []);

  const winner = shown[shown.length - 1];
  const idle = names.length ? Array.from({ length: 5 }, (_, i) => (names.length > 4 || i === 2 ? names[(cursor + i) % names.length] : '')) : [];

  return <>
    <h2 className="giveaway-title">{drawing.title}</h2>
    {credit && !logoFailed && <p className="giveaway-credit"><span>Presented by</span><img className={credit.ink ? 'is-ink' : ''} src={credit.logo} alt={credit.name} onError={() => setLogoFailed(true)} /></p>}
    {winner && !reel ? <div className="giveaway-winner" data-giveaway-winner={winner}>
      {landings.length > 0 && <Confetti />}
      <p>{winnersCount > 1 ? 'Winner ' + shown.length + ' of ' + winnersCount : 'Winner!'}</p>
      <strong>{winner}</strong>
      {drawing.kind !== 'scripted' && <b>Reply in chat within 5 minutes to claim it</b>}
      {shown.length > 1 && <small>Also won: {shown.slice(0, -1).join(' · ')}</small>}
    </div> : <div className={'giveaway-reel' + (reel ? ' is-spinning' : '')} style={{ height: ROW * 5 }}>
      <div className="giveaway-marker" aria-hidden="true" />
      <div ref={strip} className="giveaway-strip">
        {reel ? reel.map((name, i) => <div key={i}>{name}</div>)
          : idle.length ? idle.map((name, i) => <div key={i} className={i === 2 ? 'is-center' : ''}>{name}</div>)
            : <div className="giveaway-empty" style={{ height: ROW * 5 }}>{drawing.accepting ? 'Scan to be the first one in' : 'No entries yet'}</div>}
      </div>
    </div>}
    <WheelBroadcastAudio rotation={spins} letters={landings} phrase={landings.join(' ')} />
  </>;
}

const CONFETTI = ['#fbd475', '#bd373b', '#1f8a45', '#8fd3f0'];
export function Confetti() {
  const [bits] = useState(() => Array.from({ length: 60 }, (_, i) => ({
    left: Math.random() * 100 + '%',
    backgroundColor: CONFETTI[i % CONFETTI.length],
    animationDuration: 2.4 + Math.random() * 2.4 + 's',
    animationDelay: Math.random() * 0.5 + 's',
  })));
  return <div className="giveaway-confetti" aria-hidden="true">{bits.map((style, i) => <i key={i} style={style} />)}</div>;
}

function stateOf(drawing: Drawing, liveSlug?: string) {
  if (drawing.winners.length >= drawing.winnersCount) return 'Drawn';
  if (drawing.kind === 'scripted') return drawing.slug === liveSlug ? 'Scripted, on the stream display' : 'Scripted, no sign-ups';
  if (drawing.accepting) return drawing.slug === liveSlug ? 'Active on phones' : 'Open on the stream site, hidden here';
  return drawing.status === 'draft' ? 'Ready, hidden' : 'Sign-ups closed';
}

function GiveawayHost() {
  const [drawings, setDrawings] = useState<Drawing[] | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [needsHost, setNeedsHost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState('');
  const [entry, setEntry] = useState('');
  const locked = useRef(false);
  const feed = useGiveaway(2500);
  const live = feed?.current ?? null;

  const run = useCallback(async (action: GiveawayAction, slug = '') => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    if (slug) setSelected(slug);
    setNotice(action === 'draw' || action === 'redraw' ? 'Drawing…' : '');
    try {
      const rows = await giveawayAction(action, slug);
      setDrawings(rows);
      setNeedsCode(false);
      setNeedsHost(false);
      const row = rows.find(item => item.slug === slug);
      if (action === 'draw' || action === 'redraw') setNotice('The stream display is spinning to ' + (row?.winners[row.winners.length - 1] || 'the winner') + ' now. Wait for it to land before you say the name. If they don’t reply in chat within 5 minutes, hit Redraw.');
      if (action === 'show') setNotice('That drawing is on the stream display.');
      if (action === 'open') setNotice('Active. The sign-up is on viewers’ phones now.');
      if (action === 'close') setNotice('Sign-ups are closed. Draw when you’re ready.');
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (status === 401) setNeedsHost(true);
      if (status === 428) {
        setGiveawayCode('');
        setNeedsCode(true);
      }
      setNotice(error instanceof Error ? error.message : 'That did not go through.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (getHostCode()) void run('list');
    else setNeedsHost(true);
  }, [run]);

  function saveCode(event: FormEvent) {
    event.preventDefault();
    if (!entry.trim()) return;
    if (needsHost) setHostCode(entry.trim());
    else setGiveawayCode(entry.trim());
    setEntry('');
    void run('list');
  }

  const slug = selected || (live?.accepting ? live.slug : '') || drawings?.find(item => item.status === 'draft')?.slug || drawings?.[0]?.slug || '';
  const row = drawings?.find(item => item.slug === slug) ?? null;
  const count = live?.slug === slug ? live.count : row?.count ?? 0;
  const onScreen = Boolean(row && live?.slug === row.slug);
  const active = Boolean(row?.accepting && onScreen);
  const done = Boolean(row && row.winners.length >= row.winnersCount);

  return <main className="np-layout giveaway-host">
    <h1 className="giveaway-host-title">🎁 Giveaway</h1>
    <section className="np-panel np-board">
      {needsHost || needsCode ? <form className="np-actions" onSubmit={saveCode}>
        <label>{needsHost ? 'Stream host code' : 'Stream site admin code'} <input type="password" autoComplete="off" required value={entry} onChange={event => setEntry(event.target.value)} /></label>
        <button className="np-button" disabled={busy}>Unlock</button>
      </form> : !drawings ? <>
        <p>{busy ? 'Loading drawings…' : 'The drawings did not load.'}</p>
        {!busy && <button type="button" className="np-button" onClick={() => void run('list')}>Try again</button>}
      </> : <>
        <label className="giveaway-pick">Drawing
          <select value={slug} disabled={busy} onChange={event => { setSelected(event.target.value); setNotice(''); }}>
            {drawings.map(item => <option key={item.slug} value={item.slug}>{item.title}{item.kind === 'practice' ? ' (practice)' : ''} · {stateOf(item, live?.slug)}</option>)}
          </select>
        </label>
        {row && <>
          <p className="np-label">{row.kind === 'scripted' ? '' : entries(count) + ' · '}{stateOf(row, live?.slug)}</p>
          {row.kind === 'scripted' && !done && <p className="np-label">Scripted: it lands on the winner set on the stream site. Only people with its private link can sign up.</p>}
          {row.winners.length > 0 && <p className="np-result">{row.winners.length > 1 ? 'Winners' : 'Winner'} · {row.winners.join(' · ')}</p>}
          <div className="np-actions">
            {row.kind === 'scripted'
              ? !onScreen && !done && <button type="button" className="np-button" disabled={busy} onClick={() => void run('show', slug)}>Show on stream</button>
              : !active && !done && <button type="button" className="np-button" disabled={busy} onClick={() => void run('open', slug)}>Activate</button>}
            {row.accepting && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => void run('close', slug)}>Close sign-ups</button>}
            {!onScreen && done && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => void run('show', slug)}>Show on stream</button>}
            {onScreen && !done && <button type="button" className="np-button" disabled={busy || (count === 0 && row.kind !== 'scripted')} onClick={() => void run('draw', slug)}>{row.winners.length ? 'Draw the next winner' : 'Draw a winner'}</button>}
            {row.winners.length > 0 && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => { if (window.confirm(row.winners[row.winners.length - 1] + ' will lose this prize and a new winner will be drawn. Redraw?')) void run('redraw', slug); }}>Redraw</button>}
          </div>
        </>}
      </>}
      <p role="status" className="np-status">{notice}</p>
    </section>
    <p><Link to="/stream" target="_top">Show control</Link></p>
  </main>;
}

const ENTERED_KEY = 'north-pole-giveaway-entered-v1';
function readEntered(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(ENTERED_KEY) || '{}') as Record<string, number>; } catch { return {}; }
}

/** The sign-up on /react. It shows the one drawing the host activated, or nothing. */
export function GiveawayEntryCard() {
  const feed = useGiveaway(5000);
  const [entered, setEntered] = useState(readEntered);
  const current = feed?.current;
  if (!current) return null;
  const isIn = current.slug in entered;
  if (!isIn && !feed.signup) return null;

  function remember(slug: string, entryId: number) {
    const next = { ...readEntered(), [slug]: entryId };
    setEntered(next);
    try { localStorage.setItem(ENTERED_KEY, JSON.stringify(next)); } catch { /* the stream site still has the entry */ }
  }

  return <section className="giveaway-entry" aria-label="Giveaway">
    <p className="studio-kicker">{current.kind === 'practice' ? 'Practice giveaway' : 'Giveaway'}</p>
    <h2>{current.title}</h2>
    {isIn
      ? <p className="giveaway-in" role="status">{current.accepting ? 'You’re in! Stay on the stream. You must be watching when we draw to win.' : 'You’re in, and entries are closed. Stay on the stream. You must be watching when we draw to win.'}</p>
      : feed.signup && <GiveawayForm key={current.slug} slug={current.slug} signup={feed.signup} onEntered={entryId => remember(current.slug, entryId)} />}
  </section>;
}

const TOKEN_LIFE_MS = 60 * 60 * 1000;

function GiveawayForm({ slug, signup, onEntered }: { slug: string; signup: NonNullable<GiveawayFeed['signup']>; onEntered: (entryId: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [offerPage, setOfferPage] = useState(false);
  // The stream site times each form from its token, so keep the first one until it gets old.
  const token = useRef({ value: signup.token, at: Date.now() });
  useEffect(() => {
    if (Date.now() - token.current.at > TOKEN_LIFE_MS) token.current = { value: signup.token, at: Date.now() };
  }, [signup.token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => fields.set(key, String(value)));
    fields.set('form_token', token.current.value);
    setBusy(true);
    setProblem('');
    try {
      const response = await fetch(signup.postUrl, { method: 'POST', body: fields });
      const body = await response.json().catch(() => null) as { entryId?: number; error?: string } | null;
      if (response.ok || response.status === 409) onEntered(body?.entryId || 0);
      else if (body?.error) setProblem(body.error);
      else throw new Error('no answer');
    } catch {
      setProblem('That did not go through. You can enter on the full page instead.');
      setOfferPage(true);
    } finally {
      setBusy(false);
    }
  }

  const id = 'giveaway-' + slug;
  return <form onSubmit={event => void submit(event)}>
    <label htmlFor={id + '-name'}>Name</label>
    <input id={id + '-name'} name="name" required minLength={2} maxLength={60} autoComplete="name" />
    <label htmlFor={id + '-email'}>Email</label>
    <input id={id + '-email'} name="email" type="email" required maxLength={200} autoComplete="email" />
    <label className="giveaway-check"><input type="checkbox" name="us" value="yes" required /><span>I live in the United States</span></label>
    <label className="giveaway-check"><input type="checkbox" name="adult" value="yes" required /><span>I am 18 or older</span></label>
    <label className="giveaway-check"><input type="checkbox" name="sponsors" value="yes" required /><span>The stream’s sponsors can have my name and email and contact me</span></label>
    <label className="giveaway-check"><input type="checkbox" name="release" value="yes" required /><span>If I win, you can share my name and that I won, and I’ll post about winning on social media</span></label>
    <label className="giveaway-trap" aria-hidden="true">Company<input name="company_site" tabIndex={-1} autoComplete="off" /></label>
    <button type="submit" disabled={busy}>{busy ? 'Entering…' : 'Enter the giveaway'}</button>
    {problem && <p className="giveaway-problem" role="alert">{problem} {offerPage && <a href={signup.pageUrl} target="_blank" rel="noreferrer">Open the entry page</a>}</p>}
    <p className="giveaway-present">Must be present to win. If we draw your name, you have 5 minutes to reply in the stream chat.</p>
    <small>By entering you agree to the <a href={signup.rulesUrl} target="_blank" rel="noreferrer">official rules</a>. No purchase necessary. One entry per person, and one win per person across the stream.</small>
  </form>;
}
