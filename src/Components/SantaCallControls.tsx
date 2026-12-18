import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone } from 'lucide-react';
import { SantaCallStatus, useSantaCall } from '../lib/santaCall';
import { pushShow, useShowValue } from '../show/showSync';

// The call runs on the stream display, so Santa's voice is in the shared window.
// The host panel steers it through the server, so the two pages can be in
// different browsers. A same-browser channel is kept too, because it is instant.
const CHANNEL = 'north-pole-santa-call';
type CallCommand = 'start' | 'mute' | 'ask';
type CallReport = { status: SantaCallStatus; line: string; isMuted: boolean; error: string; at?: number };
type ServerCommand = { command: CallCommand; id: number };

export function useSantaRemote() {
  const [local, setLocal] = useState<CallReport | null>(null);
  const served = useShowValue<CallReport>('callstatus');
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const current = new BroadcastChannel(CHANNEL);
    channel.current = current;
    current.onmessage = event => { if (event.data?.report) setLocal(event.data.report as CallReport); };
    current.postMessage({ command: 'ask' });
    return () => { channel.current = null; current.close(); };
  }, []);
  // Only trust a server report from the last minute, so an old call is not shown as current.
  const fresh = served && served.at && Date.now() - served.at < 60000 ? served : null;
  const report = !local ? fresh : !fresh ? local : (fresh.at || 0) > (local.at || 0) ? fresh : local;
  return {
    report,
    command: (command: CallCommand) => {
      channel.current?.postMessage({ command });
      pushShow('callcmd', { command, id: Date.now() } satisfies ServerCommand);
    },
  };
}

function sendStatus(report: CallReport) {
  void fetch('/api/show', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: 'callstatus', value: report }),
  }).catch(() => undefined);
}

function CallTimer({ startedAt }: { startedAt: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  return <>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</>;
}

export function SantaCallControls({ context, onHangUp, followHost = false }: { context?: string; onHangUp: () => void; followHost?: boolean }) {
  const { status, isSpeaking, isMuted, error, startedAt, start, end, toggleMute } = useSantaCall(context);
  const line = status === 'connecting' ? 'Calling the North Pole…'
    : status === 'ended' ? 'Call ended'
      : status === 'live' ? (isMuted ? 'You’re muted' : isSpeaking ? 'Santa is talking' : 'Santa is listening. Just talk.')
        : 'Ready to call';

  const channel = useRef<BroadcastChannel | null>(null);
  const report: CallReport = { status, line, isMuted, error, at: Date.now() };
  const opened = useRef(Date.now());
  const handled = useRef(0);
  const served = useShowValue<ServerCommand>('callcmd', followHost);
  const onCommand = useRef<(command: CallCommand) => void>(() => undefined);
  onCommand.current = command => {
    if (command === 'start' && (status === 'idle' || status === 'ended')) void start();
    if (command === 'mute') toggleMute();
    if (command === 'ask') { channel.current?.postMessage({ report }); sendStatus(report); }
  };
  // A command from the server counts once, and only if it was sent after this call screen opened.
  useEffect(() => {
    if (!served || served.id <= opened.current || served.id <= handled.current) return;
    handled.current = served.id;
    onCommand.current(served.command);
  }, [served]);
  useEffect(() => {
    if (!followHost) return undefined;
    const current = new BroadcastChannel(CHANNEL);
    channel.current = current;
    current.onmessage = event => { if (event.data?.command) onCommand.current(event.data.command as CallCommand); };
    return () => { channel.current = null; current.close(); };
  }, [followHost]);
  useEffect(() => {
    if (!followHost) return;
    const next = { status, line, isMuted, error, at: Date.now() };
    channel.current?.postMessage({ report: next });
    sendStatus(next);
  }, [status, line, isMuted, error, followHost]);

  // On the stream display the host runs the call, so viewers see the call and no buttons.
  if (followHost) {
    return <div className={'np-onair' + (isSpeaking ? ' is-speaking' : '') + ' is-' + status} role="status" data-call-status={status}>
      <div className="np-onair-avatar" aria-hidden="true">🎅</div>
      <div className="np-onair-copy">
        <span className="np-onair-kicker"><i aria-hidden="true" />Phone a Friend</span>
        <strong>Santa Claus <small>North Pole</small></strong>
        <span className="np-onair-line">{status === 'live' ? (isSpeaking ? 'Santa is talking' : isMuted ? 'On hold' : 'On the line') : status === 'connecting' ? 'Calling the North Pole…' : status === 'ended' ? 'Call ended' : 'Dialing up…'}</span>
      </div>
      <div className="np-onair-side">
        <span className="np-onair-timer">{status === 'live' ? <CallTimer startedAt={startedAt} /> : '00:00'}</span>
        <span className="np-onair-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>
      </div>
    </div>;
  }

  return <>
    <div className={'np-call-avatar' + (isSpeaking ? ' is-speaking' : '')} aria-hidden="true">🎅</div>
    <h3>Santa Claus</h3>
    <p>North Pole · {status === 'live' ? <CallTimer startedAt={startedAt} /> : '00:00'}</p>
    <p role="status" data-call-status={status}>{line}</p>
    {error && <p className="np-call-error" role="alert">{error}</p>}
    <div className="np-call-buttons">
      {status === 'live'
        ? <button type="button" className="np-call-pill" onClick={toggleMute}>
            {isMuted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
            {isMuted ? 'Unmute' : 'Mute'}
          </button>
        : <button type="button" className="np-call-pill is-go" onClick={() => void start()} disabled={status === 'connecting'}>
            <Phone aria-hidden="true" />
            {status === 'connecting' ? 'Calling…' : status === 'ended' ? 'Call again' : 'Call Santa'}
          </button>}
      <button type="button" className="np-call-pill is-end" onClick={() => { end(); onHangUp(); }}>
        <Phone aria-hidden="true" style={{ transform: 'rotate(135deg)' }} />
        End
      </button>
    </div>
  </>;
}
