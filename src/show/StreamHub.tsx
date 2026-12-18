import { useEffect, useRef, useState } from 'react';
import { BrbScene, CheersOverlay, OutroScene } from './Scenes';
import type { FormEvent } from 'react';
import { clearHostCode, getHostCode, hostAction, setHostCode } from '../lib/api';
import { loadShow, pushShow, useShowValue, useSyncStatus } from './showSync';
import { schedule } from './catalog';
import { BroadcastStageShell, needsStageShell } from './BroadcastStage';
import { publishGame } from './playalong';
import { StreamAudienceQr, StreamBroadcastEffects, StreamInteractivePanel } from './StreamInteractive';

type GameId = typeof schedule[number]['id'];
type RoomState = {
  gameId: GameId;
  giveaway: boolean;
  live: boolean;
  liveStartedAt: number | null;
  standby: boolean;
  scene?: 'brb' | 'outro' | null;
  cheersAt?: number | null;
  raised: number;
  goal: number;
  sponsors: string[];
  tickerVisible: boolean;
  goalVisible: boolean;
  tiltifyOverlayUrl: string;
};
const STORAGE_KEY = 'north-pole-stream-room-v1';
const DEFAULT_SPONSORS = ['Laravel', 'Unkey', 'Mux', 'CoderHQ', 'WeMakeDevs', 'Tighten', 'CodeRabbit', 'Resend', 'RenderATL', 'Torc', 'Level Up'];
const SPONSOR_MIGRATION_KEY = 'north-pole-level-up-sponsor-v1';
const DEFAULT_STATE: RoomState = {
  gameId: 'price',
  giveaway: false,
  live: false,
  liveStartedAt: null,
  standby: true,
  raised: 0,
  goal: 10000,
  sponsors: DEFAULT_SPONSORS,
  tickerVisible: true,
  goalVisible: true,
  tiltifyOverlayUrl: '',
};
const lineup = schedule;
const asGameId = (value: string): GameId => lineup.find(item => item.id === value)?.id ?? 'price';
const hostPath = (id: GameId, giveaway: boolean) => giveaway ? '/giveaway' : id === 'millionaire' ? '/hostjt' : '/games/' + id;
const displayPath = (id: GameId, giveaway: boolean) => giveaway ? '/giveaway?display=1' : id === 'millionaire' ? '/displayurl' : '/games/' + id + '?display=1';
const embeddedDisplayPath = (id: GameId, giveaway: boolean) => {
  const path = displayPath(id, giveaway);
  return path + (path.includes('?') ? '&' : '?') + 'embed=1';
};

function readRoom(): RoomState {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved) return DEFAULT_STATE;
    const sponsors = Array.isArray(saved.sponsors) ? saved.sponsors : DEFAULT_SPONSORS;
    const needsSponsorMigration = !localStorage.getItem(SPONSOR_MIGRATION_KEY);
    const nextSponsors = needsSponsorMigration && !sponsors.includes('Level Up') ? [...sponsors, 'Level Up'] : sponsors;
    const room = { ...DEFAULT_STATE, ...saved, sponsors: nextSponsors, gameId: asGameId(saved.gameId) };
    if (needsSponsorMigration) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(room));
      localStorage.setItem(SPONSOR_MIGRATION_KEY, 'done');
    }
    return room;
  } catch {
    return DEFAULT_STATE;
  }
}

function useRoom(display: boolean) {
  const [room, setRoom] = useState<RoomState>(readRoom);
  const served = useShowValue<Partial<RoomState>>('room', display);
  const current = useRef(room);
  current.current = room;

  // The display follows the server copy, so it can run in any browser.
  useEffect(() => {
    if (display && served) setRoom({ ...DEFAULT_STATE, ...served, gameId: asGameId(String(served.gameId)) });
  }, [display, served]);

  // The host panel starts from whatever the display is showing.
  useEffect(() => {
    if (display) return;
    void loadShow().then(store => {
      const saved = store?.room as Partial<RoomState> | undefined;
      if (saved) {
        const next = { ...DEFAULT_STATE, ...saved, gameId: asGameId(String(saved.gameId)) };
        setRoom(next);
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* keep it in memory */ }
      } else {
        pushShow('room', current.current);
      }
    });
  }, [display]);

  function update(changes: Partial<RoomState>) {
    const next = { ...current.current, ...changes };
    current.current = next;
    setRoom(next);
    pushShow('room', next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* the server copy still updates */ }
  }
  return { room, update };
}

export default function StreamHub() {
  const display = window.location.pathname.endsWith('/display');
  const { room, update } = useRoom(display);
  return display ? <StreamDisplay room={room} /> : <ProducerRoom room={room} update={update} />;
}

type Screen = GameId | 'standby' | 'giveaway' | 'brb' | 'outro';

function ProducerRoom({ room, update }: { room: RoomState; update: (changes: Partial<RoomState>) => void }) {
  const [hasCode, setHasCode] = useState(() => Boolean(getHostCode()));
  const [more, setMore] = useState(false);
  const status = useSyncStatus();
  const screen: Screen = room.scene ? room.scene : room.standby ? 'standby' : room.giveaway ? 'giveaway' : room.gameId;
  const active = lineup.find(item => item.id === room.gameId) ?? lineup[0];

  useEffect(() => {
    const send = () => publishGame(room.giveaway || room.standby || room.scene ? 'idle' : room.gameId);
    send();
    window.addEventListener('north-pole-host-code', send);
    return () => window.removeEventListener('north-pole-host-code', send);
  }, [room.gameId, room.giveaway, room.standby, room.scene]);

  useEffect(() => {
    if (status === 'rejected') setHasCode(false);
  }, [status]);

  function pick(value: string) {
    if (value === 'brb' || value === 'outro') update({ scene: value });
    else if (value === 'standby') update({ standby: true, scene: null });
    else if (value === 'giveaway') update({ giveaway: true, standby: false, scene: null });
    else update({ gameId: asGameId(value), giveaway: false, standby: false, scene: null });
  }
  function step(direction: 1 | -1) {
    const order: Screen[] = ['standby', ...lineup.map(item => item.id), 'giveaway', 'brb', 'outro'];
    pick(order[(order.indexOf(screen) + direction + order.length) % order.length]);
  }

  const badge = status === 'saved' ? ['is-ok', 'Display synced']
    : status === 'offline' ? ['is-bad', 'Not saving. Check your connection']
      : status === 'rejected' || status === 'no-code' ? ['is-bad', 'Enter the host code'] : ['', 'Waiting for the first change'];

  return <main className="host-shell">
    <header className="host-bar">
      <span className="host-brand">✦ Game Night</span>
      <label className="host-pick"><span>On screen</span>
        <select value={screen} onChange={event => pick(event.target.value)}>
          <option value="standby">⏸ Standby screen</option>
          {lineup.map((item, index) => <option key={item.id} value={item.id}>{index + 1}. {item.icon} {item.name} · {item.time.replace(/ ET$/, '')}</option>)}
          <option value="giveaway">🎁 Giveaway spinner</option>
          <option value="brb">🚽 BRB: Even Santa poops</option>
          <option value="outro">🌙 Outro: Thanks for watching</option>
        </select>
      </label>
      <div className="host-steps">
        <button type="button" onClick={() => step(-1)} aria-label="Previous screen">◀</button>
        <button type="button" onClick={() => step(1)} aria-label="Next screen">▶</button>
      </div>
      <button type="button" className="host-link host-cheers" onClick={() => update({ cheersAt: Date.now() })}>🍺 Cheers</button>
      <span className={'host-sync ' + badge[0]} role="status"><i />{badge[1]}</span>
      <a className="host-link" href="/stream/display" target="north-pole-stream-display">Display ↗</a>
      <button type="button" className="host-link" aria-expanded={more} onClick={() => setMore(value => !value)}>{more ? 'Close' : 'More'}</button>
    </header>

    {!hasCode ? <HostCodeGate onReady={() => setHasCode(true)} />
      : <>
        {room.scene && <p className="host-note">{room.scene === 'brb' ? 'The BRB screen is on. Viewers can still scan the code and play.' : 'The outro is on.'} Pick a game to go back.</p>}
        {room.standby && !room.scene && <p className="host-note">The standby screen is on. These are the {room.giveaway ? 'giveaway' : active.name} controls, so you can set up before you switch.</p>}
        <iframe className="host-controls" key={room.giveaway ? 'giveaway' : room.gameId} src={hostPath(room.gameId, room.giveaway) + '?embed=1'} title={(room.giveaway ? 'Giveaway' : active.name) + ' controls'} allow="microphone" />
      </>}

    {more && <aside className="host-drawer" aria-label="More controls">
      <StreamInteractivePanel />
      <section className="studio-side-card">
        <p className="studio-kicker">TILTIFY OVERLAY</p>
        <input type="url" aria-label="Tiltify overlay URL" placeholder="Paste a Tiltify overlay URL" value={room.tiltifyOverlayUrl} onChange={event => update({ tiltifyOverlayUrl: event.target.value.trim() })} />
        <small className="studio-muted">Shows on top of the stream display. Leave it empty if StreamYard already shows the totals.</small>
      </section>
      <section className="studio-side-card">
        <p className="studio-kicker">STREAM DISPLAY</p>
        <p>Share or add this one page in StreamYard. It follows this panel from any browser or computer.</p>
        <code>{window.location.origin}/stream/display</code>
      </section>
    </aside>}
  </main>;
}

function HostCodeGate({ onReady }: { onReady: () => void }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  async function unlock(event: FormEvent) {
    event.preventDefault();
    setHostCode(code.trim());
    try {
      await hostAction('ping');
      onReady();
    } catch (error) {
      clearHostCode();
      setProblem(error instanceof Error ? error.message : 'That code did not work');
    }
  }
  return <form className="host-gate" onSubmit={event => void unlock(event)}>
    <h1>Host code</h1>
    <p>The screen picker and every game save to the server with this code, so the stream display follows them anywhere.</p>
    <input type="password" autoComplete="current-password" autoFocus required value={code} onChange={event => setCode(event.target.value)} aria-label="Host code" />
    <button type="submit">Unlock</button>
    {problem && <p role="alert">{problem}</p>}
  </form>;
}

function StreamDisplay({ room }: { room: RoomState }) {
  const active = lineup.find(item => item.id === room.gameId) ?? lineup[0];
  if (needsStageShell()) return <BroadcastStageShell />;

  return <main className={"stream-display stream-display-" + (room.giveaway ? 'giveaway' : room.gameId)}>
    
    <div className="stream-display-game">
      {room.scene === 'brb' ? <BrbScene />
        : room.scene === 'outro' ? <OutroScene sponsors={room.sponsors?.length ? room.sponsors : DEFAULT_SPONSORS} />
        : room.standby
        ? <div className="stream-standby"><span>✦</span><p>JASON TORRES PRESENTS</p><h1>Christmas Game Night</h1><div className="stream-standby-rule" /><strong>DECEMBER 18 · 2:00–8:00 PM ET</strong><small>Six games. One very merry fundraiser.</small></div>
        : <iframe key={room.giveaway ? 'giveaway' : room.gameId} src={embeddedDisplayPath(room.gameId, room.giveaway)} title={(room.giveaway ? 'Giveaway' : active.name) + ' broadcast view'} allow="autoplay; microphone" />}
    </div>

    <StreamAudienceQr />
    <StreamBroadcastEffects />
    <CheersOverlay at={room.cheersAt} />

    {room.tiltifyOverlayUrl && <iframe className="stream-tiltify-overlay" src={room.tiltifyOverlayUrl} title="Live Tiltify overlay" />}
  </main>;
}
