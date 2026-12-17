import { useEffect, useRef, useState } from 'react';

const BUZZ_SECONDS = 0.8;
const FLASH_MS = 1500;

function audioConstructor() {
  return window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

function buzz(context: AudioContext) {
  const now = context.currentTime;
  const master = context.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
  master.gain.setValueAtTime(0.24, now + 0.62);
  master.gain.exponentialRampToValueAtTime(0.0001, now + BUZZ_SECONDS);
  master.connect(context.destination);

  const tone = (frequency: number, type: OscillatorType, gain: number) => {
    const osc = context.createOscillator();
    const amp = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.linearRampToValueAtTime(frequency * 0.7, now + BUZZ_SECONDS);
    amp.gain.value = gain;
    osc.connect(amp).connect(master);
    osc.start(now);
    osc.stop(now + BUZZ_SECONDS + 0.02);
  };

  tone(86, 'sawtooth', 0.7);
  tone(124, 'square', 0.35);
  tone(47, 'triangle', 0.45);
}

export function FeudStrikeFlash({ strikes }: { strikes: number }) {
  const context = useRef<AudioContext | null>(null);
  const seen = useRef<number | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [needsSound, setNeedsSound] = useState(false);

  function ensureContext() {
    if (context.current) return context.current;
    const AudioContextType = audioConstructor();
    if (!AudioContextType) return null;
    context.current = new AudioContextType();
    return context.current;
  }

  async function play() {
    const audio = ensureContext();
    if (!audio) return;
    if (audio.state === 'suspended') {
      try { await audio.resume(); } catch { /* the click handler retries */ }
    }
    if (audio.state !== 'running') {
      setNeedsSound(true);
      return;
    }
    buzz(audio);
  }

  useEffect(() => {
    const audio = ensureContext();
    if (audio && audio.state === 'suspended') setNeedsSound(true);
    return () => {
      void audio?.close();
      context.current = null;
    };
  }, []);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = strikes;
      return;
    }
    const previous = seen.current;
    seen.current = strikes;
    if (strikes <= previous) return;
    setFlash(strikes);
    void play();
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [strikes]);

  async function enableSound() {
    const audio = ensureContext();
    if (!audio) return;
    try { await audio.resume(); } catch { /* stay on the prompt if the browser still blocks it */ }
    if (audio.state === 'running') setNeedsSound(false);
  }

  return <>
    {needsSound && <button type="button" className="feud-enable-sound" title="Enable strike sound" aria-label="Enable strike sound" onClick={() => void enableSound()}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M3.5 9.5v5h3.8l4.2 3.4V6.1L7.3 9.5H3.5z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M16 9.2l4.2 5.6M20.2 9.2 16 14.8" />
      </svg>
    </button>}
    {flash !== null && flash > 0 && <div className="feud-strike-flash" role="status" aria-label={flash === 1 ? '1 strike' : flash + ' strikes'}>
      <strong className="feud-strike-mark" data-count={Math.min(flash, 3)}>{'X'.repeat(Math.min(flash, 3))}</strong>
    </div>}
  </>;
}
