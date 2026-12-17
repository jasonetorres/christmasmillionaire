import { FormEvent, useEffect, useRef, useState } from 'react';
import { getActorKey } from '../lib/audience';
import { fetchHostPlayalong, fetchPlayalong, hostPulse, money, Playalong, playKey, PlayTally, submitPlayalong } from './playalong';
import type { VoteCounts } from '../lib/api';

const COPY = {
  price: { kicker: 'THE PRICE IS MERRY', title: 'Guess the price', intro: 'Lock a bid without going over. The show reveals the price on the board.' },
  feud: { kicker: 'HOLIDAY FAMILY FEUD', title: 'Name something', intro: 'Send one answer for the survey. The host still runs the board.' },
  wheel: { kicker: 'WHEEL OF WINTER', title: 'Call a letter', intro: 'Pick the letter you want this team to call.' },
  deal: { kicker: 'DEAL OR NO SLEIGH', title: 'Banker is calling', intro: 'Vote with the studio. The player still makes the call.' },
  sleigh: { kicker: 'SLEIGH WHAT?', title: 'Make the guest laugh', intro: 'You write it. Everyone votes. The guest picks the winner.' },
} as const;

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

function crowdLine(data: Playalong) {
  const count = data.tally.count || 0;
  if (data.gameId === 'wheel') {
    const top = Object.entries(data.tally.letters || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (!top) return 'No audience calls yet.';
    return 'Crowd leans toward ' + top[0] + ' · ' + count + (count === 1 ? ' call' : ' calls');
  }
  if (data.gameId === 'deal') {
    const deal = data.tally.deal || 0;
    const pass = data.tally.no || 0;
    const total = deal + pass;
    if (!total) return 'Nobody has voted on this offer yet.';
    return 'Deal ' + Math.round(deal / total * 100) + '% · No deal ' + Math.round(pass / total * 100) + '%';
  }
  if (!count) return '';
  if (data.gameId === 'sleigh') return data.board.phase === 'vote' ? count + (count === 1 ? ' vote is in.' : ' votes are in.') : count + (count === 1 ? ' answer is in.' : ' answers are in.');
  if (data.gameId === 'price') return count + (count === 1 ? ' bid is in.' : ' bids are in.');
  return count + (count === 1 ? ' guess is in.' : ' guesses are in.');
}

export function PlayalongPanel({ onActive }: { onActive?: (active: boolean) => void }) {
  const [data, setData] = useState<Playalong | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const actorKey = getActorKey();
  const latest = useRef<Playalong | null>(null);
  latest.current = data;

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const next = await fetchPlayalong();
        // Ask for this phone's own answer only when the question has changed.
        const known = latest.current;
        const full = known && playKey(known) === playKey(next) ? next : await fetchPlayalong(actorKey);
        if (!mounted) return;
        setData(current => {
          const own = full === next ? (current && playKey(current) === playKey(next) ? current.mine : null) : full.mine;
          return { ...full, mine: own };
        });
      } catch {
        // Keep the last board. The next poll retries.
      }
    };
    void load();
    const timer = window.setInterval(load, 2000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [actorKey]);

  useEffect(() => {
    onActive?.(Boolean(data && data.gameId !== 'idle'));
  }, [data, onActive]);

  async function send(action: string, value: string, name = '') {
    setBusy(true);
    setNotice('');
    try {
      setData(await submitPlayalong(actorKey, action, value, name));
      setDraft('');
      setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not send that.');
    } finally {
      window.setTimeout(() => setBusy(false), 900);
    }
  }

  if (!data || data.gameId === 'idle') {
    return <>
      <p className="studio-kicker">THE CROWD IS PART OF THE SHOW</p>
      <h1>Send a little joy<br />to the stream.</h1>
      <p className="stream-audience-intro">Choose a reaction. It’ll fly across the live display for everyone to see.</p>
    </>;
  }

  if (data.gameId === 'millionaire') {
    return <>
      <p className="studio-kicker">CHRISTMAS MILLIONAIRE</p>
      <h1>The poll opens with Ask the Audience.</h1>
      <p className="stream-audience-intro">When the host uses that lifeline, the choices show up here. Until then, send a reaction.</p>
    </>;
  }

  const copy = COPY[data.gameId];
  const board = data.board;
  const mine = data.mine?.value || '';

  function onText(event: FormEvent<HTMLFormElement>, action: string, value: string) {
    event.preventDefault();
    if (value.trim()) void send(action, value.trim());
  }

  return <section className="stream-play" aria-label={copy.kicker}>
    <p className="studio-kicker">{copy.kicker}</p>
    <h1>{copy.title}</h1>
    <p className="stream-audience-intro">{copy.intro}</p>
    {data.gameId === 'price' && <PricePlay board={board} mine={mine} draft={draft} setDraft={setDraft} busy={busy} onSubmit={(event) => onText(event, 'bid', dollarsToCents(draft))} />}
    {data.gameId === 'feud' && <FeudPlay board={board} mine={mine} draft={draft} setDraft={setDraft} busy={busy} onSubmit={(event) => onText(event, 'guess', draft)} />}
    {data.gameId === 'wheel' && <WheelPlay board={board} mine={mine} busy={busy} onLetter={(letter) => void send('letter', letter)} />}
    {data.gameId === 'deal' && <DealPlay board={board} mine={mine} tally={data.tally} busy={busy} onCall={(call) => void send('call', call)} />}
    {data.gameId === 'sleigh' && <SleighPlay key={playKey(data)} board={board} mine={mine} busy={busy} onSend={(action, value, name) => void send(action, value, name)} />}
    <p className="stream-play-crowd">{notice || crowdLine(data)}</p>
  </section>;
}

function dollarsToCents(input: string) {
  const cents = Math.round(Number(input) * 100);
  return Number.isFinite(cents) ? String(cents) : '';
}

function PricePlay({ board, mine, draft, setDraft, busy, onSubmit }: {
  board: Playalong['board'];
  mine: string;
  draft: string;
  setDraft: (value: string) => void;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const bid = mine ? Number(mine) : null;
  const revealed = Boolean(board.settled && board.price != null && bid != null);
  let result = '';
  if (revealed && bid != null && board.price != null) {
    if (bid === board.price) result = 'Exact price, ' + money(board.price) + '.';
    else if (bid < board.price) result = 'The price is ' + money(board.price) + '. You were under by ' + money(board.price - bid) + '.';
    else result = 'The price is ' + money(board.price) + '. You went over by ' + money(bid - board.price) + '.';
  }
  return <>
    <p className="stream-play-prompt">{board.item || 'Waiting for the next item.'}</p>
    {bid != null && <p className="stream-play-mine">Your bid: {money(bid)}</p>}
    {result && <p className="stream-play-result">{result}</p>}
    {!board.settled && <form className="stream-play-form" onSubmit={onSubmit}>
      <label>Your bid
        <input inputMode="decimal" min="0" step="0.01" required value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="0.00" />
      </label>
      <button type="submit" disabled={busy || !draft.trim()}>Lock bid</button>
    </form>}
  </>;
}

function FeudPlay({ board, mine, draft, setDraft, busy, onSubmit }: {
  board: Playalong['board'];
  mine: string;
  draft: string;
  setDraft: (value: string) => void;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <>
    <p className="stream-play-prompt">{board.prompt || 'Waiting for the next survey.'}</p>
    {board.total ? <p className="stream-play-meta">{board.revealed || 0} of {board.total} answers are on the board.</p> : null}
    {mine && <p className="stream-play-mine">Your answer: {mine}</p>}
    {!board.settled && <form className="stream-play-form" onSubmit={onSubmit}>
      <label>Your answer
        <input maxLength={40} required value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="One survey answer" />
      </label>
      <button type="submit" disabled={busy || draft.trim().length < 2}>Send answer</button>
    </form>}
  </>;
}

function WheelPlay({ board, mine, busy, onLetter }: {
  board: Playalong['board'];
  mine: string;
  busy: boolean;
  onLetter: (letter: string) => void;
}) {
  const called = new Set(board.called || []);
  return <>
    <p className="stream-play-prompt">{board.category || 'Waiting for the puzzle.'}</p>
    {(board.called || []).length > 0 && <p className="stream-play-meta">Already called: {(board.called || []).join(' · ')}</p>}
    {mine && <p className="stream-play-mine">You are calling {mine}.</p>}
    {!board.solved && <div className="stream-letter-grid">
      {LETTERS.map((letter) => <button key={letter} type="button" className={mine === letter ? 'is-selected' : ''} disabled={busy || called.has(letter)} onClick={() => onLetter(letter)}>{letter}</button>)}
    </div>}
    {board.solved && <p className="stream-play-result">This puzzle is solved.</p>}
  </>;
}

function DealPlay({ board, mine, tally, busy, onCall }: {
  board: Playalong['board'];
  mine: string;
  tally: PlayTally;
  busy: boolean;
  onCall: (call: 'deal' | 'no') => void;
}) {
  const open = board.phase === 'offer' && board.offer != null;
  const deal = tally.deal || 0;
  const pass = tally.no || 0;
  const total = deal + pass;
  const dealPct = total ? Math.round(deal / total * 100) : 0;
  return <>
    <p className="stream-play-prompt">{open && board.offer != null ? 'Banker offers ' + money(board.offer) : board.phase === 'done' && board.prize != null ? 'The player takes home ' + money(board.prize) : 'Waiting for the banker.'}</p>
    {open && <div className="stream-deal-buttons">
      <button type="button" className={mine === 'deal' ? 'is-selected' : ''} disabled={busy} onClick={() => onCall('deal')}>Deal</button>
      <button type="button" className={'is-no' + (mine === 'no' ? ' is-selected' : '')} disabled={busy} onClick={() => onCall('no')}>No deal</button>
    </div>}
    {open && total > 0 && <div className="stream-split" aria-hidden="true"><span style={{ width: dealPct + '%' }} /></div>}
  </>;
}

const NAME_KEY = 'north-pole-player-name-v1';

function SleighPlay({ board, mine, busy, onSend }: {
  board: Playalong['board'];
  mine: string;
  busy: boolean;
  onSend: (action: string, value: string, name?: string) => void;
}) {
  const [idea, setIdea] = useState('');
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } });
  const [picks, setPicks] = useState<number[]>([]);
  const ballot = board.ballot || [];
  const finalists = board.finalists || [];
  const winner = board.winner == null ? null : ballot[board.winner];
  const voted = mine ? mine.split(',').map(Number) : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (idea.trim().length < 2) return;
    try { localStorage.setItem(NAME_KEY, name.trim()); } catch { /* the name still goes with this idea */ }
    onSend('idea', idea.trim(), name.trim());
    setIdea('');
  }
  const toggle = (index: number) => setPicks(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index].slice(-2));

  return <>
    <p className="stream-play-prompt">{board.prompt}</p>
    {board.phase === 'ready' && <p className="stream-play-mine">Start thinking. You can send your answer in a moment.</p>}
    {board.phase === 'write' && <>
      {mine && <p className="stream-play-mine">You sent: {mine}</p>}
      <form className="stream-play-form" onSubmit={submit}>
        <label>{mine ? 'Got a better one?' : 'Your answer'}
          <input maxLength={80} required value={idea} onChange={event => setIdea(event.target.value)} placeholder="Make it funny" />
        </label>
        <label>Name for the screen (optional)
          <input maxLength={24} value={name} onChange={event => setName(event.target.value)} autoComplete="nickname" placeholder="First name or handle" />
        </label>
        <button type="submit" className="is-main" disabled={busy || idea.trim().length < 2}>{mine ? 'Swap my answer' : 'Send it'}</button>
      </form>
    </>}
    {board.phase === 'vote' && (voted.length
      ? <>
        <p className="stream-play-result">Your two picks are in.</p>
        {voted.map(index => <p className="stream-play-mine" key={index}>{ballot[index]?.text}</p>)}
      </>
      : <>
        <p className="stream-play-meta">Tap your two favorites.</p>
        <div className="stream-poll-list stream-sleigh-list">
          {ballot.map((item, index) => <button key={index} type="button" aria-pressed={picks.includes(index)} className={picks.includes(index) ? 'is-selected' : ''} onClick={() => toggle(index)}><b>{picks.includes(index) ? '✓' : index + 1}</b><span>{item.text}</span></button>)}
        </div>
        <div className="stream-play-form"><button type="button" className="is-main" disabled={busy || picks.length !== 2} onClick={() => onSend('vote', picks.join(','))}>{picks.length === 2 ? 'Send my two picks' : 'Pick ' + (2 - picks.length) + (picks.length ? ' more' : '')}</button></div>
      </>)}
    {board.phase === 'final' && <>
      <p className="stream-play-result">The guest is choosing. Sway them with a reaction!</p>
      {finalists.map(index => <p className="stream-play-mine" key={index}>{ballot[index]?.text}</p>)}
    </>}
    {board.phase === 'won' && winner && <p className="stream-play-result">The guest picked: {winner.text}{winner.name ? ' — ' + winner.name : ''}</p>}
  </>;
}

export function AudiencePoll({ question, choices, votes, voted, busy, notice, onVote }: {
  question: string;
  choices: { letter: 'A' | 'B' | 'C' | 'D'; text: string }[];
  votes: VoteCounts;
  voted: boolean;
  busy: boolean;
  notice: string;
  onVote: (letter: 'A' | 'B' | 'C' | 'D') => void;
}) {
  const total = votes.A + votes.B + votes.C + votes.D;
  const percent = (count: number) => (total ? Math.round((count / total) * 100) : 0);
  return <section className="stream-play stream-poll" aria-label="Ask the Audience">
    <p className="studio-kicker">CHRISTMAS MILLIONAIRE</p>
    <h1>Ask the audience</h1>
    <p className="stream-play-prompt">{question}</p>
    {voted ? <div className="stream-poll-results">
      {choices.map((choice) => <div key={choice.letter}>
        <div className="stream-poll-result-top"><b>{choice.letter}</b><span>{choice.text}</span><strong>{percent(votes[choice.letter])}%</strong></div>
        <div className="stream-poll-track"><i style={{ width: percent(votes[choice.letter]) + '%' }} /></div>
      </div>)}
    </div> : <div className="stream-poll-list">
      {choices.map((choice) => <button key={choice.letter} type="button" disabled={busy} onClick={() => onVote(choice.letter)}>
        <b>{choice.letter}</b><span>{choice.text}</span>
      </button>)}
    </div>}
    <p className="stream-play-crowd">{notice || (voted ? 'Your vote is on the board.' : 'One vote. The board shows the same split.')}</p>
  </section>;
}

export function PlayalongHostPulse({ gameId }: { gameId: string }) {
  const [line, setLine] = useState('');
  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchHostPlayalong();
        if (mounted) setLine(hostPulse(gameId, data));
      } catch {
        if (mounted) setLine('');
      }
    };
    void load();
    const timer = window.setInterval(load, 2000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [gameId]);
  if (!line) return null;
  return <p className="np-audience-pulse" role="status">{line}</p>;
}
