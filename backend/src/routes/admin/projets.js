// =====================================================================
// routes/admin/projets.js — Suivi & Planning (côté admin)
// Monté dans routes/admin/index.js -> déjà protégé (connecté + admin)
//
//   GET   /api/admin/projets?statut=soumis    -> liste (filtre optionnel)
//   GET   /api/admin/projets/agenda           -> agenda (étapes), ?du=2026-11-01&au=2026-11-30
//   GET   /api/admin/projets/:id              -> détail (client, fichiers, étapes, bilan)
//   POST  /api/admin/projets/:id/statut       -> { statut, motif_refus?, fin_prevue? | duree?, commentaire? }
//   PATCH /api/admin/projets/:id/avancement   -> { fin_prevue } ou { duree } : la fin prévue
//   POST  /api/admin/projets/:id/cloture      -> « Projet fini » : bilan + consommations
//
// Les erreurs sont levées avec un status (400, 404, 409) : le gestionnaire
// d'erreurs de server.js les renvoie au front sous la forme { erreur: '...' }.
// =====================================================================
import { Router } from 'express';
import { query, transaction } from '../../db.js';
import { LIBELLES_STATUT, peutPasser, statutsSuivants } from '../../services/statuts.js';
import { prixLigneCentimes } from '../../services/prix.js';
import { chargerBilans } from '../../services/bilan.js';
import { envoyerMailSansAttendre, mailChangementStatut } from '../../services/mail.js';
import { emitToAdmins, emitToUser } from '../../realtime.js';

const router = Router();

// ---------------------------------------------------------------------
// Petits outils
// ---------------------------------------------------------------------

// Crée une erreur avec un code HTTP : throw erreur(404, 'Projet introuvable')
const erreur = (status, message) => Object.assign(new Error(message), { status });

// "12" -> 12 ; "abc", "-3", "" -> erreur 400
function lireId(valeur) {
  const id = Number(valeur);
  if (!Number.isInteger(id) || id <= 0) throw erreur(400, 'Identifiant invalide');
  return id;
}

// Durée "hh:mm" -> minutes. Les minutes sont obligatoires, les heures non :
//   "3:20" -> 200 ; "0:40" ou ":40" -> 40 ; absent -> null
//   "3:" (minutes manquantes), "1:75" (minutes > 59), "abc" -> erreur 400
function lireDuree(valeur, nomChamp) {
  if (valeur === undefined || valeur === null || valeur === '') return null;
  const morceaux = /^(\d{0,3}):(\d{1,2})$/.exec(String(valeur).trim());
  if (!morceaux) throw erreur(400, `${nomChamp} : format hh:mm attendu (ex. "3:20" ou "0:40")`);
  const heures = Number(morceaux[1] || 0); // heures vides = 0
  const minutes = Number(morceaux[2]);
  if (minutes > 59) throw erreur(400, `${nomChamp} : les minutes vont de 0 à 59`);
  return heures * 60 + minutes;
}

// Fin prévue d'une impression (ou de la préparation d'un tee-shirt), au choix :
//   { "fin_prevue": "2026-11-26T14:30:00+01:00" } -> cette date
//   { "duree": "3:20" }                           -> début + 3 h 20 (temps donné par le slicer)
//   rien                                          -> null
// "debut" = moment où l'impression / la préparation a commencé.
function lireFinPrevue(body, debut) {
  const { fin_prevue: date, duree } = body ?? {};
  const aDate = date !== undefined && date !== null && date !== '';
  const aDuree = duree !== undefined && duree !== null && duree !== '';
  if (aDate && aDuree) throw erreur(400, 'Envoie fin_prevue OU duree, pas les deux');

  if (aDuree) return new Date(new Date(debut).getTime() + lireDuree(duree, 'duree') * 60000);
  if (aDate) {
    const fin = new Date(date);
    if (Number.isNaN(fin.getTime())) throw erreur(400, 'fin_prevue : date invalide (ex. 2026-11-26T14:30:00+01:00)');
    if (fin <= new Date(debut)) throw erreur(400, 'La fin prévue doit être après le début');
    return fin;
  }
  return null;
}

// Statut -> type d'étape enregistré dans l'agenda (table etape).
// en_finition n'a pas d'étape propre : les temps de ponçage et de peinture
// sont saisis dans le bilan à la clôture.
const ETAPE_DU_STATUT = {
  accepte: 'acceptation',
  refuse: 'refus',
  en_impression: 'lancement_impression',
  en_preparation: 'flocage',
  pret: 'pret',
  termine: 'cloture',
};

// Les statuts "qui durent" : leur étape reste ouverte (date_fin vide) et ils
// ont une fin prévue -> jauge % + compte à rebours chez l'élève.
const ETAPES_EN_COURS = { en_impression: 'lancement_impression', en_preparation: 'flocage' };

// Début de l'impression / de la préparation en cours (sert à la jauge % de SuiviProjet)
// (le nom de colonne "fin_impression_prevue" sert aussi pour les tee-shirts)
const SQL_DEBUT_IMPRESSION = `(SELECT max(e.date_debut) FROM etape e
   WHERE e.id_projet = p.id_projet
     AND e.type_etape IN ('lancement_impression', 'flocage')) AS debut_impression`;

// Prévenir le client (écran qui se rafraîchit + mail) et les autres admins
function prevenir(projet, message = '') {
  emitToUser(projet.id_auteur, 'projet:maj', { id_projet: projet.id_projet });
  emitToAdmins('projet:maj', { id_projet: projet.id_projet });
  envoyerMailSansAttendre(
    mailChangementStatut(projet.email_client, projet.titre, LIBELLES_STATUT[projet.statut], message),
  );
}

// Lit un projet + l'email de son auteur. FOR UPDATE (dans une transaction) :
// la ligne est verrouillée jusqu'au COMMIT, donc deux admins qui cliquent
// en même temps ne peuvent pas changer le statut chacun de leur côté.
async function lireProjetVerrouille(db, id) {
  const { rows } = await db.query(
    `SELECT p.*, u.email AS email_client
       FROM projet p JOIN utilisateur u ON u.id_utilisateur = p.id_auteur
      WHERE p.id_projet = $1
        FOR UPDATE OF p`,
    [id],
  );
  if (!rows[0]) throw erreur(404, 'Projet introuvable');
  return rows[0];
}

// ---------------------------------------------------------------------
// GET /api/admin/projets?statut=soumis -> liste pour l'onglet Suivi
// ---------------------------------------------------------------------
router.get('/', async (req, res) => {
  const { statut } = req.query;
  if (statut !== undefined && !LIBELLES_STATUT[statut]) {
    throw erreur(400, `statut doit être : ${Object.keys(LIBELLES_STATUT).join(', ')}`);
  }

  const { rows } = await query(
    `SELECT p.id_projet, p.titre, p.categorie, p.cadre, p.statut, p.date_soumission, p.date_limite,
            p.progression_pct, p.fin_impression_prevue, ${SQL_DEBUT_IMPRESSION},
            json_build_object('id', u.id_utilisateur, 'email', u.email,
                              'prenom', u.prenom, 'nom', u.nom) AS client,
            pr.nom AS produit_nom, pr.couleur AS produit_couleur
       FROM projet p
       JOIN utilisateur u ON u.id_utilisateur = p.id_auteur
       JOIN produit pr    ON pr.id_produit = p.id_produit_choisi
      WHERE ($1::text IS NULL OR p.statut = $1)
      ORDER BY p.date_limite NULLS LAST, p.date_soumission`,
    [statut ?? null],
  );
  // statuts_suivants : les boutons que le front peut afficher (ex. ["accepte", "refuse"])
  res.json(rows.map((p) => ({ ...p, statuts_suivants: statutsSuivants(p.categorie, p.statut) })));
});

// ---------------------------------------------------------------------
// GET /api/admin/projets/agenda?du=2026-11-01&au=2026-11-30
// Par défaut : les 30 derniers jours jusqu'à aujourd'hui.
// (Déclarée AVANT /:id, sinon Express croirait que "agenda" est un id.)
// ---------------------------------------------------------------------
router.get('/agenda', async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const { du, au } = req.query;
  if ((du && !date.test(du)) || (au && !date.test(au))) {
    throw erreur(400, 'Dates au format AAAA-MM-JJ');
  }

  const { rows } = await query(
    `SELECT e.id_etape, e.type_etape, e.date_debut, e.date_fin, e.commentaire,
            p.id_projet, p.titre, p.categorie, p.statut,
            a.prenom AS admin_prenom,
            b.temps_impression_min   -- saisi par l'admin à la clôture (NULL avant)
       FROM etape e
       JOIN projet p           ON p.id_projet = e.id_projet
       LEFT JOIN utilisateur a ON a.id_utilisateur = e.id_admin
       LEFT JOIN bilan b       ON b.id_projet = p.id_projet
      WHERE e.date_debut >= COALESCE($1::date, current_date - 30)
        AND e.date_debut <  COALESCE($2::date, current_date) + 1
      ORDER BY e.date_debut`,
    [du || null, au || null],
  );
  res.json(rows);
});

// ---------------------------------------------------------------------
// GET /api/admin/projets/:id -> tout ce qu'il faut pour la fiche projet
// ---------------------------------------------------------------------
router.get('/:id', async (req, res) => {
  const id = lireId(req.params.id);
  const { rows } = await query(
    `SELECT p.*,
            json_build_object('id', u.id_utilisateur, 'email', u.email,
                              'prenom', u.prenom, 'nom', u.nom) AS client,
            pr.nom AS produit_nom, pr.couleur AS produit_couleur, ${SQL_DEBUT_IMPRESSION},
            (SELECT COALESCE(json_agg(json_build_object('id_fichier', f.id_fichier,
                     'nom_original', f.nom_original, 'type', f.type, 'taille_octets', f.taille_octets)
                     ORDER BY f.id_fichier), '[]')
               FROM fichier f WHERE f.id_projet = p.id_projet) AS fichiers,
            (SELECT COALESCE(json_agg(json_build_object('type_etape', e.type_etape,
                     'date_debut', e.date_debut, 'date_fin', e.date_fin,
                     'commentaire', e.commentaire, 'admin_prenom', a.prenom)
                     ORDER BY e.date_debut, e.id_etape), '[]')
               FROM etape e LEFT JOIN utilisateur a ON a.id_utilisateur = e.id_admin
              WHERE e.id_projet = p.id_projet) AS etapes
       FROM projet p
       JOIN utilisateur u ON u.id_utilisateur = p.id_auteur
       JOIN produit pr    ON pr.id_produit = p.id_produit_choisi
      WHERE p.id_projet = $1`,
    [id],
  );
  const projet = rows[0];
  if (!projet) throw erreur(404, 'Projet introuvable');

  const bilans = await chargerBilans([id]);
  res.json({
    ...projet,
    bilan: bilans[id] || null,
    statuts_suivants: statutsSuivants(projet.categorie, projet.statut),
  });
});

// ---------------------------------------------------------------------
// POST /api/admin/projets/:id/statut -> faire avancer le projet
//   { "statut": "accepte" }
//   { "statut": "refuse", "motif_refus": "Fichier .stl illisible" }
//   { "statut": "en_impression", "duree": "3:20" }     (fin prévue = maintenant + 3 h 20)
//   { "statut": "en_preparation", "fin_prevue": "2026-11-27T12:00:00+01:00" }
//   (fin prévue facultative : on peut la donner plus tard avec PATCH /avancement)
// Pour "termine", passer par /cloture (il faut le bilan).
// ---------------------------------------------------------------------
router.post('/:id/statut', async (req, res) => {
  const id = lireId(req.params.id);
  const { statut, commentaire } = req.body ?? {};
  const motif = String(req.body?.motif_refus ?? '').trim();
  if (!LIBELLES_STATUT[statut]) throw erreur(400, 'Statut inconnu');
  if (statut === 'termine') throw erreur(400, 'Pour terminer un projet, utilise POST /:id/cloture');
  if (statut === 'refuse' && !motif) throw erreur(400, 'motif_refus obligatoire pour un refus');

  // Même heure pour le début de l'étape et le calcul de la fin prévue
  const maintenant = new Date();
  const enCours = Boolean(ETAPES_EN_COURS[statut]);
  const finPrevue = enCours ? lireFinPrevue(req.body, maintenant) : null;

  const projet = await transaction(async (db) => {
    const p = await lireProjetVerrouille(db, id);

    // La machine à états de services/statuts.js décide si le passage est permis
    if (!peutPasser(p.categorie, p.statut, statut)) {
      const possibles = statutsSuivants(p.categorie, p.statut);
      throw erreur(409, `Impossible de passer de « ${p.statut} » à « ${statut} »`
        + ` (possible : ${possibles.join(', ') || 'aucun'})`);
    }

    // On quitte l'impression (ou la préparation) : son étape se termine maintenant
    if (ETAPES_EN_COURS[p.statut]) {
      await db.query(
        `UPDATE etape SET date_fin = $3
          WHERE id_projet = $1 AND type_etape = $2 AND date_fin IS NULL`,
        [id, ETAPES_EN_COURS[p.statut], maintenant],
      );
    }

    // Colonnes du projet à mettre à jour selon le nouveau statut
    const { rows } = await db.query(
      `UPDATE projet SET
          statut = $2::text,
          motif_refus = CASE WHEN $2::text = 'refuse' THEN $3 ELSE motif_refus END,
          -- NULL = le % est calculé par le front entre le début et la fin prévue
          progression_pct = CASE WHEN $5 THEN NULL
                                 WHEN statut IN ('en_impression', 'en_preparation') THEN 100
                                 ELSE progression_pct END,
          fin_impression_prevue = CASE WHEN $5 THEN $4::timestamptz ELSE fin_impression_prevue END
        WHERE id_projet = $1
        RETURNING *`,
      [id, statut, motif || null, finPrevue, enCours],
    );

    // Impression / préparation : étape "ouverte" (date_fin vide). Les autres sont instantanées.
    await db.query(
      `INSERT INTO etape (id_projet, id_admin, type_etape, date_debut, date_fin, commentaire)
       VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN NULL ELSE $4::timestamptz END, $6)`,
      [id, req.user.id_utilisateur, ETAPE_DU_STATUT[statut], maintenant, enCours, commentaire || motif || null],
    );

    return { ...rows[0], email_client: p.email_client };
  });

  prevenir(projet, statut === 'refuse' ? `Motif : ${motif}` : '');
  res.json({ ...projet, statuts_suivants: statutsSuivants(projet.categorie, projet.statut) });
});

// ---------------------------------------------------------------------
// PATCH /api/admin/projets/:id/avancement -> changer la fin prévue
//   { "duree": "3:20" }                              -> début de l'impression + 3 h 20 (slicer)
//   { "fin_prevue": "2026-11-26T14:30:00+01:00" }    -> cette date (ex. tee-shirt prêt jeudi midi)
// Le % n'est JAMAIS saisi : le front le calcule entre le début et la fin prévue.
// Seulement pendant l'impression (3D) ou la préparation (tee-shirt).
// ---------------------------------------------------------------------
router.patch('/:id/avancement', async (req, res) => {
  const id = lireId(req.params.id);

  // Statut + début de l'étape en cours (impression ou flocage encore ouverte)
  const { rows: [p] } = await query(
    `SELECT p.statut,
            (SELECT max(e.date_debut) FROM etape e
              WHERE e.id_projet = p.id_projet AND e.type_etape = ANY($2) AND e.date_fin IS NULL) AS debut
       FROM projet p WHERE p.id_projet = $1`,
    [id, Object.values(ETAPES_EN_COURS)],
  );
  if (!p) throw erreur(404, 'Projet introuvable');
  if (!ETAPES_EN_COURS[p.statut]) throw erreur(409, 'Le projet n\'est ni en impression ni en préparation');

  // Pas d'étape ouverte (vieux projet de démo) : on compte à partir de maintenant
  const fin = lireFinPrevue(req.body, p.debut ?? new Date());
  if (!fin) throw erreur(400, 'Envoie fin_prevue (une date) ou duree (hh:mm)');

  const { rows } = await query(
    `UPDATE projet SET fin_impression_prevue = $2, progression_pct = NULL
      WHERE id_projet = $1 RETURNING *`,
    [id, fin],
  );

  // Pas de mail, juste le rafraîchissement des écrans (jauge + compte à rebours)
  emitToUser(rows[0].id_auteur, 'projet:maj', { id_projet: id });
  emitToAdmins('projet:maj', { id_projet: id });
  res.json(rows[0]);
});

// ---------------------------------------------------------------------
// POST /api/admin/projets/:id/cloture -> « Projet fini »
// {
//   "consommations": [ { "id_produit": 2, "quantite": 140 },     // 140 g de PLA
//                      { "id_produit": 6, "quantite": 15 } ],    // 15 ml de peinture
//   "temps_impression": "3:20",     (hh:mm, converti en minutes par le back)
//   "temps_poncage": "0:45",        (absent = pas de ponçage)
//   "temps_peinture": "1:00"        (absent = pas de peinture)
// }
// UNE transaction : si une seule étape échoue (stock insuffisant...), rien n'est enregistré.
// ---------------------------------------------------------------------
router.post('/:id/cloture', async (req, res) => {
  const id = lireId(req.params.id);
  const body = req.body ?? {};
  const tempsImpression = lireDuree(body.temps_impression, 'temps_impression');
  const tempsPoncage = lireDuree(body.temps_poncage, 'temps_poncage');
  const tempsPeinture = lireDuree(body.temps_peinture, 'temps_peinture');

  // Vérifier la liste des consommations avant de toucher à la base
  const consommations = body.consommations;
  if (!Array.isArray(consommations) || consommations.length === 0) {
    throw erreur(400, 'consommations : liste obligatoire, ex. [{ "id_produit": 2, "quantite": 140 }]');
  }
  const dejaVus = new Set();
  for (const c of consommations) {
    const idProduit = lireId(c?.id_produit);
    if (!(typeof c.quantite === 'number' && c.quantite > 0)) {
      throw erreur(400, `Quantité invalide pour le produit ${idProduit}`);
    }
    if (dejaVus.has(idProduit)) throw erreur(400, `Produit ${idProduit} en double : additionne les quantités`);
    dejaVus.add(idProduit);
  }

  const projet = await transaction(async (db) => {
    const p = await lireProjetVerrouille(db, id);
    if (!peutPasser(p.categorie, p.statut, 'termine')) {
      throw erreur(409, `Seul un projet « pret » peut être clôturé (statut actuel : ${p.statut})`);
    }
    if (p.categorie === 'tee_shirt' && tempsImpression !== null) {
      throw erreur(400, 'Pas de temps d\'impression pour un tee-shirt');
    }

    // 1. Retirer du stock, produit par produit. "quantite_stock >= $2" : si le
    //    stock ne suffit pas, aucune ligne n'est modifiée -> on annule tout.
    //    RETURNING donne le prix actuel, qu'on va figer dans la consommation.
    const lignes = [];
    for (const c of consommations) {
      const { rows } = await db.query(
        `UPDATE produit SET quantite_stock = quantite_stock - $2
          WHERE id_produit = $1 AND est_consommable AND quantite_stock >= $2
          RETURNING id_produit, nom, couleur, unite_prix, prix_centimes`,
        [c.id_produit, c.quantite],
      );
      if (!rows[0]) {
        const { rows: existe } = await db.query(
          'SELECT nom, couleur, quantite_stock FROM produit WHERE id_produit = $1 AND est_consommable',
          [c.id_produit],
        );
        if (!existe[0]) throw erreur(400, `Consommable ${c.id_produit} introuvable`);
        const { nom, couleur, quantite_stock: reste } = existe[0];
        throw erreur(409, `Stock insuffisant : ${nom} ${couleur ?? ''} (reste ${reste}, demandé ${c.quantite})`);
      }
      lignes.push({ ...rows[0], quantite: c.quantite });
    }

    // 2. Le bilan. Prix total = somme des lignes (services/prix.js).
    //    Délai de livraison = jours entre la soumission et aujourd'hui.
    const prixTotal = lignes.reduce(
      (total, l) => total + prixLigneCentimes(l.unite_prix, l.prix_centimes, l.quantite), 0,
    );
    const { rows: [bilan] } = await db.query(
      `INSERT INTO bilan (id_projet, temps_impression_min, poncage_fait, temps_poncage_min,
                          peinture_faite, temps_peinture_min, delai_livraison_jours, prix_total_centimes)
       VALUES ($1, $2, $3, $4, $5, $6, current_date - $7::date, $8)
       RETURNING id_bilan`,
      [id, tempsImpression, tempsPoncage !== null, tempsPoncage,
        tempsPeinture !== null, tempsPeinture, p.date_soumission, prixTotal],
    );

    // 3. Les consommations, avec le prix FIGÉ : si le prix du PLA change
    //    demain, ce bilan restera juste.
    for (const l of lignes) {
      await db.query(
        `INSERT INTO consommation (id_bilan, id_produit, quantite, prix_unitaire_centimes)
         VALUES ($1, $2, $3, $4)`,
        [bilan.id_bilan, l.id_produit, l.quantite, l.prix_centimes],
      );
    }

    // 4. Statut + 5. étape "cloture" dans l'agenda
    const { rows } = await db.query(
      `UPDATE projet SET statut = 'termine' WHERE id_projet = $1 RETURNING *`,
      [id],
    );
    await db.query(
      `INSERT INTO etape (id_projet, id_admin, type_etape, date_fin) VALUES ($1, $2, 'cloture', now())`,
      [id, req.user.id_utilisateur],
    );

    return { ...rows[0], email_client: p.email_client };
  });

  prevenir(projet, 'Votre projet est terminé, vous pouvez laisser un avis !');
  const bilans = await chargerBilans([id]);
  res.status(201).json({ ...projet, bilan: bilans[id] });
});

export default router;
