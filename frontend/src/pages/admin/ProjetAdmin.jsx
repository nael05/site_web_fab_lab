// Fiche d'un projet côté admin : infos, actions de statut, fin prévue, clôture, historique
//   API : GET  /api/admin/projets/:id
//         POST /api/admin/projets/:id/statut
//         PATCH /api/admin/projets/:id/avancement
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useSocket } from '../../socket.js';
import {
  CADRES, CATEGORIES, NIVEAUX_DETAIL, dateFr, duree, heureFr, nomProduit, tailleFichier,
} from '../../utils/format.js';
import { ACTIONS_STATUT, TYPES_ETAPE, nomClient } from '../../utils/admin.js';
import StatutBadge from '../../components/StatutBadge.jsx';
import SuiviProjet from '../../components/SuiviProjet.jsx';
import BilanResume from '../../components/BilanResume.jsx';
import FormCloture from './FormCloture.jsx';
import ChampFinPrevue, { corpsFinPrevue, finPrevueVide } from './ChampFinPrevue.jsx';

// ---------------------------------------------------------------------
// Boutons « étape suivante ». Les boutons affichés viennent du back
// (statuts_suivants) : le front ne recode pas la machine à états.
// Refuser, Lancer l'impression et Commencer la préparation ouvrent d'abord
// un petit formulaire (motif / fin prévue).
// ---------------------------------------------------------------------
const AVEC_FORMULAIRE = ['refuse', 'en_impression', 'en_preparation'];

function ActionsStatut({ projet, onFait }) {
  const [ouvert, setOuvert] = useState(null); // 'refuse' | 'en_impression' | 'en_preparation' | null
  const [motif, setMotif] = useState('');
  const [fin, setFin] = useState(() => finPrevueVide(projet.categorie));
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');

  const suivants = projet.statuts_suivants.filter((s) => s !== 'termine'); // la clôture a son formulaire
  if (!suivants.length) return null;

  const changer = async (statut, extra = {}) => {
    setEnvoi(true);
    setErreur('');
    try {
      await api(`/admin/projets/${projet.id_projet}/statut`, { method: 'POST', body: { statut, ...extra } });
      setOuvert(null);
      onFait(`Statut mis à jour : ${ACTIONS_STATUT[statut].toLowerCase()} ✓`);
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
    }
  };

  const cliquer = (statut) => (AVEC_FORMULAIRE.includes(statut) ? setOuvert(statut) : changer(statut));

  const lancer = (e) => {
    e.preventDefault();
    changer(ouvert, corpsFinPrevue(fin)); // fin prévue facultative : {} si rien n'est rempli
  };

  const refuser = (e) => {
    e.preventDefault();
    changer('refuse', { motif_refus: motif.trim() });
  };

  return (
    <section className="carte panneau" aria-labelledby="titre-actions">
      <h2 id="titre-actions">Étape suivante</h2>
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}

      <div className="actions-statut">
        {suivants.map((s) => (
          <button
            key={s}
            type="button"
            className={s === 'refuse' ? 'bouton bouton--danger' : 'bouton bouton--primaire'}
            disabled={envoi}
            aria-expanded={AVEC_FORMULAIRE.includes(s) ? ouvert === s : undefined}
            onClick={() => cliquer(s)}
          >
            {ACTIONS_STATUT[s]}
          </button>
        ))}
      </div>

      {ouvert === 'refuse' && (
        <form className="sous-form" onSubmit={refuser}>
          <div className="champ">
            <label htmlFor="motif">Motif du refus <span className="obligatoire">*</span></label>
            <textarea id="motif" rows={3} required value={motif} onChange={(e) => setMotif(e.target.value)} />
            <p className="aide">L’élève le recevra par mail et le verra dans « Mes projets ».</p>
          </div>
          <div className="actions-form">
            <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvert(null)}>Annuler</button>
            <button type="submit" className="bouton bouton--danger" disabled={envoi || !motif.trim()}>Confirmer le refus</button>
          </div>
        </form>
      )}

      {(ouvert === 'en_impression' || ouvert === 'en_preparation') && (
        <form className="sous-form" onSubmit={lancer}>
          <ChampFinPrevue id="lancement" categorie={projet.categorie} valeur={fin} onChange={setFin} requis={false} />
          <p className="aide">Sert au compte à rebours et à la jauge affichés à l’élève. Tu pourras la donner plus tard.</p>
          <div className="actions-form">
            <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvert(null)}>Annuler</button>
            <button type="submit" className="bouton bouton--primaire" disabled={envoi}>{ACTIONS_STATUT[ouvert]}</button>
          </div>
        </form>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------
// Pendant l'impression (3D) ou la préparation (tee-shirt) : la fin prévue.
// Pas de curseur % : la jauge est calculée toute seule entre le lancement
// et la fin prévue (composant SuiviProjet, au-dessus).
// ---------------------------------------------------------------------
function FinPrevue({ projet, onFait }) {
  const [fin, setFin] = useState(() => finPrevueVide(projet.categorie));
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const est3d = projet.categorie === 'impression_3d';

  const enregistrer = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    setErreur('');
    try {
      await api(`/admin/projets/${projet.id_projet}/avancement`, { method: 'PATCH', body: corpsFinPrevue(fin) });
      setFin(finPrevueVide(projet.categorie));
      onFait('Fin prévue enregistrée ✓');
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <section className="carte panneau" aria-labelledby="titre-fin">
      <h2 id="titre-fin">{est3d ? 'Fin de l’impression' : 'Fin de la préparation'}</h2>
      <p className="petit">
        {projet.fin_impression_prevue
          ? <>Prévue le <strong>{dateFr(projet.fin_impression_prevue)} à {heureFr(projet.fin_impression_prevue)}</strong>.</>
          : 'Pas encore de fin prévue : la jauge et le compte à rebours apparaîtront dès qu’elle sera donnée.'}
      </p>
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      <form onSubmit={enregistrer}>
        <ChampFinPrevue id="fin" categorie={projet.categorie} valeur={fin} onChange={setFin} />
        <button type="submit" className="bouton bouton--primaire" disabled={envoi}>
          {projet.fin_impression_prevue ? 'Modifier la fin prévue' : 'Enregistrer'}
        </button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------
// Historique = les étapes du projet (même source que le Planning)
// Durée d'impression : celle saisie par l'admin à la clôture (bilan), pas
// l'écart entre deux clics, qui serait faussé si « prêt » est cliqué en retard.
// ---------------------------------------------------------------------
function Historique({ etapes, tempsImpression }) {
  return (
    <section className="carte panneau" aria-labelledby="titre-historique">
      <h2 id="titre-historique">Historique</h2>
      <ol className="historique">
        {etapes.map((e, i) => {
          const min = e.type_etape === 'lancement_impression' ? tempsImpression : null;
          return (
            <li key={i} className="historique__etape">
              <strong>{TYPES_ETAPE[e.type_etape] ?? e.type_etape}</strong>
              {e.type_etape === 'lancement_impression' && !e.date_fin && <span className="badge badge--en_impression">en cours</span>}
              <span className="petit texte-doux">
                {dateFr(e.date_debut)} à {heureFr(e.date_debut)}
                {min > 0 && ` · ${duree(min)}`}
                {e.admin_prenom && ` · par ${e.admin_prenom}`}
              </span>
              {e.commentaire && <span className="petit">« {e.commentaire} »</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------
// La page
// ---------------------------------------------------------------------
export default function ProjetAdmin() {
  const { id } = useParams();
  const [projet, setProjet] = useState(null);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');
  const succesRef = useRef(null);

  const charger = () => api(`/admin/projets/${id}`).then(setProjet).catch((e) => setErreur(e.message));
  useEffect(() => { setProjet(null); setErreur(''); charger(); }, [id]);
  // On ne recharge que si c'est CE projet qui a changé
  useSocket('projet:maj', (d) => String(d?.id_projet) === id && charger());

  // Après une action : message + rechargement. Le focus va sur le message
  // pour qu'un lecteur d'écran l'annonce.
  const fait = (message) => {
    setSucces(message);
    charger();
    setTimeout(() => succesRef.current?.focus(), 0);
  };

  if (erreur) {
    return (
      <>
        <p><Link to="/admin/suivi">← Tous les projets</Link></p>
        <p className="alerte alerte--erreur" role="alert">{erreur}</p>
      </>
    );
  }
  if (!projet) return <p role="status">Chargement…</p>;

  const p = projet;
  const est3d = p.categorie === 'impression_3d';

  return (
    <>
      <p><Link to="/admin/suivi">← Tous les projets</Link></p>
      <div className="titre-page">
        <div>
          <p className="surtitre">{CATEGORIES[p.categorie]} · {CADRES[p.cadre]} · déposé le {dateFr(p.date_soumission)}</p>
          <h1>{p.titre}</h1>
        </div>
        <StatutBadge statut={p.statut} />
      </div>

      {succes && <p ref={succesRef} tabIndex={-1} className="alerte alerte--succes" role="status">{succes}</p>}

      <div className="admin-grille">
        <div className="admin-grille__principal">
          <section className="carte panneau" aria-label="Avancement">
            <SuiviProjet projet={p} />
          </section>

          <ActionsStatut projet={p} onFait={fait} />
          {['en_impression', 'en_preparation'].includes(p.statut) && <FinPrevue projet={p} onFait={fait} />}
          {p.statuts_suivants.includes('termine') && <FormCloture projet={p} onFait={fait} />}
          {p.bilan && (
            <section className="carte panneau">
              <BilanResume bilan={p.bilan} categorie={p.categorie} cadre={p.cadre} />
            </section>
          )}
          <Historique etapes={p.etapes} tempsImpression={p.bilan?.temps_impression_min} />
        </div>

        <aside className="admin-grille__cote">
          <section className="carte panneau" aria-labelledby="titre-client">
            <h2 id="titre-client">Élève</h2>
            <p className="petit"><strong>{nomClient(p.client)}</strong></p>
            <p className="petit"><a href={`mailto:${p.client.email}`}>{p.client.email}</a></p>
            <Link to={`/admin/messagerie?eleve=${p.client.id}`} className="bouton bouton--secondaire">
              Écrire à l’élève
            </Link>
          </section>

          <section className="carte panneau" aria-labelledby="titre-demande">
            <h2 id="titre-demande">La demande</h2>
            <dl className="liste-def liste-def--colonne">
              <dt>Description</dt><dd>{p.description}</dd>
              <dt>{est3d ? 'Filament' : 'Tee-shirt'}</dt><dd>{nomProduit(p)}</dd>
              {est3d && (
                <>
                  <dt>Dimensions</dt><dd>{p.longueur_mm} × {p.largeur_mm} × {p.hauteur_mm} mm</dd>
                  <dt>Niveau de détail</dt><dd>{NIVEAUX_DETAIL[p.niveau_detail]}</dd>
                  <dt>Solidité</dt><dd>{p.solidite_pct} %</dd>
                  {p.usage_mecanique && (<><dt>Usage</dt><dd>{p.usage_mecanique}</dd></>)}
                  <dt>Finitions</dt>
                  <dd>{[p.poncage_demande && 'Ponçage', p.peinture_demandee && 'Peinture'].filter(Boolean).join(', ') || 'Aucune'}</dd>
                </>
              )}
              <dt>L’élève veut participer</dt>
              <dd>
                {[
                  p.participe_lancement && 'au lancement', p.participe_poncage && 'au ponçage',
                  p.participe_peinture && 'à la peinture', p.participe_flocage && 'au flocage',
                ].filter(Boolean).join(', ') || 'Non'}
              </dd>
              {p.date_limite && (<><dt>Date limite</dt><dd>{dateFr(p.date_limite)}</dd></>)}
              {p.motif_refus && (<><dt>Motif du refus</dt><dd>{p.motif_refus}</dd></>)}
            </dl>
          </section>

          {p.fichiers.length > 0 && (
            <section className="carte panneau" aria-labelledby="titre-fichiers">
              <h2 id="titre-fichiers">Fichiers</h2>
              <ul className="fichiers">
                {p.fichiers.map((f) => (
                  <li key={f.id_fichier}>
                    <a href={`/api/projets/${p.id_projet}/fichiers/${f.id_fichier}`}>{f.nom_original}</a>
                    <span className="texte-doux petit"> ({f.type.toUpperCase()}, {tailleFichier(f.taille_octets)})</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
