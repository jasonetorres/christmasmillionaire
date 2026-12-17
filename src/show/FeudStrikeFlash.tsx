import { useEffect, useRef, useState } from 'react';

const CLIP = '/family-feud-wrong.mp3';
const FLASH_MS = 2500;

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

export function FeudStrikeFlash({ strikes }: { strikes: number }) {
  const clip = useRef<HTMLAudioElement | null>(null);
  const seen = useRef<number | null>(null);
  const pending = useRef(false);
  const [flash, setFlash] = useState<number | null>(null);
  const [needsSound, setNeedsSound] = useState(false);

  function audio() {
    if (!clip.current) {
      const element = new Audio(CLIP);
      element.preload = 'auto';
      clip.current = element;
    }
    return clip.current;
  }

  async function playClip() {
    const element = audio();
    element.muted = false;
    element.currentTime = 0;
    try {
      await element.play();
      pending.current = false;
      setNeedsSound(false);
    } catch {
      pending.current = true;
      setNeedsSound(true);
    }
  }

  useEffect(() => {
    const element = audio();
    element.muted = true;
    element.play().then(() => {
      element.pause();
      element.currentTime = 0;
      element.muted = false;
    }).catch(() => setNeedsSound(true));
    return () => {
      element.pause();
      clip.current = null;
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
    void playClip();
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [strikes]);

  async function enableSound() {
    const element = audio();
    element.muted = true;
    try {
      await element.play();
      element.pause();
      element.currentTime = 0;
      element.muted = false;
      setNeedsSound(false);
      if (pending.current) await playClip();
    } catch {
      setNeedsSound(true);
    }
  }

  const shown = Math.min(Math.max(strikes, 0), 3);

  return <>
    {needsSound && <button type="button" className="feud-enable-sound" title="Enable strike sound" aria-label="Enable strike sound" onClick={() => void enableSound()}>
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
