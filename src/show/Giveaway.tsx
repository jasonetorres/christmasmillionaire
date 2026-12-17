import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getHostCode, setHostCode } from '../lib/api';
import { BroadcastFrame } from './BroadcastFrame';
import { WheelBroadcastAudio } from './WheelBroadcastAudio';
import { Drawing, giveawayAction, GiveawayAction, LiveDrawing, setGiveawayCode, useGiveaway } from './giveaway';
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
      : current.accepting ? 'Scan the code to enter · ' + entries(current.count)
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
function Confetti() {
  const [bits] = useState(() => Array.from({ length: 60 }, (_, i) => ({
    left: Math.random() * 100 + '%',
    backgroundColor: CONFETTI[i % CONFETTI.length],
    animationDuration: 2.4 + Math.random() * 2.4 + 's',
    animationDelay: Math.random() * 0.5 + 's',
  })));
  return <div className="giveaway-confetti" aria-hidden="true">{bits.map((style, i) => <i key={i} style={style} />)}</div>;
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
    setNotice(action === 'draw' || action === 'redraw' ? 'Drawing…' : '');
    try {
      const rows = await giveawayAction(action, slug);
      setDrawings(rows);
      setNeedsCode(false);
      setNeedsHost(false);
      const row = rows.find(item => item.slug === slug);
      if (action === 'draw' || action === 'redraw') setNotice('The stream display is spinning to ' + (row?.winners[row.winners.length - 1] || 'the winner') + '. Wait for it to land before you say the name.');
      if (action === 'show') setNotice('That drawing is on the stream display.');
      if (action === 'open') setNotice('Entries are open and the drawing is on the stream display.');
      if (action === 'close') setNotice('Entries are closed. Draw when you’re ready.');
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

  const slug = selected || live?.slug || drawings?.[0]?.slug || '';
  const row = drawings?.find(item => item.slug === slug) ?? null;
  const count = live?.slug === slug ? live.count : row?.count ?? 0;
  const onScreen = Boolean(row && live?.slug === row.slug);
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
            {drawings.map(item => <option key={item.slug} value={item.slug}>{item.title}{item.kind === 'practice' ? ' (practice)' : ''} · {item.status}</option>)}
          </select>
        </label>
        {row && <>
          <p className="np-label">{entries(count)} · {row.accepting ? 'Entries open' : 'Entries closed'} · {onScreen ? 'On the stream display' : 'Not on the stream display'}</p>
          {row.winners.length > 0 && <p className="np-result">{row.winners.length > 1 ? 'Winners' : 'Winner'} · {row.winners.join(' · ')}</p>}
          <div className="np-actions">
            {row.accepting
              ? <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => void run('close', slug)}>Close entries</button>
              : !done && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => void run('open', slug)}>Open entries</button>}
            {!onScreen && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => void run('show', slug)}>Show on stream</button>}
            {!done && <button type="button" className="np-button" disabled={busy || count === 0} onClick={() => void run('draw', slug)}>{row.winners.length ? 'Draw the next winner' : 'Draw a winner'}</button>}
            {row.winners.length > 0 && <button type="button" className="np-button np-secondary" disabled={busy} onClick={() => { if (window.confirm(row.winners[row.winners.length - 1] + ' will lose this prize and a new winner will be drawn. Redraw?')) void run('redraw', slug); }}>Redraw</button>}
          </div>
        </>}
      </>}
      <p role="status" className="np-status">{notice}</p>
    </section>
    <p><Link to="/stream" target="_top">Show control</Link></p>
  </main>;
}

/** Entry links for /react. The form and the official rules stay on the stream site. */
export function GiveawayEntryCard() {
  const feed = useGiveaway(10000);
  if (!feed?.open.length) return null;
  return <section className="giveaway-entry" aria-label="Giveaway">
    <p className="studio-kicker">Giveaway open now</p>
    {feed.open.map(item => <a key={item.slug} href={item.enterUrl} target="_blank" rel="noreferrer"><span>🎁 {item.title}</span><b>Enter</b></a>)}
    <small>No purchase necessary. US residents, 18 or older. <a href={feed.rulesUrl} target="_blank" rel="noreferrer">Official rules</a></small>
  </section>;
}
