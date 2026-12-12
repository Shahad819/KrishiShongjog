
import { useNavigate } from 'react-router-dom';
import BasicPhone from './BasicPhone';

export default function BasicPhonePage() {
  const navigate = useNavigate();

  return (
    <div className="basic-phone-standalone">
      <header className="basic-phone-header">
        <h1>ShashyaSetu BD</h1>

        <button onClick={() => navigate('/login')}>
          Back to Login
        </button>
      </header>

      <section className="basic-phone-intro">
        <h2>Basic Phone Simulator</h2>
        <p>
          Use ShashyaSetu services through a basic mobile phone.
        </p>
      </section>

      <BasicPhone />
    </div>
  );
}
