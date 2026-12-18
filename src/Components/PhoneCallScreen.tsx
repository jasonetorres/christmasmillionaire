import { Phone } from 'lucide-react';
import { contestantContext } from '../lib/santaCall';
import { SantaCallControls, useSantaRemote } from './SantaCallControls';

interface PhoneCallScreenProps {
  questionData: {
    question: string;
    answerA: string;
    answerB: string;
    answerC: string;
    answerD: string;
    correctAnswer: string;
  };
  onEnd: () => void;
  isHost?: boolean;
}

export function PhoneCallScreen({ questionData, onEnd, isHost = false }: PhoneCallScreenProps) {
  if (isHost) {
    return <HostPhoneCall onEnd={onEnd} />;
  }

  return <LivePhoneCall questionData={questionData} onEnd={onEnd} />;
}

function HostPhoneCall({ onEnd }: { onEnd: () => void }) {
  const { report, command } = useSantaRemote();
  return (
    <aside className="np-call-host">
      <div className="np-call-avatar" aria-hidden="true">🎅</div>
      <div>
        <p className="np-label">Phone a Friend</p>
        <strong role="status">{report ? report.error || report.line : 'Open the stream display to call Santa'}</strong>
      </div>
      {report && (report.status === 'live'
        ? <button type="button" className="np-button np-secondary" onClick={() => command('mute')}>{report.isMuted ? 'Unmute' : 'Mute'}</button>
        : <button type="button" className="np-button" disabled={report.status === 'connecting'} onClick={() => command('start')}>{report.status === 'ended' ? 'Call again' : 'Call Santa'}</button>)}
      <button type="button" className="np-button" onClick={onEnd}>
        <Phone className="w-5 h-5" style={{ transform: 'rotate(135deg)' }} />
        End call
      </button>
    </aside>
  );
}

function LivePhoneCall({ questionData, onEnd }: Omit<PhoneCallScreenProps, 'isHost'>) {
  if (new URLSearchParams(window.location.search).has('embed')) {
    return <SantaCallControls followHost context={contestantContext(questionData)} onHangUp={onEnd} />;
  }
  return (
    <div className="np-call-scrim">
      <section className="np-call-card" role="dialog" aria-label="Phone a Friend">
        <p className="np-label">Phone a Friend</p>
        <SantaCallControls followHost={new URLSearchParams(window.location.search).has('embed')} context={contestantContext(questionData)} onHangUp={onEnd} />
      </section>
    </div>
  );
}
