// Onglet Stock & Tarifs : les consommables (filaments, peintures, tee-shirts)
//   API (routes/admin/stock.js) :
//     GET   /api/admin/stock          -> la liste
//     POST  /api/admin/stock          -> créer un consommable
//     POST  /api/admin/stock/:id      -> { quantite: 1000 } ajoute, { quantite: -140 } retire
//     PATCH /api/admin/stock/:id      -> nom, couleur, prix, est_actif (en vente ou non)
// Le matériel (imprimantes) n'a pas de stock : il n'apparaît pas ici.
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { euros, nomProduit, quantite as formatQuantite } from '../../utils/format.js';
import illuFilament from './images/filament.svg';
import illuPeinture from './images/peinture.svg';
import illuTeeShirt from './images/tee_shirt.svg';
import './Stock.css';

// ---------------------------------------------------------------------
// Réglages par catégorie
// Pour mettre ta photo de bobine PLA : dépose-la dans pages/admin/images/
// (ex. filament.jpg) et change l'import illuFilament ci-dessus.
// ---------------------------------------------------------------------
const CATEGORIES_STOCK = {
  // fond : couleur derrière l'image quand elle ne remplit pas tout son cadre (carte ouverte)
  filament: { titre: 'Filaments', unite: 'kg', image: illuFilament, fond: '#e6f6f4', seuilBas: 250 },
  peinture: { titre: 'Peintures', unite: 'ml', image: illuPeinture, fond: '#fffaeb', seuilBas: 100 },
  tee_shirt: { titre: 'Tee-shirts', unite: 'unite', image: illuTeeShirt, fond: '#eef4ff', seuilBas: 5 },
};
// unite_prix -> unité du stock et libellé du prix
const UNITE_STOCK = { kg: 'g', ml: 'ml', unite: 'unités' };
const LIBELLE_PRIX = { kg: '€ / kg', ml: '€ / ml', unite: '€ / unité' };

// Petite pastille de couleur à côté du nom (couleur inconnue -> pas de pastille)
const COULEURS = {
  noir: '#1a1a1a', blanc: '#ffffff', rouge: '#d92d20', bleu: '#1570ef', vert: '#079455',
  jaune: '#fdb022', orange: '#f79009', gris: '#98a2b3', violet: '#7a5af8', rose: '#ee46bc',
};

// "25,50" ou "25.5" -> 2550 centimes ; vide ou invalide -> null
function versCentimes(texte) {
  const n = Number(String(texte).trim().replace(',', '.'));
  return texte === '' || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100);
}

// 'rupture' | 'bas' | 'ok'
function niveauStock(p) {
  const q = Number(p.quantite_stock);
  if (q <= 0) return 'rupture';
  return q < (CATEGORIES_STOCK[p.categorie]?.seuilBas ?? 0) ? 'bas' : 'ok';
}

// ---------------------------------------------------------------------
// Formulaire : créer un consommable, ou modifier un existant (produit fourni)
// ---------------------------------------------------------------------
function FormProduit({ produit, onEnregistre, onAnnuler }) {
  const creation = !produit;
  const [nom, setNom] = useState(produit?.nom ?? '');
  const [categorie, setCategorie] = useState(produit?.categorie ?? 'filament');
  const [couleur, setCouleur] = useState(produit?.couleur ?? '');
  // Affiché « à la française » : 2700 centimes -> "27,00"
  const [prix, setPrix] = useState(produit ? (produit.prix_centimes / 100).toFixed(2).replace('.', ',') : '');
  const [stockInitial, setStockInitial] = useState('');
  const [enVente, setEnVente] = useState(produit?.est_actif ?? true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');

  // L'unité découle de la catégorie : un filament se vend au kg, une peinture au ml...
  const unite = produit?.unite_prix ?? CATEGORIES_STOCK[categorie].unite;
  const id = produit ? `p${produit.id_produit}` : 'nouveau';

  const envoyer = async (e) => {
    e.preventDefault();
    const prixCentimes = versCentimes(prix);
    if (prixCentimes === null) return setErreur('Prix invalide (ex. 25,50)');
    setEnvoi(true);
    setErreur('');
    try {
      const corps = creation
        ? {
          nom: nom.trim(), categorie, couleur: couleur.trim() || null, unite_prix: unite,
          prix_centimes: prixCentimes, quantite_stock: Number(stockInitial) || 0,
        }
        : { nom: nom.trim(), couleur: couleur.trim() || null, prix_centimes: prixCentimes, est_actif: enVente };
      const resultat = await api(creation ? '/admin/stock' : `/admin/stock/${produit.id_produit}`, {
        method: creation ? 'POST' : 'PATCH',
        body: corps,
      });
      onEnregistre(resultat, creation ? `${nomProduit(resultat)} ajouté ✓` : 'Modifications enregistrées ✓');
    } catch (err) {
      setErreur(err.message);
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form className={creation ? 'carte panneau form-produit' : 'form-produit'} onSubmit={envoyer}>
      {creation && <h2>Nouveau consommable</h2>}
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}

      <div className="form-produit__grille">
        {creation && (
          <div className="champ">
            <label htmlFor={`${id}-cat`}>Catégorie</label>
            <select id={`${id}-cat`} value={categorie} onChange={(e) => setCategorie(e.target.value)}>
              {Object.entries(CATEGORIES_STOCK).map(([cle, c]) => <option key={cle} value={cle}>{c.titre}</option>)}
            </select>
          </div>
        )}
        <div className="champ">
          <label htmlFor={`${id}-nom`}>Nom <span className="obligatoire">*</span></label>
          <input id={`${id}-nom`} required maxLength={120} value={nom} onChange={(e) => setNom(e.target.value)}
            placeholder={categorie === 'filament' ? 'Bobine PLA' : categorie === 'peinture' ? 'Peinture acrylique' : 'Tee-shirt coton taille M'} />
        </div>
        <div className="champ">
          <label htmlFor={`${id}-couleur`}>Couleur</label>
          <input id={`${id}-couleur`} maxLength={40} value={couleur} onChange={(e) => setCouleur(e.target.value)} placeholder="Rouge" />
        </div>
        <div className="champ">
          <label htmlFor={`${id}-prix`}>Prix ({LIBELLE_PRIX[unite]}) <span className="obligatoire">*</span></label>
          {/* type="text" et pas "number" : un champ nombre peut refuser la virgule
              selon le navigateur, alors qu'en France on tape « 25,50 ». */}
          <input id={`${id}-prix`} type="text" inputMode="decimal" required
            pattern="\d+([.,]\d{1,2})?" title="Un prix en euros, ex. 25,50"
            value={prix} onChange={(e) => setPrix(e.target.value)} placeholder="25,50" />
        </div>
        {creation && (
          <div className="champ">
            <label htmlFor={`${id}-stock`}>Stock de départ ({UNITE_STOCK[unite]})</label>
            <input id={`${id}-stock`} type="number" min="0" step="any" value={stockInitial}
              onChange={(e) => setStockInitial(e.target.value)} placeholder="0" />
          </div>
        )}
      </div>

      {!creation && (
        <label className="case-en-vente">
          <input type="checkbox" checked={enVente} onChange={(e) => setEnVente(e.target.checked)} />
          En vente (proposé aux élèves dans le formulaire de projet)
        </label>
      )}
      {!creation && (
        <p className="aide">Le nouveau prix ne s’applique qu’aux prochaines clôtures : les bilans déjà faits gardent leur prix.</p>
      )}

      <div className="actions-form">
        <button type="button" className="bouton bouton--secondaire" onClick={onAnnuler}>Annuler</button>
        <button type="submit" className="bouton bouton--primaire" disabled={envoi}>
          {creation ? 'Ajouter' : 'Enregistrer'}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------
// Entrée / sortie de stock : réception d'une commande, bobine abîmée...
// ---------------------------------------------------------------------
function MouvementStock({ produit, onEnregistre, onAnnuler }) {
  const [qte, setQte] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState('');
  const unite = UNITE_STOCK[produit.unite_prix];
  const id = `mvt${produit.id_produit}`;

  const bouger = async (signe, valeur = qte) => {
    const n = Number(valeur);
    if (!(n > 0)) return setErreur(`Indique une quantité en ${unite}`);
    setEnvoi(true);
    setErreur('');
    try {
      const resultat = await api(`/admin/stock/${produit.id_produit}`, { method: 'POST', body: { quantite: signe * n } });
      onEnregistre(resultat, `${signe > 0 ? '+' : '−'}${formatQuantite(n, produit.unite_prix)} sur ${nomProduit(produit)} ✓`);
    } catch (err) {
      setErreur(err.message); // ex. « Stock insuffisant pour ce retrait »
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <form className="mouvement" onSubmit={(e) => { e.preventDefault(); bouger(+1); }}>
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      <label htmlFor={id}>Quantité ({unite})</label>
      <div className="mouvement__ligne">
        {/* autoFocus : le curseur est déjà dans le champ quand le panneau s'ouvre */}
        <input id={id} className="mouvement__qte" type="number" min="0" step="any" autoFocus
          value={qte} onChange={(e) => setQte(e.target.value)} />
        <button type="submit" className="bouton bouton--primaire" disabled={envoi}>Ajouter</button>
        <button type="button" className="bouton bouton--danger mouvement__retirer" disabled={envoi} onClick={() => bouger(-1)}>Retirer</button>
      </div>
      {produit.categorie === 'filament' && (
        <button type="button" className="lien" disabled={envoi} onClick={() => bouger(+1, 1000)}>
          + 1 bobine reçue (1 000 g)
        </button>
      )}
      <button type="button" className="lien mouvement__fermer" onClick={onAnnuler}>Fermer</button>
    </form>
  );
}

// ---------------------------------------------------------------------
// Une carte = un consommable
// ---------------------------------------------------------------------
function CarteProduit({ produit, onMaj }) {
  const [ouvert, setOuvert] = useState(null); // 'mouvement' | 'modifier' | null
  const carteRef = useRef(null);
  const cat = CATEGORIES_STOCK[produit.categorie];

  // Carte ouverte = elle prend toute la largeur de la grille (voir .produit--ouvert
  // dans Stock.css), donc elle peut changer de place : on la garde à l'écran.
  useEffect(() => {
    if (ouvert) carteRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [ouvert]);
  const niveau = niveauStock(produit);
  const pastille = COULEURS[String(produit.couleur ?? '').toLowerCase()];

  const fini = (p, message) => { setOuvert(null); onMaj(p, message); };

  return (
    <article
      ref={carteRef}
      className={['carte produit', !produit.est_actif && 'produit--retire', ouvert && 'produit--ouvert'].filter(Boolean).join(' ')}
    >
      <img className="produit__image" src={cat.image} alt="" width="320" height="120" style={{ background: cat.fond }} />
      <div className="produit__corps">
        <h3 className="produit__nom">
          {pastille && <span className="pastille" style={{ background: pastille }} aria-hidden="true" />}
          {nomProduit(produit)}
        </h3>
        <p className="produit__prix">{euros(produit.prix_centimes)} <span className="texte-doux">{LIBELLE_PRIX[produit.unite_prix].replace('€ ', '')}</span></p>
        <p className="produit__stock">
          <strong>{formatQuantite(produit.quantite_stock, produit.unite_prix)}</strong> en stock
        </p>
        <div className="produit__badges">
          {niveau === 'rupture' && <span className="badge badge--refuse">Rupture</span>}
          {niveau === 'bas' && <span className="badge badge--en_preparation">Stock bas</span>}
          {!produit.est_actif && <span className="badge badge--soumis">Retiré de la vente</span>}
        </div>

        {!ouvert && (
          <div className="produit__actions">
            <button type="button" className="bouton bouton--secondaire" onClick={() => setOuvert('mouvement')}>
              Entrée / sortie<span className="visuellement-cache"> de stock pour {nomProduit(produit)}</span>
            </button>
            <button type="button" className="lien" onClick={() => setOuvert('modifier')}>
              Modifier<span className="visuellement-cache"> {nomProduit(produit)}</span>
            </button>
          </div>
        )}
        {ouvert === 'mouvement' && <MouvementStock produit={produit} onEnregistre={fini} onAnnuler={() => setOuvert(null)} />}
        {ouvert === 'modifier' && <FormProduit produit={produit} onEnregistre={fini} onAnnuler={() => setOuvert(null)} />}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------
// La page
// ---------------------------------------------------------------------
export default function Stock() {
  const [produits, setProduits] = useState(null);
  const [erreur, setErreur] = useState('');
  const [succes, setSucces] = useState('');
  const [filtre, setFiltre] = useState('tous');
  const [voirRetires, setVoirRetires] = useState(false);
  const [ajout, setAjout] = useState(false);

  useEffect(() => {
    api('/admin/stock').then(setProduits).catch((e) => setErreur(e.message));
  }, []);

  // Le back renvoie le produit à jour : on le remplace dans la liste (ou on l'ajoute)
  // sans tout recharger. On crée un NOUVEAU tableau : React ne voit pas une modif "sur place".
  const maj = (p, message) => {
    setProduits((liste) => (liste.some((x) => x.id_produit === p.id_produit)
      ? liste.map((x) => (x.id_produit === p.id_produit ? p : x))
      : [...liste, p]));
    setSucces(message);
    setAjout(false);
  };

  const visibles = (produits ?? []).filter((p) => (voirRetires || p.est_actif) && (filtre === 'tous' || p.categorie === filtre));
  const aCommander = (produits ?? []).filter((p) => p.est_actif && niveauStock(p) !== 'ok');

  return (
    <>
      <div className="titre-page">
        <div>
          <h1>Stock & Tarifs</h1>
          <p className="texte-doux">Les consommables du Fab Lab : quantités en stock et prix de vente.</p>
        </div>
        {!ajout && (
          <button type="button" className="bouton bouton--primaire" onClick={() => { setAjout(true); setSucces(''); }}>
            + Ajouter un consommable
          </button>
        )}
      </div>

      {succes && <p className="alerte alerte--succes" role="status">{succes}</p>}
      {erreur && <p className="alerte alerte--erreur" role="alert">{erreur}</p>}
      {ajout && <FormProduit onEnregistre={maj} onAnnuler={() => setAjout(false)} />}

      {aCommander.length > 0 && (
        <div className="alerte alerte--attention a-commander">
          <strong>À commander :</strong>{' '}
          {aCommander.map((p) => `${nomProduit(p)} (${niveauStock(p) === 'rupture' ? 'rupture' : formatQuantite(p.quantite_stock, p.unite_prix)})`).join(', ')}
        </div>
      )}

      <div className="barre-filtres">
        <div className="filtres" role="group" aria-label="Filtrer par catégorie">
          {[['tous', 'Tous'], ...Object.entries(CATEGORIES_STOCK).map(([c, v]) => [c, v.titre])].map(([cle, libelle]) => (
            <button key={cle} type="button" className="puce" aria-pressed={filtre === cle} onClick={() => setFiltre(cle)}>
              {libelle}
            </button>
          ))}
        </div>
        <label className="case-retires">
          <input type="checkbox" checked={voirRetires} onChange={(e) => setVoirRetires(e.target.checked)} />
          Afficher les produits retirés de la vente
        </label>
      </div>

      {!produits && !erreur && <p role="status">Chargement…</p>}
      {produits && visibles.length === 0 && <p className="vide">Aucun consommable ici.</p>}

      {/* Une section par catégorie (seulement celles qui ont des produits à afficher) */}
      {Object.entries(CATEGORIES_STOCK).map(([cle, cat]) => {
        const liste = visibles.filter((p) => p.categorie === cle);
        if (!liste.length) return null;
        return (
          <section key={cle} className="section" aria-labelledby={`titre-${cle}`}>
            <h2 id={`titre-${cle}`}>{cat.titre} <span className="compteur">{liste.length}</span></h2>
            <div className="grille-produits">
              {liste.map((p) => <CarteProduit key={p.id_produit} produit={p} onMaj={maj} />)}
            </div>
          </section>
        );
      })}
    </>
  );
}
