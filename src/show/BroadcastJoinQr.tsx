import { QRCodeSVG } from 'qrcode.react';

export function audiencePath(game: string) {
  return game === 'millionaire' ? '/vote' : '/react';
}

export function BroadcastJoinQr({ game }: { game: string }) {
  const path = audiencePath(game);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const host = typeof window === 'undefined' ? '' : window.location.host;
  const url = origin + path;
  const shortUrl = (host || path) + (host ? path : '');

  return (
    <aside className="broadcast-join" aria-label="Scan to play along">
      <QRCodeSVG value={url || path} size={96} bgColor="#fffbed" fgColor="#254f55" level="M" />
      <p>Scan to play along</p>
      <small>{shortUrl}</small>
    </aside>
  );
}
