import { useEffect, useRef, useState } from 'react';

const WRONG_CLIP = '/family-feud-wrong.mp3';
const CORRECT_CLIP = '/family-feud-correct.mp3';
const FLASH_MS = 2500;

type ClipName = 'wrong' | 'correct';

function strikeLabel(count: number) {
  const shown = Math.min(count, 3);
  return shown === 1 ? '1 strike' : shown + ' strikes';
}

function StrikeMarks({ count }: { count: number }) {
  const shown = Math.min(Math.max(count, 0), 3);
  return <>
    {Array.from({ length: shown }, (_, index) => <strong key={index} className="feud-strike-mark">X</strong>)}
  </>;
}

export function FeudStrikeFlash({ strikes, revealed }: { strikes: number; revealed: number }) {
  const wrong = useRef<HTMLAudioElement | null>(null);
  const correct = useRef<HTMLAudioElement | null>(null);
  const seenStrikes = useRef<number | null>(null);
  const seenRevealed = useRef<number | null>(null);
  const pending = useRef<ClipName | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const [needsSound, setNeedsSound] = useState(false);

  function clip(name: ClipName) {
    const slot = name === 'wrong' ? wrong : correct;
    if (!slot.current) {
      const element = new Audio(name === 'wrong' ? WRONG_CLIP : CORRECT_CLIP);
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
    const elements = [clip('wrong'), clip('correct')];
    Promise.all(elements.map(element => unlock(element))).catch(() => setNeedsSound(true));
    return () => {
      elements.forEach(element => element.pause());
      wrong.current = null;
      correct.current = null;
    };
  }, []);

  useEffect(() => {
    if (seenStrikes.current === null) {
      seenStrikes.current = strikes;
      return;
    }
    const previous = seenStrikes.current;
    seenStrikes.current = strikes;
    if (strikes <= previous) return;
    setFlash(strikes);
    void playClip('wrong');
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [strikes]);

  useEffect(() => {
    if (seenRevealed.current === null) {
      seenRevealed.current = revealed;
      return;
    }
    const previous = seenRevealed.current;
    seenRevealed.current = revealed;
    if (revealed <= previous) return;
    void playClip('correct');
  }, [revealed]);

  async function enableSound() {
    try {
      await unlock(clip('wrong'));
      await unlock(clip('correct'));
      setNeedsSound(false);
      if (pending.current) await playClip(pending.current);
    } catch {
      setNeedsSound(true);
    }
  }

  const shown = Math.min(Math.max(strikes, 0), 3);

  return <>
    {needsSound && <button type="button" className="feud-enable-sound" title="Enable Family Feud sounds" aria-label="Enable Family Feud sounds" onClick={() => void enableSound()}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path fill="currentColor" d="M3.5 9.5v5h3.8l4.2 3.4V6.1L7.3 9.5H3.5z" />
        <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M16 9.2l4.2 5.6M20.2 9.2 16 14.8" />
      </svg>
    </button>}
    {shown > 0 && <div className="feud-strike-row" role="status" aria-label={strikeLabel(shown)} data-count={shown}>
      <StrikeMarks count={shown} />
    </div>}
    {flash !== null && flash > 0 && <div className="feud-strike-flash" data-count={Math.min(flash, 3)} aria-hidden="true">
      <span className="feud-strike-burst"><StrikeMarks count={flash} /></span>
    </div>}
  </>;
}
