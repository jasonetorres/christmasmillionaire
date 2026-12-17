import { FormEvent, useEffect, useState } from 'react';
import { Confetti } from './Giveaway';
import { sleighPrompts } from './catalog';
import { fetchHostPlayalong, fetchPlayalong, SleighBoard, SleighIdea } from './playalong';
import './sleigh.css';

const WRITE_MS = 60000;
const VOTE_MS = 30000;
const MIN_BALLOT = 3;
const MAX_BALLOT = 6;
const promptFor = (round: number) => sleighPrompts[round % sleighPrompts.length];
const share = (votes: number[], index: number) => {
  const total = votes.reduce((sum, count) => sum + count, 0);
  return total ? Math.round((votes[index] || 0) / total * 100) : 0;
};
const sameIdea = (a: SleighIdea, b: SleighIdea) => a.text === b.text && a.name === b.name;

function useSecondsLeft(endsAt: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function SleighDisplay({ round, epoch, sleigh }: { round: number; epoch: number; sleigh: SleighBoard }) {
  const { phase, ballot, votes, finalists, winner, endsAt } = sleigh;
  const left = useSecondsLeft(endsAt);
  const [count, setCount] = useState(0);
  const counting = phase === 'write' || phase === 'vote';

  useEffect(() => {
    setCount(0);
    if (!counting) return undefined;
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchPlayalong();
        if (mounted && data.gameId === 'sleigh' && data.epoch === epoch && data.board.phase === phase) setCount(data.tally.count || 0);
      } catch { /* keep the last count */ }
    };
    void load();
    const timer = window.setInterval(load, 1500);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [counting, epoch, phase]);

  const won = phase === 'won' && winner !== null ? ballot[winner] : null;
  const clock = left === null ? '' : left ? left + 's' : 'Time!';
  return <div className={'sleigh sleigh--' + phase}>
    <h2>{promptFor(round)}</h2>
    {phase === 'ready' && <p className="sleigh-call">Phones out. Scan the code and get ready.</p>}
    {phase === 'write' && <>
      <p className="sleigh-call">Send your funniest answer</p>
      <div className="sleigh-counters"><div><strong>{count}</strong><span>{count === 1 ? 'answer in' : 'answers in'}</span></div><div><strong>{clock}</strong><span>on the clock</span></div></div>
    </>}
    {phase === 'vote' && <>
      <ol className="sleigh-ballot">{ballot.map((idea, index) => <li key={index}><b>{index + 1}</b><span>{idea.text}</span></li>)}</ol>
      <p className="sleigh-call">Vote for your two favorites · {count} {count === 1 ? 'vote' : 'votes'} · {clock}</p>
    </>}
    {phase === 'final' && <>
      <div className="sleigh-finalists">{finalists.map((index, i) => <div key={index}><b>{i ? 'B' : 'A'}</b><p>{ballot[index]?.text}</p><span>{share(votes, index)}% of the crowd’s picks</span></div>)}</div>
      <p className="sleigh-call">The guest picks the winner</p>
    </>}
    {won && <div className="sleigh-winner"><Confetti /><span>The guest’s pick</span><p>{won.text}</p><strong>{won.name || 'Somebody in chat'}</strong></div>}
  </div>;
}

export function SleighHost({ round, epoch, sleigh, onChange, onSkip }: {
  round: number;
  epoch: number;
  sleigh: SleighBoard;
  onChange: (changes: Partial<SleighBoard>) => void;
  onSkip: () => void;
}) {
  const { phase, ballot, votes, finalists, winner, endsAt } = sleigh;
  const left = useSecondsLeft(endsAt);
  const [ideas, setIdeas] = useState<SleighIdea[]>([]);
  const [live, setLive] = useState<number[]>([]);
  const [count, setCount] = useState(0);
  const [linked, setLinked] = useState(true);
  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const collecting = phase === 'write' || phase === 'vote';

  useEffect(() => {
    if (!collecting) return undefined;
    let mounted = true;
    const load = async () => {
      try {
        const data = await fetchHostPlayalong();
        if (!mounted) return;
        setLinked(Boolean(data.host));
        if (data.gameId !== 'sleigh' || data.epoch !== epoch || data.board.phase !== phase) return;
        setCount(data.tally.count || 0);
        if (data.host?.ideas) setIdeas(data.host.ideas);
        if (data.host?.votes) setLive(data.host.votes);
      } catch { if (mounted) setLinked(false); }
    };
    void load();
    const timer = window.setInterval(load, 1500);
    return () => { mounted = false; window.clearInterval(timer); };
  }, [collecting, epoch, phase]);

  function toggle(idea: SleighIdea) {
    const on = ballot.some(item => sameIdea(item, idea));
    if (!on && ballot.length >= MAX_BALLOT) return;
    onChange({ ballot: on ? ballot.filter(item => !sameIdea(item, idea)) : [...ballot, idea] });
  }

  function addIdea(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2 || ballot.length >= MAX_BALLOT) return;
    toggle({ text: text.trim(), name: name.trim() });
    setText('');
    setName('');
  }

  async function finishVote() {
    let final = live;
    try { final = (await fetchHostPlayalong()).host?.votes ?? live; } catch { /* use the last count on this panel */ }
    const counts = ballot.map((_, index) => final[index] || 0);
    // A tie is settled by chance, not by who was listed first.
    const order = counts.map((votesFor, index) => ({ index, votesFor, coin: Math.random() })).sort((a, b) => b.votesFor - a.votesFor || a.coin - b.coin);
    setNote(order[2] && order[1].votesFor === order[2].votesFor ? 'There was a tie for the last spot, so it went to a coin toss.' : '');
    onChange({ phase: 'final', votes: counts, finalists: order.slice(0, 2).map(item => item.index), endsAt: null });
  }

  const clock = left === null ? '' : left ? ' · ' + left + 's left' : ' · Time’s up';
  return <div className="sleigh-host">
    <h2>{promptFor(round)}</h2>
    {collecting && !linked && <p role="alert"><strong>Phones aren’t connected.</strong> Save the stream host code lower on the show control page.</p>}

    {phase === 'ready' && <div className="np-actions">
      <button type="button" className="np-button" onClick={() => onChange({ phase: 'write', endsAt: Date.now() + WRITE_MS })}>Open answers</button>
      <button type="button" className="np-button np-secondary" onClick={onSkip}>Skip this prompt</button>
    </div>}

    {phase === 'write' && <>
      <p className="np-label">{count} in{clock} · {ballot.length} on the ballot</p>
      <div className="np-actions">
        <button type="button" className="np-button" disabled={ballot.length < MIN_BALLOT} onClick={() => { setNote(''); setLive([]); setCount(0); onChange({ phase: 'vote', endsAt: Date.now() + VOTE_MS }); }}>{ballot.length < MIN_BALLOT ? 'Tap ' + (MIN_BALLOT - ballot.length) + ' more below' : 'Start the vote'}</button>
      </div>
      <p>Only you can see these. Tap 3 to 6 for the ballot.</p>
      <div className="sleigh-ideas">
        {ballot.filter(item => !ideas.some(idea => sameIdea(idea, item))).concat(ideas).map((idea, index) => {
          const on = ballot.some(item => sameIdea(item, idea));
          return <button key={index} type="button" aria-pressed={on} disabled={!on && ballot.length >= MAX_BALLOT} onClick={() => toggle(idea)}><b>{on ? '✓' : '+'}</b><span>{idea.text}{idea.name && <small>{idea.name}</small>}</span></button>;
        })}
      </div>
      <form className="np-actions" onSubmit={addIdea}>
        <label>Add one from chat <input value={text} maxLength={80} onChange={event => setText(event.target.value)} /></label>
        <label>Who said it <input value={name} maxLength={24} onChange={event => setName(event.target.value)} /></label>
        <button className="np-button np-secondary" disabled={text.trim().length < 2 || ballot.length >= MAX_BALLOT}>Add</button>
      </form>
    </>}

    {phase === 'vote' && <>
      <p className="np-label">{count} {count === 1 ? 'vote' : 'votes'}{clock}</p>
      <ol className="sleigh-tally">{ballot.map((idea, index) => <li key={index}><span>{idea.text}</span><strong>{live[index] || 0}</strong></li>)}</ol>
      <button type="button" className="np-button" onClick={() => void finishVote()}>Send the top two to the guest</button>
    </>}

    {phase === 'final' && <>
      <p>Ask the guest, then tap their pick.</p>
      <div className="np-actions">{finalists.map((index, i) => <button type="button" className="np-button" key={index} onClick={() => onChange({ phase: 'won', winner: index })}>{i ? 'B' : 'A'} · {ballot[index]?.text} ({votes[index] || 0})</button>)}</div>
    </>}

    {phase === 'won' && winner !== null && <>
      <p className="np-result">{ballot[winner]?.text}</p>
      <p>{ballot[winner]?.name ? 'Written by ' + ballot[winner].name + '.' : 'They didn’t leave a name.'}</p>
      <button type="button" className="np-button" onClick={onSkip}>Next prompt</button>
    </>}
    {note && <p role="status">{note}</p>}
  </div>;
}
