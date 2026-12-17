import { useEffect, useRef, useState } from 'react';

const SPIN_CLIP = '/wheel-spin.mp3';
const DING_CLIP = '/wheel-letter-ding.mp3';

type ClipName = 'spin' | 'ding';

export function WheelBroadcastAudio({ rotation, letters, phrase }: { rotation: number; letters: string[]; phrase: string }) {
  const spin = useRef<HTMLAudioElement | null>(null);
  const ding = useRef<HTMLAudioElement | null>(null);
  const seenRotation = useRef<number | null>(null);
  const seenLetters = useRef<string[] | null>(null);
  const pending = useRef<ClipName | null>(null);
  const [needsSound, setNeedsSound] = useState(false);

  function clip(name: ClipName) {
    const slot = name === 'spin' ? spin : ding;
    if (!slot.current) {
      const element = new Audio(name === 'spin' ? SPIN_CLIP : DING_CLIP);
      element.preload = 'auto';
      slot.current = element;
    }
    return slot.current;
  }

  async function unlock(element: HTMLAudioElement) {
    element.muted = true;
    await element.play();
    element.pause();
    element.currentTime = 0;
    element.muted = false;
  }

  async function playClip(name: ClipName) {
    const element = clip(name);
    element.muted = false;
    element.currentTime = 0;
    try {
      await element.play();
      if (pending.current === name) pending.current = null;
      setNeedsSound(false);
    } catch {
      pending.current = name;
      setNeedsSound(true);
    }
  }

  useEffect(() => {
    const elements = [clip('spin'), clip('ding')];
    Promise.all(elements.map(element => unlock(element))).catch(() => setNeedsSound(true));
    return () => {
      elements.forEach(element => element.pause());
      spin.current = null;
      ding.current = null;
    };
  }, []);

  useEffect(() => {
    if (seenRotation.current === null) {
      seenRotation.current = rotation;
      return;
    }
    const previous = seenRotation.current;
    seenRotation.current = rotation;
    if (rotation === previous) return;
    void playClip('spin');
  }, [rotation]);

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
  }, [letters, phrase]);

  async function enableSound() {
    try {
      await unlock(clip('spin'));
      await unlock(clip('ding'));
      setNeedsSound(false);
      if (pending.current) await playClip(pending.current);
    } catch {
      setNeedsSound(true);
    }
  }

  if (!needsSound) return null;
  return <button type="button" className="feud-enable-sound" title="Enable Wheel of Winter sounds" aria-label="Enable Wheel of Winter sounds" onClick={() => void enableSound()}>
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path fill="currentColor" d="M3.5 9.5v5h3.8l4.2 3.4V6.1L7.3 9.5H3.5z" />
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M16 9.2l4.2 5.6M20.2 9.2 16 14.8" />
    </svg>
  </button>;
}
