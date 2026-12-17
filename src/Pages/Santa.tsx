import { useState, useEffect, useRef } from 'react';
import { Phone, Mic, MicOff } from 'lucide-react';
import { useFindSantaCall } from '../lib/santaCall';

export default function Santa() {
  const [isListening, setIsListening] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const { isSantaSpeaking, callError, needsUnlock, heardSanta, unlock, send } = useFindSantaCall();

  const recognitionRef = useRef<any>(null);
  const transcriptRef = useRef<string>('');

  useEffect(() => {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onstart = () => {
        setIsListening(true);
        transcriptRef.current = '';
      };

      recognitionRef.current.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((result: any) => result[0])
          .map((result: any) => result.transcript)
          .join('');
        transcriptRef.current = transcript;
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
      };
    }

    const timer = setInterval(() => {
      setCallDuration(prev => prev + 1);
    }, 1000);

    return () => {
      clearInterval(timer);
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      const finalTranscript = transcriptRef.current.trim();
      if (finalTranscript) send(finalTranscript);
      transcriptRef.current = '';
    } else {
      recognitionRef.current?.start();
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <main className="np-layout" style={{ alignContent: 'center', justifyItems: 'center' }}>
      <section className="np-call-card" data-santa-heard={heardSanta ? 'yes' : 'no'}>
        <p className="np-label">North Pole dispatch</p>
        <div className={'np-call-avatar' + (isSantaSpeaking ? ' is-speaking' : '')} aria-hidden="true">🎅</div>
        <h1>Santa Claus</h1>
        <p>North Pole · {formatDuration(callDuration)}</p>
        {callError && <p className="np-call-error" role="alert">{callError}</p>}
        {needsUnlock && (
          <button type="button" className="np-talk" onClick={() => void unlock()}>
            Hear Santa
          </button>
        )}
        <button type="button" className={'np-talk' + (isListening ? ' is-live' : '')} onClick={toggleListening} disabled={isSantaSpeaking}>
          {isListening ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
          {isListening ? 'Stop' : 'Talk'}
        </button>
        <a className="np-hangup" href="/" aria-label="Hang up">
          <Phone className="w-8 h-8" style={{ transform: 'rotate(135deg)' }} />
        </a>
      </section>
    </main>
  );
}
