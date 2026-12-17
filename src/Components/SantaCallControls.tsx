import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone } from 'lucide-react';
import { SantaCallStatus, useSantaCall } from '../lib/santaCall';

// The host panel and the stream display are two pages in one browser. The call
// runs on the display, so its sound is in the shared window, and the panel steers it.
const CHANNEL = 'north-pole-santa-call';
type CallCommand = 'start' | 'mute' | 'ask';
type CallReport = { status: SantaCallStatus; line: string; isMuted: boolean; error: string };

export function useSantaRemote() {
  const [report, setReport] = useState<CallReport | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const current = new BroadcastChannel(CHANNEL);
    channel.current = current;
    current.onmessage = event => { if (event.data?.report) setReport(event.data.report as CallReport); };
    current.postMessage({ command: 'ask' });
    return () => { channel.current = null; current.close(); };
  }, []);
  return { report, command: (command: CallCommand) => channel.current?.postMessage({ command }) };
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
  const report: CallReport = { status, line, isMuted, error };
  const onCommand = useRef<(command: CallCommand) => void>(() => undefined);
  onCommand.current = command => {
    if (command === 'start' && (status === 'idle' || status === 'ended')) void start();
    if (command === 'mute') toggleMute();
    if (command === 'ask') channel.current?.postMessage({ report });
  };
  useEffect(() => {
    if (!followHost) return undefined;
    const current = new BroadcastChannel(CHANNEL);
    channel.current = current;
    current.onmessage = event => { if (event.data?.command) onCommand.current(event.data.command as CallCommand); };
    return () => { channel.current = null; current.close(); };
  }, [followHost]);
  useEffect(() => {
    channel.current?.postMessage({ report: { status, line, isMuted, error } });
  }, [status, line, isMuted, error, followHost]);

  return <>
    <div className={'np-call-avatar' + (isSpeaking ? ' is-speaking' : '')} aria-hidden="true">🎅</div>
    <h3>Santa Claus</h3>
    <p>North Pole · {status === 'live' ? <CallTimer startedAt={startedAt} /> : '00:00'}</p>
    <p role="status" data-call-status={status}>{line}</p>
    {error && <p className="np-call-error" role="alert">{error}</p>}
    {status === 'live'
      ? <button type="button" className={'np-talk' + (isMuted ? '' : ' is-live')} onClick={toggleMute}>
          {isMuted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
          {isMuted ? 'Unmute' : 'Mute'}
        </button>
      : <button type="button" className="np-talk" onClick={() => void start()} disabled={status === 'connecting'}>
          <Phone aria-hidden="true" />
          {status === 'connecting' ? 'Calling…' : status === 'ended' ? 'Call again' : 'Call Santa'}
        </button>}
    <button type="button" className="np-hangup" onClick={() => { end(); onHangUp(); }} aria-label="End call">
      <Phone className="w-8 h-8" style={{ transform: 'rotate(135deg)' }} />
    </button>
  </>;
}
