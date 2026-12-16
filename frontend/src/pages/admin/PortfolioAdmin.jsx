// Onglet Portfolio : mettre les projets terminés en vitrine pour les élèves
//   API (routes/admin/portfolio.js) :
//     GET    /api/admin/portfolio                      -> projets terminés + leur fiche (ou null)
//     GET    /api/admin/portfolio/:id                  -> une fiche : photos + bilan
//     POST   /api/admin/portfolio                      -> créer un brouillon { id_projet, description_publique }
//     PATCH  /api/admin/portfolio/:id                  -> { description_publique } ou { est_visible }
//     DELETE /api/admin/portfolio/:id                  -> retirer du portfolio (photos comprises)
//     POST   /api/admin/portfolio/:id/photos           -> ajouter des photos (multipart "photos")
//     PATCH  /api/admin/portfolio/:id/photos/:idPhoto  -> { legende } ou { ordre }
//     DELETE /api/admin/portfolio/:id/photos/:idPhoto  -> supprimer une photo
//
// Une seule page, deux vues : la liste (/admin/portfolio) et l'édition d'une
// fiche (/admin/portfolio?fiche=3). Le numéro est dans l'URL : le bouton
// « retour » du navigateur revient à la liste.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { CATEGORIES, dateFr } from '../../utils/format.js';
import BilanResume from '../../components/BilanResume.jsx';
import './PortfolioAdmin.css';

// Où en est un projet terminé vis-à-vis du portfolio
function etat(publication) {
  if (!publication) return 'a_publier';
  if (publication.est_visible) return 'publie';
  return publication.date_publication ? 'masque' : 'brouillon'; // déjà publié une fois -> masqué
}
const BADGES = {
  a_publier: ['À publier', 'badge--soumis'],
  brouillon: ['Brouillon', 'badge--en_preparation'],
  masque: ['Masqué', 'badge--refuse'],
  publie: ['Publié', 'badge--pret'],
};
const VUES = [
  ['tous', 'Tous', null],
  ['a_publier', 'À publier', ['a_publier']],
  ['non_visibles', 'Non visibles', ['brouillon', 'masque']],
  ['publies', 'Publiés', ['publie']],
];

const BadgeEtat = ({ publication }) => {
  const [texte, classe] = BADGES[etat(publication)];
  return <span className={`badge ${classe}`}>{texte}</span>;
};

// ---------------------------------------------------------------------
// LISTE : une carte par projet terminé
// ---------------------------------------------------------------------
function CarteProjet({ projet, onCree }) {
  const [ouvert, setOuvert] = useState(false);
  const [description, setDescription] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const pub = projet.publication;

  const creer = async (e) => {
    e.preventDefault();
    setEnvoi(true);
    setErreur('');
    try {
      const fiche = await api('/admin/portfolio', {
        method: 'POST',
        body: { id_projet: projet.id_projet, description_publique: description.trim() },
      });
      onCree(fiche.id_publication); // on ouvre directement la fiche pour ajouter les photos
    } catch (err) {
      setErreur(err.message);
      setEnvoi(false);
    }
  };

  return (
    <article className={`carte carte-portfolio ${ouvert ? 'carte-portfolio--ouverte' : ''}`}>
      {pub?.couverture ? (
        <img className="carte-portfolio__image" src={`/uploads/${pub.couverture}`} alt="" loading="lazy" />
      ) : (
        <div className="carte-portfolio__image carte-portfolio__image--vide" aria-hidden="true">Pas encore de photo</div>
      )}
      <div className="carte-portfolio__corps">
        <p className="surtitre">
          {CATEGORIES[projet.categorie]} · clôturé le {dateFr(projet.date_cloture)}
        </p>
        <h3 className="carte-portfolio__titre">
          <span className="texte-doux">#{projet.id_projet}</span> {projet.titre}
        </h3>
        <div className="carte-portfolio__infos">
          <BadgeEtat publication={pub} />
          {pub && <span className="petit texte-doux">{pub.nb_photos} photo{pub.nb_photos > 1 ? 's' : ''}</span>}
        </div>

        {pub && (
          <Link to={`?fiche=${pub.id_publication}`} className="bouton bouton--secondaire carte-portfolio__action">
            Gérer la fiche<span className="visuellement-cache"> de {projet.titre}</span>
          </Link>
        )}

        {!pub && !ouvert && (
          <button type="button" className="bouton bouton--primaire carte-portfolio__action" onClick={() => setOuvert(true)}>
            Créer la fiche<span className="visuellement-cache"> de {projet.titre}</span>
          </button>
        )}

        {!pub && ouvert && (
          <form onSubmit={creer} className="carte-portfolio__form">
            {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
            <div className="champ">
              <label htmlFor={`desc-${projet.id_projet}`}>Texte affiché aux élèves <span className="obligatoire">*</span></label>
              <textarea
                id={`desc-${projet.id_projet}`} rows={4} required autoFocus value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex. Dragon imprimé en PLA blanc, poncé puis peint à la main pour le stand Ydays."
              />
              <p className="aide">La fiche est créée en brouillon : rien n’est visible tant que tu ne publies pas.</p>
            </div>
            <div className="actions-form">
              <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvert(false)}>Annuler</button>
              <button type="submit" className="bouton bouton--primaire" disabled={envoi || !description.trim()}>Créer le brouillon</button>
            </div>
          </form>
        )}
      </div>
    </article>
  );
}

function Liste({ onOuvrir }) {
  const [projets, setProjets] = useState(null);
  const [erreur, setErreur] = useState('');
  const [vue, setVue] = useState('tous');

  useEffect(() => {
    api('/admin/portfolio').then(setProjets).catch((e) => setErreur(e.message));
  }, []);

  const filtrer = (cle) => {
    const etats = VUES.find(([c]) => c === cle)[2];
    return (projets ?? []).filter((p) => !etats || etats.includes(etat(p.publication)));
  };
  const liste = filtrer(vue);

  return (
    <>
      <div className="titre-page">
        <div>
          <h1>Portfolio</h1>
          <p className="texte-doux">Les projets terminés à mettre en vitrine pour les élèves, avec leurs photos.</p>
        </div>
        <div className="filtres" role="group" aria-label="Filtrer">
          {VUES.map(([cle, libelle]) => (
            <button key={cle} type="button" className="puce" aria-pressed={vue === cle} onClick={() => setVue(cle)}>
              {libelle} <span className="puce__nombre">{projets ? filtrer(cle).length : '…'}</span>
            </button>
          ))}
        </div>
      </div>

      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      {!projets && !erreur && <p role="status">Chargement…</p>}
      {projets && liste.length === 0 && (
        <p className="vide">{projets.length ? 'Aucun projet ici.' : 'Aucun projet terminé pour le moment.'}</p>
      )}
      <div className="grille-portfolio-admin">
        {liste.map((p) => <CarteProjet key={p.id_projet} projet={p} onCree={onOuvrir} />)}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// ÉDITION d'une fiche
// ---------------------------------------------------------------------

// Une photo : vignette, légende (enregistrée en quittant le champ), déplacer, supprimer
function Photo({ photo, index, total, idFiche, onMaj, onDeplacer, occupe }) {
  const [legende, setLegende] = useState(photo.legende ?? '');
  const [etatLegende, setEtatLegende] = useState(''); // '' | 'enregistre' | message d'erreur
  const [confirmer, setConfirmer] = useState(false);

  useEffect(() => { setLegende(photo.legende ?? ''); }, [photo.legende]);

  const enregistrerLegende = async () => {
    if (legende.trim() === (photo.legende ?? '')) return; // rien n'a changé
    try {
      onMaj(await api(`/admin/portfolio/${idFiche}/photos/${photo.id_photo}`, { method: 'PATCH', body: { legende } }));
      setEtatLegende('enregistre');
    } catch (err) {
      setEtatLegende(err.message);
    }
  };

  const supprimer = async () => {
    try {
      onMaj(await api(`/admin/portfolio/${idFiche}/photos/${photo.id_photo}`, { method: 'DELETE' }));
    } catch (err) {
      setEtatLegende(err.message);
    }
  };

  const nom = `photo ${index + 1}`;
  return (
    <li className="photo">
      <div className="photo__vignette">
        <img src={`/uploads/${photo.chemin}`} alt={photo.legende || ''} />
        {index === 0 && <span className="photo__couverture">Couverture</span>}
      </div>

      <label className="visuellement-cache" htmlFor={`legende-${photo.id_photo}`}>Légende de la {nom}</label>
      <input
        id={`legende-${photo.id_photo}`} maxLength={200} placeholder="Légende (facultatif)" value={legende}
        onChange={(e) => { setLegende(e.target.value); setEtatLegende(''); }}
        onBlur={enregistrerLegende}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
      />
      {etatLegende === 'enregistre' && <p className="photo__ok" role="status">Légende enregistrée</p>}
      {etatLegende && etatLegende !== 'enregistre' && <p className="photo__erreur" role="alert">{etatLegende}</p>}

      {!confirmer ? (
        <div className="photo__actions">
          <button type="button" className="bouton-icone" disabled={index === 0 || occupe}
            onClick={() => onDeplacer(index, -1)} aria-label={`Avancer la ${nom}`} title="Avancer">←</button>
          <button type="button" className="bouton-icone" disabled={index === total - 1 || occupe}
            onClick={() => onDeplacer(index, +1)} aria-label={`Reculer la ${nom}`} title="Reculer">→</button>
          <button type="button" className="lien lien--danger" onClick={() => setConfirmer(true)}>
            Supprimer<span className="visuellement-cache"> la {nom}</span>
          </button>
        </div>
      ) : (
        <div className="photo__actions">
          <span className="petit">Supprimer ?</span>
          <button type="button" className="lien" onClick={() => setConfirmer(false)}>Non</button>
          <button type="button" className="lien lien--danger" onClick={supprimer}>Oui, supprimer</button>
        </div>
      )}
    </li>
  );
}

function Edition({ idFiche, onRetour }) {
  const [fiche, setFiche] = useState(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');
  const [fichiers, setFichiers] = useState([]);
  const [cleFichiers, setCleFichiers] = useState(0); // changer la clé vide le <input type="file">
  const [occupe, setOccupe] = useState(false);
  const [confirmerRetrait, setConfirmerRetrait] = useState(false);

  useEffect(() => {
    api(`/admin/portfolio/${idFiche}`)
      .then((f) => { setFiche(f); setDescription(f.description_publique); })
      .catch((e) => setErreur(e.message));
  }, [idFiche]);

  // Les routes du back renvoient la fiche à jour (sans le bilan, qui ne change pas)
  const maj = (f, texte = '') => {
    setFiche((ancienne) => ({ ...f, bilan: ancienne?.bilan ?? null }));
    if (texte) setMessage(texte);
  };

  // Petite enveloppe : bloque les boutons pendant l'appel et affiche l'erreur
  const action = async (fn) => {
    setOccupe(true);
    setErreur('');
    setMessage('');
    try { await fn(); } catch (err) { setErreur(err.message); } finally { setOccupe(false); }
  };

  const enregistrerTexte = (e) => {
    e.preventDefault();
    action(async () => maj(
      await api(`/admin/portfolio/${idFiche}`, { method: 'PATCH', body: { description_publique: description.trim() } }),
      'Texte enregistré ✓',
    ));
  };

  const changerVisibilite = (visible) => action(async () => maj(
    await api(`/admin/portfolio/${idFiche}`, { method: 'PATCH', body: { est_visible: visible } }),
    visible ? 'Publié : les élèves voient la fiche dans leur onglet Portfolio ✓' : 'Masqué : les élèves ne voient plus la fiche ✓',
  ));

  const envoyerPhotos = (e) => {
    e.preventDefault();
    const form = new FormData();
    fichiers.forEach((f) => form.append('photos', f)); // même nom de champ que uploadPortfolio.array('photos')
    action(async () => {
      maj(await api(`/admin/portfolio/${idFiche}/photos`, { method: 'POST', form }),
        `${fichiers.length} photo${fichiers.length > 1 ? 's ajoutées' : ' ajoutée'} ✓`);
      setFichiers([]);
      setCleFichiers((k) => k + 1);
    });
  };

  // Déplacer une photo : on calcule le nouvel ordre complet (0, 1, 2…) puis on
  // n'envoie que les photos dont la position a changé
  const deplacer = (index, sens) => action(async () => {
    const photos = [...fiche.photos];
    [photos[index], photos[index + sens]] = [photos[index + sens], photos[index]];
    let derniere = null;
    for (const [i, p] of photos.entries()) {
      if (p.ordre !== i) {
        derniere = await api(`/admin/portfolio/${idFiche}/photos/${p.id_photo}`, { method: 'PATCH', body: { ordre: i } });
      }
    }
    if (derniere) maj(derniere);
  });

  const retirer = () => action(async () => {
    await api(`/admin/portfolio/${idFiche}`, { method: 'DELETE' });
    onRetour();
  });

  if (erreur && !fiche) {
    return (
      <>
        <p><Link to="/admin/portfolio">← Tous les projets</Link></p>
        <p className="alerte alerte--erreur" role="alert">{erreur}</p>
      </>
    );
  }
  if (!fiche) return <p role="status">Chargement…</p>;

  return (
    <>
      <p><Link to="/admin/portfolio">← Tous les projets</Link></p>
      <div className="titre-page">
        <div>
          <p className="surtitre">
            {CATEGORIES[fiche.categorie]} · <Link to={`/admin/suivi/${fiche.id_projet}`}>projet #{fiche.id_projet}</Link>
          </p>
          <h1>{fiche.titre}</h1>
        </div>
        <BadgeEtat publication={fiche} />
      </div>

      {message && <p className="alerte alerte--succes" role="status">{message}</p>}
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}

      <div className="edition-portfolio">
        <div className="edition-portfolio__principal">
          {/* Publication */}
          <section className="carte panneau" aria-labelledby="titre-publication">
            <h2 id="titre-publication">Publication</h2>
            <p className="petit">
              {fiche.est_visible
                ? <>Visible par les élèves depuis le {dateFr(fiche.date_publication)}.</>
                : fiche.date_publication
                  ? 'Masquée : les élèves ne la voient plus.'
                  : 'Brouillon : les élèves ne la voient pas encore.'}
            </p>
            {!fiche.est_visible && fiche.photos.length === 0 && (
              <p className="aide">Sans photo, la fiche s’affichera avec « Pas de photo ».</p>
            )}
            <div className="actions-statut">
              {fiche.est_visible ? (
                <button type="button" className="bouton bouton--secondaire" disabled={occupe} onClick={() => changerVisibilite(false)}>
                  Masquer
                </button>
              ) : (
                <button type="button" className="bouton bouton--primaire" disabled={occupe} onClick={() => changerVisibilite(true)}>
                  Publier
                </button>
              )}
            </div>
          </section>

          {/* Texte */}
          <section className="carte panneau" aria-labelledby="titre-texte">
            <h2 id="titre-texte">Texte</h2>
            <form onSubmit={enregistrerTexte}>
              <div className="champ">
                <label htmlFor="description">Texte affiché aux élèves</label>
                <textarea id="description" rows={4} required value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <button type="submit" className="bouton bouton--primaire"
                disabled={occupe || !description.trim() || description.trim() === fiche.description_publique}>
                Enregistrer le texte
              </button>
            </form>
          </section>

          {/* Photos */}
          <section className="carte panneau" aria-labelledby="titre-photos">
            <h2 id="titre-photos">Photos <span className="compteur">{fiche.photos.length}</span></h2>
            {fiche.photos.length > 0 ? (
              <ol className="photos">
                {fiche.photos.map((p, i) => (
                  <Photo key={p.id_photo} photo={p} index={i} total={fiche.photos.length} idFiche={idFiche}
                    onMaj={maj} onDeplacer={deplacer} occupe={occupe} />
                ))}
              </ol>
            ) : (
              <p className="texte-doux">Pas encore de photo.</p>
            )}
            <p className="aide">La première photo sert de couverture. Les flèches changent l’ordre.</p>

            <form className="ajout-photos" onSubmit={envoyerPhotos}>
              <label htmlFor="photos-ajout">Ajouter des photos</label>
              <input
                key={cleFichiers} id="photos-ajout" type="file" multiple accept=".png,.jpg,.jpeg,.webp"
                onChange={(e) => setFichiers([...e.target.files].slice(0, 10))}
              />
              <p className="aide">PNG, JPG ou WEBP, 10 Mo maximum chacune, 10 photos par envoi.</p>
              <button type="submit" className="bouton bouton--primaire" disabled={occupe || fichiers.length === 0}>
                {fichiers.length > 1 ? `Envoyer les ${fichiers.length} photos` : 'Envoyer la photo'}
              </button>
            </form>
          </section>

          {/* Retirer */}
          <section className="carte panneau" aria-labelledby="titre-retirer">
            <h2 id="titre-retirer">Retirer du portfolio</h2>
            {!confirmerRetrait ? (
              <button type="button" className="bouton bouton--danger" onClick={() => setConfirmerRetrait(true)}>
                Retirer du portfolio…
              </button>
            ) : (
              <div className="alerte alerte--attention" role="alert">
                <p>La fiche et ses {fiche.photos.length} photo(s) seront supprimées du serveur. Le projet, lui, reste terminé avec son bilan.</p>
                <div className="actions-statut">
                  <button type="button" className="bouton bouton--secondaire" onClick={() => setConfirmerRetrait(false)}>Annuler</button>
                  <button type="button" className="bouton bouton--danger retirer-confirme" disabled={occupe} onClick={retirer}>
                    Oui, retirer
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Aperçu : même rendu que la carte de l'onglet Portfolio des élèves */}
        <aside className="edition-portfolio__apercu" aria-labelledby="titre-apercu">
          <h2 id="titre-apercu" className="petit texte-doux">Aperçu côté élève</h2>
          <article className="carte carte--media">
            {fiche.photos[0] ? (
              <figure className="media">
                <img src={`/uploads/${fiche.photos[0].chemin}`} alt={fiche.photos[0].legende || fiche.titre} />
                {fiche.photos.length > 1 && <span className="media__compteur">+{fiche.photos.length - 1} photo(s)</span>}
              </figure>
            ) : (
              <div className="media media--vide" aria-hidden="true">Pas de photo</div>
            )}
            <div className="carte__corps">
              <p className="surtitre">{CATEGORIES[fiche.categorie]} · {fiche.date_publication ? dateFr(fiche.date_publication) : 'pas encore publié'}</p>
              <h3 className="carte__titre">{fiche.titre}</h3>
              <p>{description || fiche.description_publique}</p>
              <BilanResume bilan={fiche.bilan} categorie={fiche.categorie} cadre={fiche.cadre} />
            </div>
          </article>
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------
// La page : liste, ou édition si ?fiche=… est dans l'URL
// ---------------------------------------------------------------------
export default function PortfolioAdmin() {
  const [params, setParams] = useSearchParams();
  const idFiche = params.get('fiche');

  return idFiche
    ? <Edition key={idFiche} idFiche={idFiche} onRetour={() => setParams({})} />
    : <Liste onOuvrir={(id) => setParams({ fiche: String(id) })} />;
}
