// Connexion par mot de passe; l'OTP sert à vérifier l'adresse lors de l'inscription.
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, accueilPour } from '../context/AuthContext.jsx';
import Logo from '../components/Logo.jsx';

export default function Connexion() {
  const { user, connecter } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('connexion');
  const [etape, setEtape] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState('');
  const [info, setInfo] = useState('');
  const [envoi, setEnvoi] = useState(false);

  if (user) return <Navigate to={accueilPour(user)} replace />;

  const connecterAvecMotDePasse = async (e) => {
    e.preventDefault();
    setErreur('');
    setEnvoi(true);
    try {
      const { utilisateur } = await api('/auth/connexion', {
        method: 'POST',
        body: { email, password },
      });
      connecter(utilisateur);
      navigate(accueilPour(utilisateur), { replace: true });
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const demanderCode = async (e) => {
    e?.preventDefault();
    setErreur('');
    setInfo('');
    setEnvoi(true);
    try {
      const { modeTest } = await api('/auth/demander-code', { method: 'POST', body: { email } });
      setEtape('code');
      setInfo(modeTest
        ? 'Mode test actif : utilisez le code 123456.'
        : `Un code de vérification a été envoyé à ${email.trim().toLowerCase()}.`);
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const verifierCodeEtCreerCompte = async (e) => {
    e.preventDefault();
    setErreur('');
    if (password !== confirmation) {
      setErreur('Les mots de passe ne correspondent pas');
      return;
    }
    setEnvoi(true);
    try {
      const { utilisateur } = await api('/auth/verifier-code', {
        method: 'POST',
        body: { email, code, password },
      });
      connecter(utilisateur);
      navigate(accueilPour(utilisateur), { replace: true });
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  const changerMode = (nouveauMode) => {
    setMode(nouveauMode);
    setEtape('email');
    setCode('');
    setPassword('');
    setConfirmation('');
    setErreur('');
    setInfo('');
  };

  const inscription = mode === 'inscription';
  const verification = inscription && etape === 'code';

  return (
    <div className="connexion">
      <div className="connexion__visuel" aria-hidden="true">
        <Logo />
        <p className="connexion__accroche">Impression 3D & flocage de tee-shirts pour tous les étudiants du campus.</p>
      </div>

      <main className="connexion__panneau">
        <div className="carte connexion__carte">
          <h1>{inscription ? 'Créer mon compte' : 'Connexion'}</h1>
          <p className="texte-doux">
            {inscription
              ? 'Vérifiez votre adresse @ynov.com puis choisissez votre mot de passe.'
              : 'Connectez-vous avec votre adresse e-mail @ynov.com et votre mot de passe.'}
          </p>

          {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
          {info && verification && <p className="alerte alerte--info" role="status">{info}</p>}

          {!inscription ? (
            <form onSubmit={connecterAvecMotDePasse} noValidate>
              <div className="champ">
                <label htmlFor="email">Adresse e-mail Ynov</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="prenom.nom@ynov.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="champ">
                <label htmlFor="password">Mot de passe</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                />
              </div>
              <button className="bouton bouton--primaire bouton--plein" disabled={envoi}>
                {envoi ? 'Connexion…' : 'Se connecter'}
              </button>
              <div className="connexion__liens">
                <button type="button" className="lien" onClick={() => changerMode('inscription')}>
                  Créer un compte
                </button>
              </div>
            </form>
          ) : !verification ? (
            <form onSubmit={demanderCode} noValidate>
              <div className="champ">
                <label htmlFor="email">Adresse e-mail Ynov</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="prenom.nom@ynov.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <button className="bouton bouton--primaire bouton--plein" disabled={envoi}>
                {envoi ? 'Envoi…' : 'Recevoir mon code de vérification'}
              </button>
              <div className="connexion__liens">
                <button type="button" className="lien" onClick={() => changerMode('connexion')}>
                  J’ai déjà un compte
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={verifierCodeEtCreerCompte} noValidate>
              <div className="champ">
                <label htmlFor="code">Code reçu par e-mail</label>
                <input
                  id="code"
                  className="champ-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  aria-describedby="code-aide"
                  required
                  autoFocus
                />
                <p id="code-aide" className="aide">Valable 10 minutes, 5 essais maximum.</p>
              </div>
              <div className="champ">
                <label htmlFor="password">Créer un mot de passe</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  maxLength={72}
                  aria-describedby="password-aide"
                />
                <p id="password-aide" className="aide">8 caractères minimum, 72 octets maximum.</p>
              </div>
              <div className="champ">
                <label htmlFor="confirmation">Confirmer le mot de passe</label>
                <input
                  id="confirmation"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  required
                  minLength={8}
                  maxLength={72}
                />
              </div>
              <button className="bouton bouton--primaire bouton--plein" disabled={envoi || code.length !== 6}>
                {envoi ? 'Vérification…' : 'Vérifier et créer mon compte'}
              </button>
              <div className="connexion__liens">
                <button type="button" className="lien" onClick={() => { setEtape('email'); setCode(''); setErreur(''); }}>
                  Changer d’adresse
                </button>
                <button type="button" className="lien" onClick={demanderCode} disabled={envoi}>
                  Renvoyer le code
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
