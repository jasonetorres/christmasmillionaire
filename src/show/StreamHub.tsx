import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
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
const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
const scheduleStart = new Date('2026-12-18T14:00:00-05:00').getTime();
const scheduleEnd = new Date('2026-12-18T20:00:00-05:00').getTime();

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

function useRoom() {
  const [room, setRoom] = useState<RoomState>(readRoom);
  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try { setRoom({ ...DEFAULT_STATE, ...JSON.parse(event.newValue) }); } catch { /* ignore malformed storage */ }
      }
    };
    const receiveLocal = (event: Event) => {
      const value = (event as CustomEvent<RoomState>).detail;
      if (value) setRoom(value);
    };
    window.addEventListener('storage', receive);
    window.addEventListener('north-pole-room-update', receiveLocal);
    return () => {
      window.removeEventListener('storage', receive);
      window.removeEventListener('north-pole-room-update', receiveLocal);
    };
  }, []);
  function update(changes: Partial<RoomState>) {
    setRoom(current => {
      const next = { ...current, ...changes };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent('north-pole-room-update', { detail: next }));
      } catch { /* the live screen still updates in this tab */ }
      return next;
    });
  }
  return { room, update };
}

function useClock(liveStartedAt: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, scheduleStart - now);
  const days = Math.floor(remaining / 86400000);
  const hours = Math.floor(remaining / 3600000) % 24;
  const minutes = Math.floor(remaining / 60000) % 60;
  const seconds = Math.floor(remaining / 1000) % 60;
  const eastern = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }).format(now);
  const clock = eastern.replace(/\s*(ET|EST|EDT)\s*$/i, '') + ' ET';
  const liveDuration = Math.max(0, now - (liveStartedAt ?? scheduleStart));
  const elapsed = Math.floor(liveDuration / 1000);
  const liveClock = [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60].map(part => String(part).padStart(2, '0')).join(':');
  return { now, days, hours, minutes, seconds, clock, liveClock, started: now >= scheduleStart && now < scheduleEnd };
}

export default function StreamHub() {
  const display = window.location.pathname.endsWith('/display');
  const { room, update } = useRoom();
  return display ? <StreamDisplay room={room} /> : <ProducerRoom room={room} update={update} />;
}

function ProducerRoom({ room, update }: { room: RoomState; update: (changes: Partial<RoomState>) => void }) {
  const clock = useClock(room.liveStartedAt);
  const active = lineup.find(item => item.id === room.gameId) ?? lineup[0];
  const percent = Math.max(0, Math.min(100, room.goal ? room.raised / room.goal * 100 : 0));
  const overlayChanged = (event: ChangeEvent<HTMLInputElement>) => update({ tiltifyOverlayUrl: event.target.value.trim() });
  useEffect(() => {
    const send = () => publishGame(room.giveaway ? 'idle' : room.gameId);
    send();
    window.addEventListener('north-pole-host-code', send);
    return () => window.removeEventListener('north-pole-host-code', send);
  }, [room.gameId, room.giveaway]);

  return <main className="studio-shell">
    <header className="studio-topbar">
      <Link to="/" className="studio-brand"><span className="studio-mark">✦</span><span>Christmas Game Night<small>SHOW CONTROL</small></span></Link>
      <div className="studio-topmeta"><span className="studio-clock">{clock.clock}</span><span className={room.live ? 'studio-live is-live' : 'studio-live'}><i />{room.live ? 'LIVE' : 'STANDBY'}</span></div>
      <a className="studio-open-display" href="/stream/display" target="north-pole-stream-display">Open stream display</a>
    </header>

    <div className="studio-body">
      <section className="studio-main">
        <div className="studio-welcome">
          <div><p className="studio-kicker">DECEMBER 18 · 2:00–8:00 PM ET</p><h1>Show control</h1><p className="studio-subtitle">Run the six-hour broadcast from one desk. This control room stays private; the display page is what goes on stream.</p></div>
          <div className="studio-countdown"><span>{room.live ? 'ON AIR FOR' : clock.started ? 'SCHEDULED NOW' : 'COUNTDOWN'}</span><strong>{room.live ? clock.liveClock : clock.days + 'd ' + String(clock.hours).padStart(2, '0') + ':' + String(clock.minutes).padStart(2, '0') + ':' + String(clock.seconds).padStart(2, '0')}</strong><small>{room.live ? 'show clock · scheduled close 8:00 PM ET' : clock.started ? 'scheduled window · select Go live' : 'until December 18 at 2:00 PM ET'}</small></div>
        </div>

        <section className="studio-lineup-card">
          <div className="studio-card-title"><div><p className="studio-kicker">DECEMBER 18 LINEUP</p><h2>Six games</h2></div></div>
          <div className="studio-lineup">
            {lineup.map((item, index) => (
              <button key={item.id} type="button" className={'studio-lineup-item' + (item.id === room.gameId && !room.giveaway ? ' is-selected' : '')} onClick={() => update({ gameId: item.id, giveaway: false, standby: false })}>
                <span className="studio-lineup-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="studio-lineup-icon" aria-hidden="true">{item.icon}</span>
                <span className="studio-lineup-copy"><strong>{item.name}</strong><small>{item.time}</small></span>
                <span className="studio-lineup-status">{item.id === room.gameId && !room.giveaway ? 'NOW' : 'READY'}</span>
              </button>
            ))}
            <button type="button" className={'studio-lineup-item' + (room.giveaway ? ' is-selected' : '')} onClick={() => update({ giveaway: true, standby: false })}>
              <span className="studio-lineup-index">+</span>
              <span className="studio-lineup-icon" aria-hidden="true">🎁</span>
              <span className="studio-lineup-copy"><strong>Giveaway spinner</strong><small>Every hour</small></span>
              <span className="studio-lineup-status">{room.giveaway ? 'NOW' : 'READY'}</span>
            </button>
          </div>
        </section>

        <div className="studio-stage-card">
          <div className="studio-card-head">
            <div><p className="studio-kicker">CURRENT SEGMENT · {active.time}</p><h2>{room.giveaway ? '🎁 Giveaway' : active.icon + ' ' + active.name}</h2></div>
            <label className="studio-select-label">Now playing
              <select value={room.gameId} onChange={event => update({ gameId: asGameId(event.target.value), giveaway: false, standby: false })}>
                {lineup.map(item => <option key={item.id} value={item.id}>{item.name} · {item.time}</option>)}
              </select>
            </label>
          </div>
          <div className="studio-buttons">
            <button className="studio-button studio-button-live" onClick={() => update({ live: true, liveStartedAt: room.liveStartedAt ?? Date.now(), standby: false })}>Go live</button>
            <button className="studio-button studio-button-giveaway" onClick={() => update({ giveaway: !room.giveaway, standby: false })}>{room.giveaway ? 'Back to ' + active.name : 'Giveaway spinner'}</button>
            <button className="studio-button" onClick={() => update({ live: false, liveStartedAt: null, standby: true })}>Standby screen</button>
            <button className="studio-button studio-button-quiet" onClick={() => {
              const index = lineup.findIndex(item => item.id === room.gameId);
              update({ gameId: lineup[(index + 1) % lineup.length].id, giveaway: false, standby: false });
            }}>Next hour</button>
            <a className="studio-button studio-button-quiet" href={displayPath(room.gameId, room.giveaway)} target="_blank" rel="noreferrer">Preview screen</a>
          </div>
          <div className="studio-game-frame"><iframe key={room.giveaway ? 'giveaway' : room.gameId} src={hostPath(room.gameId, room.giveaway)} title={(room.giveaway ? 'Giveaway' : active.name) + ' host controls'} /></div>
          <p className="studio-helper">Game controls are embedded here. Updates sync to the game view inside the stream display.</p>
        </div>

        <StreamInteractivePanel />
      </section>

      <aside className="studio-sidebar">
        <section className="studio-side-card studio-fundraiser">
          <div className="studio-card-title"><div><p className="studio-kicker">TILTIFY · FREECODECAMP</p><h2>Fundraising</h2></div><span className="studio-heart">♥</span></div>
          <div className="studio-raised"><strong>{money(room.raised)}</strong><span>raised of {money(room.goal)}</span></div>
          <div className="studio-progress"><span style={{ width: percent + '%' }} /></div>
          <div className="studio-progress-caption"><span>{percent.toFixed(1)}% of goal</span><span>{money(Math.max(0, room.goal - room.raised))} to go</span></div>
          <label className="studio-input-label">Raised so far ($)
            <input type="number" min="0" step="1" value={room.raised} onChange={event => update({ raised: Number(event.target.value) || 0 })} />
          </label>
          <label className="studio-input-label">Fundraising goal ($)
            <input type="number" min="1" step="1" value={room.goal} onChange={event => update({ goal: Number(event.target.value) || 1 })} />
          </label>
          <a className="studio-text-link" href="https://tiltify.com/@tasonjorres/livestream-fundraiser-for-freecodecamporg" target="_blank" rel="noreferrer">Open public fundraiser</a>
          <div className="studio-connect-box">
            <strong>Tiltify overlay URL</strong>
            <input type="url" placeholder="Paste a Tiltify overlay URL to show live totals" value={room.tiltifyOverlayUrl} onChange={overlayChanged} />
            <a className="studio-text-link" href="https://app.tiltify.com/fundraiser/afdda1d4-18f7-4c19-8095-eb4552c3d8b7/branding/overlays" target="_blank" rel="noreferrer">Edit this overlay in Tiltify</a>
            <small>Use a 1920×1080 layout. Keep the Alert Box for donation pops; turn off Classic Overlay if you want to avoid duplicating the stream’s native goal bar. The overlay URL is saved in this browser’s control-room settings.</small>
          </div>
          <small className="studio-muted">The broadcast does not draw a goal bar. Add totals in StreamYard or with a Tiltify overlay.</small>
        </section>

        <section className="studio-side-card">
          <div className="studio-card-title"><div><p className="studio-kicker">SPONSOR LIST</p><h2>Partner names</h2></div></div>
          <textarea aria-label="Sponsor names, one per line" value={room.sponsors.join('\n')} onChange={event => update({ sponsors: event.target.value.split('\n').map(value => value.trim()).filter(Boolean) })} rows={5} />
          <small className="studio-muted">Kept here as a list. The broadcast does not draw a ticker; add that in StreamYard.</small>
        </section>

        

        <div className="studio-note"><span>↗</span><p><strong>Share one window.</strong> Share only <a href="/stream/display" target="north-pole-stream-display">the stream display</a>, once. Every game and the giveaway spinner open inside it when you pick them here. Keep both pages in the same browser, and keep this one off the stream.</p></div>
      </aside>
    </div>
  </main>;
}

function StreamDisplay({ room }: { room: RoomState }) {
  const active = lineup.find(item => item.id === room.gameId) ?? lineup[0];
  if (needsStageShell()) return <BroadcastStageShell />;

  return <main className={"stream-display stream-display-" + (room.giveaway ? 'giveaway' : room.gameId)}>
    
    <div className="stream-display-game">
      {room.standby
        ? <div className="stream-standby"><span>✦</span><p>JASON TORRES PRESENTS</p><h1>Christmas Game Night</h1><div className="stream-standby-rule" /><strong>DECEMBER 18 · 2:00–8:00 PM ET</strong><small>Six games. One very merry fundraiser.</small></div>
        : <iframe key={room.giveaway ? 'giveaway' : room.gameId} src={embeddedDisplayPath(room.gameId, room.giveaway)} title={(room.giveaway ? 'Giveaway' : active.name) + ' broadcast view'} allow="autoplay; microphone" />}
    </div>

    <StreamAudienceQr />
    <StreamBroadcastEffects />

    {room.tiltifyOverlayUrl && <iframe className="stream-tiltify-overlay" src={room.tiltifyOverlayUrl} title="Live Tiltify overlay" />}
  </main>;
}
