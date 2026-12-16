// Onglet Dépenses : récap de l'année = les consommables utilisés dans les projets
//   API : GET /api/admin/depenses?annee=2026  (routes/admin/depenses.js)
// Une ligne = un consommable d'un projet clôturé, au prix figé à la clôture.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { euros, nomProduit, quantite as formatQuantite } from '../../utils/format.js';
import { nomClient } from '../../utils/admin.js';
import './Depenses.css';

const CATEGORIES = { filament: 'Filaments', peinture: 'Peintures', tee_shirt: 'Tee-shirts' };
const PAR_UNITE = { kg: '/ kg', ml: '/ ml', unite: '/ u.' };

const jourCourt = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const moisLong = (cle) => {
  const [a, m] = cle.split('-');
  const texte = new Date(Number(a), Number(m) - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return texte.charAt(0).toUpperCase() + texte.slice(1); // "novembre 2026" -> "Novembre 2026"
};
// Mois de la clôture, à l'heure locale : "2026-11"
const cleMois = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
};

export default function Depenses() {
  // L'année et le filtre sont dans l'URL (?annee=2025&categorie=filament) :
  // on peut mettre la page en favori ou l'envoyer à quelqu'un
  const [params, setParams] = useSearchParams();
  const annee = params.get('annee') ?? String(new Date().getFullYear());
  const categorie = params.get('categorie') ?? 'tous';
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    setDonnees(null);
    setErreur('');
    api(`/admin/depenses?annee=${annee}`).then(setDonnees).catch((e) => setErreur(e.message));
  }, [annee]);

  const changer = (cle, valeur, parDefaut) => {
    const p = new URLSearchParams(params);
    if (valeur === parDefaut) p.delete(cle); else p.set(cle, valeur);
    setParams(p);
  };

  const lignes = (donnees?.lignes ?? []).filter((l) => categorie === 'tous' || l.categorie === categorie);
  const totalFiltre = lignes.reduce((t, l) => t + l.montant_centimes, 0);

  // Regroupe par mois (les lignes arrivent déjà triées, la plus récente en haut)
  const mois = [];
  for (const l of lignes) {
    const cle = cleMois(l.date_cloture);
    if (mois.at(-1)?.cle !== cle) mois.push({ cle, lignes: [] });
    mois.at(-1).lignes.push(l);
  }

  return (
    <>
      <div className="titre-page">
        <div>
          <h1>Récap des dépenses</h1>
          <p className="texte-doux">Les consommables utilisés dans les projets clôturés, au prix enregistré à la clôture.</p>
        </div>
        <div className="champ champ--court depenses__annee">
          <label htmlFor="annee">Année</label>
          <select id="annee" value={annee} onChange={(e) => changer('annee', e.target.value, String(new Date().getFullYear()))}>
            {(donnees?.annees ?? [Number(annee)]).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      {!donnees && !erreur && <p role="status">Chargement…</p>}

      {donnees && (
        <>
          {/* Les chiffres clés de l'année */}
          <dl className="chiffres">
            <div className="carte chiffres__case chiffres__case--total">
              <dt>Total {donnees.annee}</dt>
              <dd>{euros(donnees.total_centimes)}</dd>
              <dd className="petit texte-doux">{donnees.nb_projets} projet{donnees.nb_projets > 1 ? 's' : ''} clôturé{donnees.nb_projets > 1 ? 's' : ''}</dd>
            </div>
            {Object.entries(CATEGORIES).map(([cle, titre]) => (
              <div key={cle} className="carte chiffres__case">
                <dt>{titre}</dt>
                <dd>{euros(donnees.par_categorie[cle])}</dd>
              </div>
            ))}
          </dl>

          <div className="filtres depenses__filtres" role="group" aria-label="Filtrer par catégorie">
            {[['tous', 'Tout'], ...Object.entries(CATEGORIES)].map(([cle, libelle]) => (
              <button key={cle} type="button" className="puce" aria-pressed={categorie === cle}
                onClick={() => changer('categorie', cle, 'tous')}>
                {libelle}
              </button>
            ))}
          </div>

          {lignes.length === 0 && <p className="vide">Aucune dépense {categorie === 'tous' ? '' : 'de cette catégorie '}en {donnees.annee}.</p>}

          {mois.map(({ cle, lignes: lignesMois }) => {
            const totalMois = lignesMois.reduce((t, l) => t + l.montant_centimes, 0);
            return (
              <section key={cle} className="section" aria-labelledby={`mois-${cle}`}>
                <h2 id={`mois-${cle}`} className="depenses__mois">
                  <span>{moisLong(cle)}</span>
                  <span className="depenses__total-mois">{euros(totalMois)}</span>
                </h2>
                {/* Sur mobile, le tableau défile horizontalement dans son cadre */}
                <div className="carte depenses__cadre">
                  <table className="depenses__table">
                    {/* Largeurs fixes : les colonnes de tous les mois sont alignées */}
                    <colgroup>
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '23%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '27%' }} />
                      <col style={{ width: '8%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '9%' }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Projet</th>
                        <th scope="col">Élève</th>
                        <th scope="col">Consommable</th>
                        <th scope="col" className="nombre">Quantité</th>
                        <th scope="col" className="nombre">Prix</th>
                        <th scope="col" className="nombre">Montant</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lignesMois.map((l, i) => (
                        <tr key={`${l.id_projet}-${l.produit_nom}-${l.produit_couleur}-${i}`}>
                          <td>{jourCourt(l.date_cloture)}</td>
                          <td title={l.titre}>
                            <Link to={`/admin/suivi/${l.id_projet}`}>
                              <span className="depenses__id">#{l.id_projet}</span> {l.titre}
                            </Link>
                          </td>
                          <td>{nomClient(l.client)}</td>
                          <td>{nomProduit(l)}</td>
                          <td className="nombre">{formatQuantite(l.quantite, l.unite_prix)}</td>
                          <td className="nombre texte-doux">{euros(l.prix_unitaire_centimes)} {PAR_UNITE[l.unite_prix]}</td>
                          <td className="nombre"><strong>{euros(l.montant_centimes)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {categorie !== 'tous' && lignes.length > 0 && (
            <p className="depenses__sous-total">
              Total {CATEGORIES[categorie].toLowerCase()} {donnees.annee} : <strong>{euros(totalFiltre)}</strong>
            </p>
          )}
        </>
      )}
    </>
  );
}
