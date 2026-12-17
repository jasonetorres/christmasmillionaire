import type { ReactNode } from 'react';
import { BroadcastStageShell, needsStageShell } from './BroadcastStage';
import './broadcast.css';

interface BroadcastFrameProps {
  game: string;
  title: string;
  detail: string;
  children: ReactNode;
  scores?: ReactNode;
}

export function BroadcastFrame({ game, title, detail, children, scores }: BroadcastFrameProps) {
  if (needsStageShell()) return <BroadcastStageShell />;
  const embedded = new URLSearchParams(window.location.search).has('embed');
  return (
    <main className={'broadcast broadcast--' + game + (embedded ? ' broadcast--embedded' : ' broadcast--shared')}>
      <div className="broadcast-snow" aria-hidden="true" />
      <header className="broadcast-header">
        <div>
          <p className="broadcast-brand"><span aria-hidden="true">✦</span> North Pole Dispatch</p>
          <h1>{title}</h1>
        </div>
        {scores}
        <p className="broadcast-detail">{detail}</p>
      </header>
      <div className="broadcast-floor">
        <div className="broadcast-stage">{children}</div>
      </div>
    </main>
  );
}
