import { useNavigate } from 'react-router-dom';
import { SantaCallControls } from '../Components/SantaCallControls';

export default function Santa() {
  const navigate = useNavigate();
  return (
    <main className="np-layout" style={{ alignContent: 'center', justifyItems: 'center' }}>
      <section className="np-call-card">
        <p className="np-label">North Pole dispatch</p>
        <SantaCallControls onHangUp={() => navigate('/')} />
      </section>
    </main>
  );
}
