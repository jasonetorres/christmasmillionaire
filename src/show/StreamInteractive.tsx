import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { castVote, getHostCode, setHostCode, useGameState } from '../lib/api';
import { getActorKey } from '../lib/audience';
import { GiveawayEntryCard } from './Giveaway';
import { AudiencePoll, PlayalongPanel } from './AudiencePlay';

type EventType = 'emoji' | 'message' | 'sound';
type StreamEvent = { id: string; event_type: EventType; value: string; created_at: string };
const LOCAL_EVENT_KEY = 'north-pole-stream-local-event-v1';
const EMOJI = ['👏', '😮', '🤔', '😱', '🎉', '❤️', '🔥', '👍', '🎄', '🎅', '⛄', '🎁', '⭐', '🎊', '🤶', '🦌'];
const SOUNDS = [
  { id: 'bell', label: 'Jingle bell' },
  { id: 'applause', label: 'Applause' },
  { id: 'drumroll', label: 'Drumroll' },
  { id: 'cheer', label: 'Cheer' },
] as const;

export function StreamAudienceQr() {
  const path = '/react';
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const host = typeof window === 'undefined' ? '' : window.location.host;
  const url = origin + path;
  const shortUrl = (host || path) + (host ? path : '');
  return <aside className="stream-audience-qr" aria-label="Scan to play along">
    <div className="stream-qr-code"><QRCodeSVG value={url || path} size={112} bgColor="#fffbed" fgColor="#254f55" level="M" /></div>
    <div className="stream-qr-copy"><strong>Scan to play along</strong><span>{shortUrl}</span></div>
  </aside>;
}

async function publishEvent(type: EventType, value: string, actorKey: string, hostCode?: string) {
  const response = await fetch('/api/stream-events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(hostCode ? { 'x-host-code': hostCode } : {}),
    },
    body: JSON.stringify({ type, value, actorKey }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not send this to the stream');
  return body.event as StreamEvent;
}

export function StreamInteractivePanel() {
  const [hostCode, setCode] = useState(() => getHostCode());
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const actorKey = useRef(getActorKey());

  async function send(type: EventType, value: string) {
    setSending(true);
    setNotice('');
    try {
      await publishEvent(type, value, actorKey.current, hostCode);
      setNotice(type === 'message' ? 'Message is on its way to the display.' : 'Sent to the stream display.');
      if (type === 'message') setMessage('');
    } catch (error) {
      if (type === 'message' || type === 'sound') {
        const localEvent: StreamEvent = {
          id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()),
          event_type: type,
          value,
          created_at: new Date().toISOString(),
        };
        try {
          localStorage.setItem(LOCAL_EVENT_KEY, JSON.stringify(localEvent));
          if (type === 'message') setMessage('');
          setNotice('Sent to this browser’s stream display. Connect the stream database to enable reactions from viewers’ phones.');
        } catch {
          setNotice(error instanceof Error ? error.message : 'Could not reach the stream display.');
        }
      } else {
        setNotice(error instanceof Error ? error.message : 'Could not reach the stream display.');
      }
    } finally {
      setSending(false);
    }
  }

  return <section className="studio-side-card studio-interactive-card">
    <div className="studio-card-title"><div><p className="studio-kicker">LIVE AUDIENCE TOOLS</p><h2>Stream interactions</h2></div><span className="studio-interactive-live">DISPLAY LINKED</span></div>
    <div className="studio-interactive-grid">
      <div className="studio-interactive-section">
        <strong className="studio-interactive-label">ON-SCREEN MESSAGE</strong>
        <form className="studio-message-form" onSubmit={event => { event.preventDefault(); if (message.trim()) void send('message', message.trim()); }}>
          <input maxLength={120} value={message} onChange={event => setMessage(event.target.value)} placeholder="Type a message for the stream…" aria-label="On-screen message" />
          <button type="submit" disabled={sending || !message.trim()}>Put on screen</button>
        </form>
        <small>Shows as a lower-third for a few seconds. Keep it under 120 characters.</small>
      </div>
      <div className="studio-interactive-section">
        <strong className="studio-interactive-label">SOUND CUES</strong>
        <div className="studio-sound-buttons">{SOUNDS.map(sound => <button key={sound.id} type="button" disabled={sending} onClick={() => void send('sound', sound.id)}>{sound.label}</button>)}</div>
        <small>Sound plays in the display tab after you enable display audio there.</small>
      </div>
    </div>
    <label className="studio-host-code">Stream host code
      <input type="password" autoComplete="current-password" value={hostCode} onChange={event => { setCode(event.target.value); setHostCode(event.target.value); }} placeholder="Use the same code as the Millionaire host panel" />
    </label>
    <small className="studio-muted">Phones follow the lineup after this code is saved.</small>
    <div className="studio-interactive-status" aria-live="polite">{notice || 'Messages and sound cues are sent to the open stream display.'}</div>
  </section>;
}

function playSound(context: AudioContext, cue: string) {
  const now = context.currentTime;
  const tone = (frequency: number, start: number, duration: number, gain = 0.12, wave: OscillatorType = 'sine') => {
    const osc = context.createOscillator();
    const amp = context.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(frequency, now + start);
    amp.gain.setValueAtTime(0.0001, now + start);
    amp.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
    osc.connect(amp).connect(context.destination);
    osc.start(now + start);
    osc.stop(now + start + duration + 0.03);
  };

  if (cue === 'bell') {
    tone(880, 0, .45, .16); tone(1174.66, .16, .62, .12); tone(1567.98, .37, .8, .09);
  } else if (cue === 'drumroll') {
    for (let index = 0; index < 18; index++) tone(95 + Math.random() * 24, index * .075, .11, .045, 'triangle');
    tone(392, 1.34, .35, .15, 'triangle');
  } else if (cue === 'cheer') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => tone(freq, index * .11, .95, .07));
  } else {
    [392, 493.88, 587.33, 783.99, 587.33, 783.99].forEach((freq, index) => tone(freq, index * .13, .36, .06));
  }
}

export function StreamBroadcastEffects() {
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [message, setMessage] = useState<StreamEvent | null>(null);
  const [soundReady, setSoundReady] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const seen = useRef(new Set<string>());
  const initialized = useRef(false);
  const context = useRef<AudioContext | null>(null);

  useEffect(() => {
    let mounted = true;
    const handleEvent = (event: StreamEvent) => {
      if (seen.current.has(event.id)) return;
      seen.current.add(event.id);
      if (event.event_type === 'emoji') {
        setEvents(current => [...current, event].slice(-24));
        window.setTimeout(() => setEvents(current => current.filter(item => item.id !== event.id)), 4200);
      }
      if (event.event_type === 'message') {
        setMessage(event);
        window.setTimeout(() => setMessage(current => current?.id === event.id ? null : current), 7000);
      }
      if (event.event_type === 'sound' && context.current) playSound(context.current, event.value);
    };
    const receiveLocal = (event: StorageEvent) => {
      if (event.key !== LOCAL_EVENT_KEY || !event.newValue) return;
      try { handleEvent(JSON.parse(event.newValue) as StreamEvent); } catch { /* ignore malformed local event */ }
    };
    window.addEventListener('storage', receiveLocal);
    const poll = async () => {
      try {
        const response = await fetch('/api/stream-events', { cache: 'no-store' });
        if (!response.ok) throw new Error('not ready');
        const body = await response.json() as { events: StreamEvent[] };
        if (!mounted) return;
        setLoadError(false);
        if (!initialized.current) {
          for (const event of body.events || []) seen.current.add(event.id);
          initialized.current = true;
          return;
        }
        const fresh = (body.events || []).filter(event => !seen.current.has(event.id));
        for (const event of fresh) handleEvent(event);
        if (seen.current.size > 300) seen.current = new Set(fresh.map(event => event.id));
      } catch {
        if (mounted) setLoadError(true);
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1100);
    return () => { mounted = false; window.clearInterval(timer); window.removeEventListener('storage', receiveLocal); };
  }, []);

  async function enableSound() {
    const AudioContextType = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextType) return;
    const audio = new AudioContextType();
    await audio.resume();
    context.current = audio;
    setSoundReady(true);
    // Ask for the microphone now, while someone is clicking on this page, so a
    // Phone a Friend call started from the host panel does not stall on a prompt.
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach(track => track.stop());
    } catch { /* the call screen explains how to allow it */ }
  }

  return <>
    {events.map((event, index) => <span key={event.id} className="stream-reaction-float" style={{ left: (10 + ((index * 37 + event.id.charCodeAt(0) * 11) % 76)) + '%', animationDelay: (index % 4) * 80 + 'ms' }} aria-hidden="true">{event.value}</span>)}
    {message && <div className="stream-live-message" role="status"><span>LIVE MESSAGE</span><strong>{message.value}</strong></div>}
    {!soundReady && <button className="stream-enable-sound" type="button" title="Enable stream audio and Santa’s microphone" aria-label="Enable stream audio" onClick={() => void enableSound()}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M3.5 9.5v5h3.8l4.2 3.4V6.1L7.3 9.5H3.5z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M16 9.2l4.2 5.6M20.2 9.2 16 14.8" />
      </svg>
    </button>}
    {loadError && <span className="stream-overlay-connection" aria-label="Stream interaction connection unavailable" />}
  </>;
}

const CHOICES = ['A', 'B', 'C', 'D'] as const;

export function StreamAudiencePage() {
  const { snapshot, setSnapshot } = useGameState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('Tap a reaction to send it to the stream.');
  const [selected, setSelected] = useState('');
  const [playing, setPlaying] = useState(false);
  const [voteBusy, setVoteBusy] = useState(false);
  const [voteNotice, setVoteNotice] = useState('');
  const [votedId, setVotedId] = useState('');
  const actorKey = useRef(getActorKey());
  const game = snapshot?.game ?? null;
  const question = game?.current_question ?? null;
  const gameId = game?.id ?? '';
  const removed = new Set(game?.removed_answers || []);
  const open = Boolean(question && game?.game_status === 'question_shown' && game.active_lifeline === 'audience');
  const voted = Boolean(gameId && votedId === gameId);
  const votes = snapshot?.votes ?? { A: 0, B: 0, C: 0, D: 0 };

  useEffect(() => {
    if (gameId && sessionStorage.getItem('christmasaire-audience-vote') === gameId) setVotedId(gameId);
  }, [gameId]);

  async function react(emoji: string) {
    if (busy) return;
    setBusy(true);
    setSelected(emoji);
    setNotice('Sending your reaction…');
    try {
      await publishEvent('emoji', emoji, actorKey.current);
      setNotice('Your reaction made it to the stream. Send another in a moment.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not send that reaction.');
    } finally {
      window.setTimeout(() => setBusy(false), 1200);
    }
  }

  async function vote(letter: typeof CHOICES[number]) {
    if (!gameId || voteBusy || voted) return;
    setVoteBusy(true);
    setVoteNotice('');
    try {
      setSnapshot(await castVote(letter));
      sessionStorage.setItem('christmasaire-audience-vote', gameId);
      setVotedId(gameId);
      setVoteNotice('Your vote is on the board.');
    } catch (error) {
      setVoteNotice(error instanceof Error ? error.message : 'Could not send that vote.');
    } finally {
      setVoteBusy(false);
    }
  }

  const choices = question ? CHOICES.filter((letter) => !removed.has(letter)).map((letter) => ({
    letter,
    text: { A: question.answer_a, B: question.answer_b, C: question.answer_c, D: question.answer_d }[letter],
  })) : [];

  return <main className="stream-audience-page">
    <div className="stream-audience-card">
      <div className="stream-audience-brand"><span>✦</span><small>CHRISTMAS GAME NIGHT</small></div>
      <GiveawayEntryCard />
      {open && question ? <AudiencePoll question={question.question} choices={choices} votes={votes} voted={voted} busy={voteBusy} notice={voteNotice} onVote={(letter) => void vote(letter)} /> : <PlayalongPanel onActive={setPlaying} />}
      {(open || playing) && <p className="studio-kicker stream-react-label">Send a reaction</p>}
      <div className="stream-audience-grid">{EMOJI.map(emoji => <button key={emoji} type="button" className={selected === emoji ? 'is-selected' : ''} disabled={busy} onClick={() => void react(emoji)} aria-label={'Send ' + emoji}>{emoji}</button>)}</div>
      <p className="stream-audience-notice" aria-live="polite">{notice}</p>
      <small className="stream-audience-footer">One reaction every second keeps the snow falling for everybody.</small>
    </div>
  </main>;
}
