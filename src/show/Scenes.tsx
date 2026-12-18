import { useEffect, useState } from 'react';
import './scenes.css';

function Hills() {
  const trees = [[3, 0.9], [8, 0.6], [14, 1.1], [22, 0.55], [30, 0.7], [62, 0.6], [70, 0.8], [79, 0.55], [86, 1.15], [93, 0.75], [97, 1.3]];
  return <div className="scene-land" aria-hidden="true">
    <div className="scene-hill scene-hill-back" />
    <div className="scene-hill scene-hill-mid" />
    {trees.map(([left, size], i) => <span key={i} className="scene-tree" style={{ left: left + '%', transform: `scale(${size})` }}><i /><i /><i /></span>)}
    <div className="scene-hill scene-hill-front" />
  </div>;
}

/** Full-screen bits for the stream display. The play-along QR stays up on top. */
export function BrbScene() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const clock = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  return <div className="scene scene-brb" role="img" aria-label="Be right back. Even Santa poops.">
    <div className="scene-snow" aria-hidden="true">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: (i * 37) % 100 + '%', animationDelay: -(i * 0.73 % 9) + 's', animationDuration: 6 + (i % 5) + 's' }} />)}</div>
    <div className="brb-copy">
      <p className="scene-kicker">✦ Be right back</p>
      <h1>Even Santa<br />poops.</h1>
      <p className="brb-sub">Jason stepped away for a minute. Scan the code and keep playing.</p>
      <p className="brb-clock" aria-hidden="true">Occupied for {clock}</p>
    </div>
    <Hills />
    <div className="outhouse" aria-hidden="true">
      <div className="outhouse-steam"><i /><i /><i /></div>
      <div className="outhouse-roof" />
      <div className="outhouse-body">
        <div className="outhouse-door">
          <span className="outhouse-moon">☾</span>
          <span className="outhouse-hat">🎅</span>
          <span className="outhouse-sign">OCCUPIED</span>
        </div>
      </div>
      <div className="outhouse-paper">🧻</div>
      <div className="outhouse-drift" />
    </div>
  </div>;
}

export function OutroScene({ sponsors }: { sponsors: string[] }) {
  return <div className="scene scene-outro" role="img" aria-label="That's a wrap. Thanks for watching.">
    <div className="scene-snow" aria-hidden="true">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: (i * 41) % 100 + '%', animationDelay: -(i * 0.61 % 9) + 's', animationDuration: 7 + (i % 4) + 's' }} />)}</div>
    <Hills />
    <div className="outro-sun" aria-hidden="true" />
    <div className="cabin" aria-hidden="true"><div className="cabin-smoke"><i /><i /><i /></div><div className="cabin-chimney" /><div className="cabin-roof" /><div className="cabin-body"><span className="cabin-door" /><span className="cabin-window" /></div><span className="cabin-gifts">🎁🎁</span></div>
    <div className="outro-sleigh" aria-hidden="true">🦌🦌🦌🛷</div>
    <div className="outro-copy">
      <p className="scene-kicker">✦ That’s a wrap</p>
      <h1>Thanks for<br />hanging out!</h1>
      <p className="outro-sub">Every dollar today goes to charity. Merry Christmas, and thanks for a great birthday.</p>
      {sponsors.length > 0 && <div className="outro-credits"><span>Made possible by</span><p>{sponsors.join(' · ')}</p></div>}
      <strong className="outro-sign">— Jason</strong>
    </div>
  </div>;
}

const CHEERS_MS = 9000;

/** Pops over whatever is on screen for a few seconds after the host hits Cheers. */
export function CheersOverlay({ at }: { at?: number | null }) {
  const [now, setNow] = useState(Date.now());
  const showing = Boolean(at) && now - (at as number) < CHEERS_MS && now - (at as number) > -5000;
  useEffect(() => {
    if (!at) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    const stop = window.setTimeout(() => window.clearInterval(timer), CHEERS_MS + 1000);
    return () => { window.clearInterval(timer); window.clearTimeout(stop); };
  }, [at]);
  if (!showing) return null;
  return <div className="cheers" key={at} role="img" aria-label="Cheers! Top of the hour.">
    <div className="cheers-card">
      <div className="cheers-mug" aria-hidden="true">
        <div className="cheers-foam"><i /><i /><i /><i /></div>
        <div className="cheers-glass"><div className="cheers-beer">{Array.from({ length: 10 }, (_, i) => <b key={i} style={{ left: 8 + (i * 9) % 80 + '%', animationDelay: -(i * 0.37) + 's' }} />)}</div><span className="cheers-frost" /></div>
        <div className="cheers-handle" />
        <div className="cheers-drip" />
      </div>
      <div className="cheers-copy">
        <p>✦ Top of the hour</p>
        <strong>Cheers!</strong>
        <span>Crack a cold one with us.</span>
      </div>
    </div>
  </div>;
}
