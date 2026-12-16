// Onglet Messagerie (admin) : toutes les conversations des élèves
//   API (routes/admin/chat.js) :
//     GET  /api/admin/chat              -> une ligne par élève qui a écrit (la plus récente en haut)
//     GET  /api/admin/chat/:idEleve     -> le fil d'un élève
//     POST /api/admin/chat/:idEleve     -> répondre (multipart : contenu + piece_jointe)
//     Pièces jointes : GET /api/chat/pieces/:idMessage (élève de la conversation ou admin)
//
// Qui voit quoi (garanti par le BACK, pas par cette page) :
//   - tous les admins voient toutes les conversations et peuvent y répondre ;
//   - un élève ne voit que SA conversation : côté élève, la conversation est
//     déduite de son token, jamais d'un numéro dans l'URL. Cette page est sous
//     /admin : un élève qui tape l'adresse est renvoyé ailleurs, et l'API
//     /api/admin/chat lui répond 403 de toute façon.
//
// L'élève ouvert est dans l'URL (?eleve=12) : lien direct depuis la fiche d'un projet.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../socket.js';
import { dateFr, heureFr } from '../../utils/format.js';
import { isoLocal, nomClient } from '../../utils/admin.js';
import './MessagerieAdmin.css';

const estImage = (chemin) => /\.(png|jpe?g|webp)$/i.test(chemin || '');

// Aujourd'hui -> "14:32" ; avant -> "12 déc."
const quand = (d) => (isoLocal(d) === isoLocal(new Date())
  ? heureFr(d)
  : new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));

// ---------------------------------------------------------------------
// Colonne de gauche : les conversations
// ---------------------------------------------------------------------
function ListeConversations({ conversations, idOuvert }) {
  const [filtre, setFiltre] = useState('toutes');
  const [recherche, setRecherche] = useState('');

  const aRepondre = conversations.filter((c) => c.attend_reponse).length;
  const mot = recherche.trim().toLowerCase();
  const liste = conversations.filter((c) => (filtre === 'toutes' || c.attend_reponse)
    && (!mot || `${nomClient(c.client)} ${c.client.email}`.toLowerCase().includes(mot)));

  return (
    <aside className="carte messagerie__liste" aria-label="Conversations">
      <div className="messagerie__outils">
        <div className="filtres" role="group" aria-label="Filtrer les conversations">
          <button type="button" className="puce" aria-pressed={filtre === 'toutes'} onClick={() => setFiltre('toutes')}>
            Toutes <span className="puce__nombre">{conversations.length}</span>
          </button>
          <button type="button" className="puce" aria-pressed={filtre === 'a_repondre'} onClick={() => setFiltre('a_repondre')}>
            À répondre <span className="puce__nombre">{aRepondre}</span>
          </button>
        </div>
        <label className="visuellement-cache" htmlFor="recherche-eleve">Chercher un élève</label>
        <input id="recherche-eleve" type="search" placeholder="Chercher un élève…" value={recherche}
          onChange={(e) => setRecherche(e.target.value)} />
      </div>

      {liste.length === 0 && <p className="vide messagerie__vide">Aucune conversation.</p>}
      <ul className="conversations">
        {liste.map((c) => {
          const actif = String(c.client.id) === idOuvert;
          return (
            <li key={c.id_conversation}>
              <Link to={`?eleve=${c.client.id}`} className={`conversation ${actif ? 'conversation--active' : ''}`}
                aria-current={actif ? 'true' : undefined}>
                <span className="conversation__haut">
                  <span className="conversation__nom">{nomClient(c.client)}</span>
                  <span className="conversation__quand">{quand(c.date_envoi)}</span>
                </span>
                <span className="conversation__bas">
                  <span className="conversation__apercu">
                    {!c.attend_reponse && 'Équipe : '}
                    {c.contenu || (c.a_piece_jointe ? '📎 Pièce jointe' : '')}
                  </span>
                  {c.attend_reponse && <span className="pastille-repondre">À répondre</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

// ---------------------------------------------------------------------
// Colonne de droite : le fil d'un élève + la zone de réponse
// ---------------------------------------------------------------------
function Conversation({ idEleve, nouveauMessage }) {
  const { user } = useAuth();
  const [donnees, setDonnees] = useState(null); // { client, messages }
  const [erreur, setErreur] = useState('');
  const [texte, setTexte] = useState('');
  const [piece, setPiece] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const filRef = useRef(null);
  const fichierRef = useRef(null);
  const saisieRef = useRef(null);

  useEffect(() => {
    setDonnees(null);
    setErreur('');
    setTexte('');
    api(`/admin/chat/${idEleve}`).then(setDonnees).catch((e) => setErreur(e.message));
  }, [idEleve]);

  // Ajout sans doublon : un message peut arriver par la réponse du POST ET par le socket
  const ajouter = (m) => setDonnees((d) => (!d || d.messages.some((x) => x.id_message === m.id_message)
    ? d : { ...d, messages: [...d.messages, m] }));

  // Message reçu en direct (de l'élève, ou d'un autre admin) pour CETTE conversation
  useEffect(() => {
    if (nouveauMessage && String(nouveauMessage.id_client) === idEleve) ajouter(nouveauMessage);
  }, [nouveauMessage, idEleve]);

  useEffect(() => {
    if (filRef.current) filRef.current.scrollTop = filRef.current.scrollHeight; // en bas du fil
  }, [donnees]);

  const envoyer = async (e) => {
    e.preventDefault();
    if (!texte.trim() && !piece) return;
    const form = new FormData();
    form.append('contenu', texte);
    if (piece) form.append('piece_jointe', piece);
    setEnvoi(true);
    try {
      ajouter(await api(`/admin/chat/${idEleve}`, { method: 'POST', form }));
      setTexte('');
      setPiece(null);
      if (fichierRef.current) fichierRef.current.value = '';
      setErreur('');
      saisieRef.current?.focus();
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  if (!donnees) {
    return (
      <section className="carte chat messagerie__conversation">
        {erreur ? <p className="alerte alerte--erreur" role="alert">{erreur}</p> : <p className="messagerie__vide" role="status">Chargement…</p>}
      </section>
    );
  }

  const { client, messages } = donnees;
  let jourPrecedent = '';
  return (
    <section className="carte chat messagerie__conversation" aria-labelledby="titre-conversation">
      <header className="messagerie__entete">
        <Link to="/admin/messagerie" className="messagerie__retour">← Conversations</Link>
        <div>
          <h2 id="titre-conversation">{nomClient(client)}</h2>
          <a className="petit" href={`mailto:${client.email}`}>{client.email}</a>
        </div>
      </header>

      <div ref={filRef} className="chat__fil" role="log" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 && (
          <p className="vide">Pas encore de message avec {client.prenom || 'cet élève'}. Écris le premier !</p>
        )}
        {messages.map((m) => {
          const equipe = m.auteur.role === 'admin';
          const moi = m.auteur.id === user.id_utilisateur;
          const jour = dateFr(m.date_envoi);
          const separateur = jour !== jourPrecedent;
          jourPrecedent = jour;
          return (
            <div key={m.id_message}>
              {separateur && <p className="chat__jour">{jour}</p>}
              {/* L'équipe (tous les admins) à droite, l'élève à gauche */}
              <div className={`bulle ${equipe ? 'bulle--moi' : 'bulle--equipe'}`}>
                <p className="bulle__auteur">
                  {equipe ? (moi ? 'Moi' : `${m.auteur.prenom ?? 'Admin'} · Équipe`) : (m.auteur.prenom || nomClient(client))}
                </p>
                {m.contenu && <p className="bulle__texte">{m.contenu}</p>}
                {m.a_piece_jointe && (estImage(m.piece_jointe) ? (
                  <a href={`/api/chat/pieces/${m.id_message}`} target="_blank" rel="noreferrer">
                    <img className="bulle__image" src={`/api/chat/pieces/${m.id_message}`} alt="Image envoyée" />
                  </a>
                ) : (
                  <a className="bulle__fichier" href={`/api/chat/pieces/${m.id_message}`} target="_blank" rel="noreferrer">
                    📎 Pièce jointe
                  </a>
                ))}
                <p className="bulle__heure">{heureFr(m.date_envoi)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}

      <form className="chat__saisie" onSubmit={envoyer}>
        <label htmlFor="piece-admin" className="bouton bouton--icone" title="Joindre un fichier">
          <span aria-hidden="true">📎</span><span className="visuellement-cache">Joindre un fichier</span>
        </label>
        <input id="piece-admin" ref={fichierRef} type="file" className="visuellement-cache"
          accept=".png,.jpg,.jpeg,.webp,.pdf,.stl" onChange={(e) => setPiece(e.target.files[0] || null)} />
        <label htmlFor="texte-admin" className="visuellement-cache">Répondre à {nomClient(client)}</label>
        <textarea
          id="texte-admin" ref={saisieRef} rows={1}
          placeholder={piece ? `📎 ${piece.name} — ajouter un message…` : `Répondre à ${client.prenom || 'l’élève'}… (Entrée pour envoyer)`}
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) envoyer(e); }}
        />
        <button className="bouton bouton--primaire" disabled={envoi || (!texte.trim() && !piece)}>Envoyer</button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------
// La page
// ---------------------------------------------------------------------
export default function MessagerieAdmin() {
  const [params] = useSearchParams();
  const idEleve = params.get('eleve');
  const [conversations, setConversations] = useState(null);
  const [erreur, setErreur] = useState('');
  const [dernier, setDernier] = useState(null); // dernier message reçu en direct

  const charger = () => api('/admin/chat').then(setConversations).catch((e) => setErreur(e.message));
  useEffect(() => { charger(); }, []);

  // Le back envoie chaque nouveau message (d'un élève ou d'un admin) à la salle
  // "admins", avec id_client : on rafraîchit la liste et on le passe au fil ouvert.
  useSocket('message:nouveau', (m) => { setDernier(m); charger(); });

  return (
    <>
      <div className="titre-page">
        <div>
          <h1>Messagerie</h1>
          <p className="texte-doux">Une conversation par élève. Tous les admins les voient et peuvent y répondre.</p>
        </div>
      </div>

      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      {!conversations && !erreur && <p role="status">Chargement…</p>}

      {conversations && (
        <div className={`messagerie ${idEleve ? 'messagerie--ouverte' : ''}`}>
          <ListeConversations conversations={conversations} idOuvert={idEleve} />
          {idEleve ? (
            <Conversation key={idEleve} idEleve={idEleve} nouveauMessage={dernier} />
          ) : (
            <section className="carte messagerie__conversation messagerie__accueil">
              <p className="texte-doux">Choisis une conversation à gauche.</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}
