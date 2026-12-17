import { useEffect, useRef, useState } from 'react';

const SOURCE = 'cm-santa';
const SAMPLE_RATE = 16000;

type SpeakerHandlers = {
  onSpeaking: (speaking: boolean) => void;
  onNeedsUnlock: (needsUnlock: boolean) => void;
  onAudio: () => void;
};

type Speaker = {
  enqueue: (pcm: Uint8Array) => void;
  unlock: () => Promise<void>;
  close: () => void;
};

type Session = {
  send: (text: string) => void;
  close: () => void;
};

function signedUrlFromToken(token: string) {
  const payloadPart = token.split('.')[1];
  if (!payloadPart) throw new Error('Santa call token was not valid');
  const padded = payloadPart.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payloadPart.length % 4)) % 4);
  const payload = JSON.parse(atob(padded)) as { metadata?: string };
  const metadata = JSON.parse(payload.metadata || '{}') as { signed_url?: string };
  const url = new URL(metadata.signed_url || '');
  if (url.protocol !== 'wss:' || !url.hostname.endsWith('elevenlabs.io')) {
    throw new Error('Santa call address was not recognized');
  }
  return url.toString();
}

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function createLocalSpeaker(handlers: SpeakerHandlers): Speaker {
  let context: AudioContext | null = null;
  let nextTime = 0;
  let active = 0;
  const queued: Uint8Array[] = [];

  const emit = () => handlers.onSpeaking(active > 0 || queued.length > 0);

  const schedule = (audio: AudioContext, pcm: Uint8Array) => {
    const samples = Math.floor(pcm.byteLength / 2);
    if (!samples) return;
    const view = new Int16Array(pcm.buffer, pcm.byteOffset, samples);
    const buffer = audio.createBuffer(1, samples, SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < samples; index += 1) channel[index] = view[index] / 32768;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    const start = Math.max(audio.currentTime + 0.03, nextTime);
    source.start(start);
    nextTime = start + buffer.duration;
    active += 1;
    emit();
    source.onended = () => {
      active = Math.max(0, active - 1);
      emit();
    };
  };

  const pump = () => {
    if (!context || context.state !== 'running') {
      handlers.onNeedsUnlock(true);
      return;
    }
    handlers.onNeedsUnlock(false);
    while (queued.length) {
      const pcm = queued.shift();
      if (pcm) schedule(context, pcm);
    }
  };

  const ensure = () => {
    if (!context) context = new AudioContext();
    handlers.onNeedsUnlock(context.state !== 'running');
    return context;
  };

  return {
    enqueue(pcm) {
      handlers.onAudio();
      queued.push(pcm.slice());
      ensure();
      pump();
    },
    async unlock() {
      const audio = ensure();
      await audio.resume();
      pump();
    },
    close() {
      queued.length = 0;
      active = 0;
      void context?.close();
      context = null;
    },
  };
}

let streamSpeaker: Speaker | null = null;

export function unlockStreamSanta() {
  return streamSpeaker?.unlock() ?? Promise.resolve();
}

export function installStreamSantaSpeaker() {
  const speaker = createLocalSpeaker({
    onSpeaking: (speaking) => {
      child?.postMessage({ source: SOURCE, type: 'speaking', value: speaking }, window.location.origin);
    },
    onNeedsUnlock: (needsUnlock) => {
      child?.postMessage({ source: SOURCE, type: 'needs-unlock', value: needsUnlock }, window.location.origin);
    },
    onAudio: () => {},
  });
  streamSpeaker = speaker;
  let child: Window | null = null;

  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as { source?: string; type?: string; pcm?: ArrayBuffer };
    if (!data || data.source !== SOURCE) return;
    if (event.source && event.source !== window) child = event.source as Window;
    if (data.type === 'ping') {
      child?.postMessage({ source: SOURCE, type: 'pong' }, window.location.origin);
      void speaker.unlock();
    }
    if (data.type === 'pcm' && data.pcm instanceof ArrayBuffer) {
      speaker.enqueue(new Uint8Array(data.pcm));
    }
    if (data.type === 'unlock') void speaker.unlock();
  };

  window.addEventListener('message', onMessage);
  return () => {
    window.removeEventListener('message', onMessage);
    if (streamSpeaker === speaker) streamSpeaker = null;
    speaker.close();
  };
}

function attachSantaSpeaker(handlers: SpeakerHandlers): Speaker {
  const local = createLocalSpeaker(handlers);
  if (window.parent === window) return local;

  let mode: 'pending' | 'stream' | 'local' = 'pending';
  const queued: Uint8Array[] = [];
  const deliver = (pcm: Uint8Array) => {
    if (mode === 'stream') {
      handlers.onAudio();
      const copy = pcm.slice();
      window.parent.postMessage({ source: SOURCE, type: 'pcm', pcm: copy.buffer }, window.location.origin, [copy.buffer]);
      return;
    }
    local.enqueue(pcm);
  };
  const flush = (next: 'stream' | 'local') => {
    if (mode !== 'pending') return;
    mode = next;
    queued.splice(0).forEach(deliver);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as { source?: string; type?: string; value?: boolean };
    if (!data || data.source !== SOURCE) return;
    if (data.type === 'pong') flush('stream');
    if (data.type === 'speaking') handlers.onSpeaking(Boolean(data.value));
    if (data.type === 'needs-unlock') handlers.onNeedsUnlock(Boolean(data.value));
  };
  window.addEventListener('message', onMessage);
  window.parent.postMessage({ source: SOURCE, type: 'ping' }, window.location.origin);
  const giveUp = window.setTimeout(() => flush('local'), 500);

  return {
    enqueue(pcm) {
      if (mode === 'pending') queued.push(pcm.slice());
      else deliver(pcm);
    },
    unlock: () => {
      if (mode !== 'local') {
        window.parent.postMessage({ source: SOURCE, type: 'unlock' }, window.location.origin);
      }
      return mode === 'stream' ? Promise.resolve() : local.unlock();
    },
    close() {
      window.clearTimeout(giveUp);
      window.removeEventListener('message', onMessage);
      local.close();
    },
  };
}

function openFindSantaSession(onPcm: (pcm: Uint8Array) => void, onError: (message: string) => void): Session {
  let socket: WebSocket | null = null;
  let closed = false;
  const pending: string[] = [];

  const sendText = (text: string) => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'user_message', text }));
    } else pending.push(text);
  };

  void (async () => {
    try {
      const response = await fetch('/api/santa-token', { cache: 'no-store' });
      const body = await response.json().catch(() => ({})) as { token?: string; error?: string };
      if (!response.ok || typeof body.token !== 'string') {
        throw new Error(body.error || 'Santa could not answer');
      }
      if (closed) return;
      socket = new WebSocket(signedUrlFromToken(body.token));
      socket.addEventListener('open', () => {
        socket?.send(JSON.stringify({
          type: 'conversation_initiation_client_data',
          dynamic_variables: { callers: 'friend' },
        }));
        pending.splice(0).forEach(sendText);
      });
      socket.addEventListener('message', (event) => {
        let message: {
          type?: string;
          audio_event?: { audio_base_64?: string };
          ping_event?: { event_id?: number };
          client_tool_call?: { tool_name?: string; tool_call_id?: string };
        };
        try { message = JSON.parse(String(event.data)); } catch { return; }
        if (message.type === 'ping') {
          socket?.send(JSON.stringify({ type: 'pong', event_id: message.ping_event?.event_id }));
        }
        if (message.type === 'audio' && message.audio_event?.audio_base_64) {
          onPcm(decodeBase64(message.audio_event.audio_base_64));
        }
        if (message.type === 'client_tool_call' && message.client_tool_call?.tool_call_id) {
          const name = message.client_tool_call.tool_name;
          const result = name === 'where_is_santa'
            ? 'Santa is at the North Pole getting the sleigh ready.'
            : 'Noted. Stay with the phone call.';
          socket?.send(JSON.stringify({
            type: 'client_tool_result',
            tool_call_id: message.client_tool_call.tool_call_id,
            result,
            is_error: false,
          }));
        }
      });
      socket.addEventListener('error', () => {
        if (!closed) onError('Santa\'s line crackled. Try the call again.');
      });
    } catch (error) {
      if (!closed) onError(error instanceof Error ? error.message : 'Santa could not answer');
    }
  })();

  return {
    send: sendText,
    close() {
      closed = true;
      socket?.close();
    },
  };
}

export function contestantLine(transcript: string, question?: {
  question: string;
  answerA: string;
  answerB: string;
  answerC: string;
  answerD: string;
}) {
  if (!question) return transcript;
  return `The contestant on Who Wants to Be a Christmasaire says: "${transcript}". The question is: ${question.question} A: ${question.answerA}. B: ${question.answerB}. C: ${question.answerC}. D: ${question.answerD}. Help in one or two short sentences on this phone call. Do not claim anyone told you the correct letter.`;
}

export function useFindSantaCall() {
  const [isSantaSpeaking, setIsSantaSpeaking] = useState(false);
  const [callError, setCallError] = useState('');
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [heardSanta, setHeardSanta] = useState(false);
  const sendRef = useRef<(text: string) => void>(() => {});
  const unlockRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let active = true;
    let session: Session | null = null;
    let speaker: Speaker | null = null;
    const timer = window.setTimeout(() => {
      if (!active) return;
      speaker = attachSantaSpeaker({
        onSpeaking: (speaking) => { if (active) setIsSantaSpeaking(speaking); },
        onNeedsUnlock: (needs) => { if (active) setNeedsUnlock(needs); },
        onAudio: () => { if (active) setHeardSanta(true); },
      });
      unlockRef.current = () => speaker?.unlock() ?? Promise.resolve();
      session = openFindSantaSession(
        (pcm) => speaker?.enqueue(pcm),
        (message) => { if (active) setCallError(message); },
      );
      sendRef.current = (text) => session?.send(text);
    }, 80);
    return () => {
      active = false;
      window.clearTimeout(timer);
      session?.close();
      speaker?.close();
    };
  }, []);

  return {
    isSantaSpeaking,
    callError,
    needsUnlock,
    heardSanta,
    unlock: () => unlockRef.current(),
    send: (text: string) => sendRef.current(text),
  };
}
