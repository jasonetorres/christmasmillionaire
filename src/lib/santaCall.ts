import { useCallback, useEffect, useRef, useState } from 'react';
import type { Conversation } from '@elevenlabs/client';

// The same live call findsanta.app makes: the microphone streams to Santa the
// whole time, so nobody has to press a button for him to hear them.

export type SantaCallStatus = 'idle' | 'connecting' | 'live' | 'ended';

const CONNECT_TIMEOUT_MS = 12000;

type CallQuestion = {
  question: string;
  answerA: string;
  answerB: string;
  answerC: string;
  answerD: string;
};

export function contestantContext({ question, answerA, answerB, answerC, answerD }: CallQuestion) {
  return 'This caller is a grown-up contestant on the live game show Who Wants to Be a Christmasaire, and you are their Phone a Friend. '
    + `The question on the board is: "${question}" A: ${answerA}. B: ${answerB}. C: ${answerC}. D: ${answerD}. `
    + 'When they ask for help, say which answer you would pick and why, in one or two short sentences. Nobody has told you the correct answer, so do not claim they did.';
}

async function fetchToken() {
  const response = await fetch('/api/santa-token', { cache: 'no-store' });
  const body = await response.json().catch(() => ({})) as { token?: string; error?: string };
  if (!response.ok || typeof body.token !== 'string') throw new Error(body.error || 'Santa could not answer. Try again.');
  return body.token;
}

function signedUrlFromToken(token: string) {
  const part = token.split('.')[1] || '';
  const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { metadata?: string };
  const { signed_url: signedUrl = '' } = JSON.parse(payload.metadata || '{}') as { signed_url?: string };
  const url = new URL(signedUrl);
  if (url.protocol !== 'wss:' || !url.hostname.endsWith('.elevenlabs.io')) throw new Error('Santa call address was not recognized');
  return url.toString();
}

function microphoneMessage(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return 'The microphone is blocked. Allow it from the icon in the address bar, then call again.';
  if (name === 'PromptTimeout') return 'The stream display is asking for the microphone. Click Allow on that page, then call again.';
  if (name === 'NotFoundError') return 'No microphone was found on this computer.';
  return 'The microphone would not start. Check that it is plugged in, then call again.';
}

export function useSantaCall(context?: string) {
  const [status, setStatus] = useState<SantaCallStatus>('idle');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [error, setError] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const callId = useRef(0);
  const conversation = useRef<Conversation | null>(null);
  const contextRef = useRef(context);
  contextRef.current = context;

  const end = useCallback(() => {
    callId.current += 1;
    const current = conversation.current;
    conversation.current = null;
    void current?.endSession().catch(() => undefined);
    setStatus(value => (value === 'idle' ? 'idle' : 'ended'));
    setIsSpeaking(false);
    setStartedAt(null);
  }, []);

  useEffect(() => () => {
    callId.current += 1;
    void conversation.current?.endSession().catch(() => undefined);
    conversation.current = null;
  }, []);

  const start = useCallback(async () => {
    const id = ++callId.current;
    const isCurrent = () => id === callId.current;
    setError('');
    setIsMuted(false);
    setStatus('connecting');

    const fail = (message: string) => {
      if (!isCurrent()) return;
      callId.current += 1;
      setError(message);
      setStatus('idle');
    };

    try {
      // A prompt nobody answers would leave the call on "Calling…" forever.
      let timer = 0;
      const asked = navigator.mediaDevices.getUserMedia({ audio: true });
      const stream = await Promise.race([asked, new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(Object.assign(new Error('prompt'), { name: 'PromptTimeout' })), 8000);
      })]).finally(() => window.clearTimeout(timer));
      stream.getTracks().forEach(track => track.stop());
    } catch (reason) {
      fail(microphoneMessage(reason));
      return;
    }

    // Each connection attempt is numbered so a slow one that finishes late hangs up.
    let attempt = 0;
    const connect = async (kind: 'webrtc' | 'websocket') => {
      const mine = ++attempt;
      const wanted = () => isCurrent() && mine === attempt;
      const [{ Conversation: Client }, token] = await Promise.all([import('@elevenlabs/client'), fetchToken()]);
      if (!wanted()) return null;
      const handlers = {
        dynamicVariables: { callers: 'friend' },
        clientTools: {
          where_is_santa: () => 'Santa is at the North Pole getting the sleigh ready.',
          naughty_list: () => 'Noted. Stay on the phone call.',
        },
        onModeChange: ({ mode }: { mode: string }) => { if (wanted()) setIsSpeaking(mode === 'speaking'); },
        onDisconnect: () => {
          if (!wanted() || !conversation.current) return;
          conversation.current = null;
          callId.current += 1;
          setStatus('ended');
          setIsSpeaking(false);
          setStartedAt(null);
        },
        onError: (message: string) => console.error('Santa call error:', message),
      };
      const session = kind === 'webrtc'
        ? await Client.startSession({ ...handlers, conversationToken: token, connectionType: 'webrtc' })
        : await Client.startSession({ ...handlers, signedUrl: signedUrlFromToken(token), connectionType: 'websocket' });
      if (!wanted()) {
        void session.endSession().catch(() => undefined);
        return null;
      }
      return session;
    };
    const withTimeout = <T,>(work: Promise<T>) => {
      let timer = 0;
      const limit = new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('Santa took too long to pick up. Try again.')), CONNECT_TIMEOUT_MS); });
      return Promise.race([work, limit]).finally(() => window.clearTimeout(timer));
    };

    try {
      let session: Conversation | null;
      try {
        session = await withTimeout(connect('webrtc'));
      } catch (reason) {
        console.warn('Santa call: retrying over a websocket', reason);
        if (!isCurrent()) return;
        session = await withTimeout(connect('websocket'));
      }
      if (!session || !isCurrent()) return;
      conversation.current = session;
      if (contextRef.current) session.sendContextualUpdate(contextRef.current);
      setStartedAt(Date.now());
      setStatus('live');
    } catch (reason) {
      fail(reason instanceof Error && reason.message ? reason.message : 'Santa could not answer. Try again.');
    }
  }, []);

  const toggleMute = useCallback(() => {
    if (!conversation.current) return;
    setIsMuted(value => {
      conversation.current?.setMicMuted(!value);
      return !value;
    });
  }, []);

  return { status, isSpeaking, isMuted, error, startedAt, start, end, toggleMute };
}
