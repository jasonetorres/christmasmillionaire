import { useCallback, useEffect, useRef, useState } from 'react';
import './broadcast.css';

const SPIN_CLIP = '/wheel-spin.mp3';
const DING_CLIP = '/wheel-letter-ding.mp3';

type ClipName = 'spin' | 'ding';

export function WheelBroadcastAudio({ rotation, letters, phrase }: { rotation: number; letters: string[]; phrase: string }) {
  const spinRef = useRef<HTMLAudioElement>(null);
  const dingRef = useRef<HTMLAudioElement>(null);
  const seenRotation = useRef<number | null>(null);
  const seenLetters = useRef<string[] | null>(null);
  const pending = useRef<ClipName | null>(null);
  const [needsSound, setNeedsSound] = useState(false);

  const playClip = useCallback(async (name: ClipName) => {
    const element = name === 'spin' ? spinRef.current : dingRef.current;
    if (!element) return;
    element.muted = false;
    element.volume = 1;
    try { element.currentTime = 0; } catch { /* the file can still start if metadata is not ready */ }
    try {
      await element.play();
      if (pending.current === name) pending.current = null;
      setNeedsSound(false);
    } catch {
      pending.current = name;
      setNeedsSound(true);
    }
  }, []);

  useEffect(() => {
    const resume = () => {
      if (pending.current) void playClip(pending.current);
    };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
    return () => {
      window.removeEventListener('pointerdown', resume);
      window.removeEventListener('keydown', resume);
    };
  }, [playClip]);

  useEffect(() => {
    if (seenRotation.current === null) {
      seenRotation.current = rotation;
      return;
    }
    const previous = seenRotation.current;
    seenRotation.current = rotation;
    if (rotation <= previous) {
      spinRef.current?.pause();
      return;
    }
    void playClip('spin');
  }, [rotation, playClip]);

  useEffect(() => {
    if (seenLetters.current === null) {
      seenLetters.current = letters;
      return;
    }
    const previous = seenLetters.current;
    seenLetters.current = letters;
    const fresh = letters.filter(char => !previous.includes(char));
    if (!fresh.some(char => phrase.includes(char))) return;
    void playClip('ding');
  }, [letters, phrase, playClip]);

  return <>
    <audio ref={spinRef} src={SPIN_CLIP} preload="auto" data-wheel-audio="spin" />
    <audio ref={dingRef} src={DING_CLIP} preload="auto" data-wheel-audio="ding" />
    {needsSound && <button type="button" className="feud-enable-sound" title="Enable Wheel of Winter sounds" aria-label="Enable Wheel of Winter sounds" onClick={() => void playClip(pending.current ?? 'spin')}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M3.5 9.5v5h3.8l4.2 3.4V6.1L7.3 9.5H3.5z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M16 9.2l4.2 5.6M20.2 9.2 16 14.8" />
      </svg>
    </button>}
  </>;
}
