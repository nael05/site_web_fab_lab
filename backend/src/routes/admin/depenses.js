// =====================================================================
// routes/admin/depenses.js — Récap des dépenses (côté admin)
// Monté dans routes/admin/index.js -> déjà protégé (connecté + admin)
//
//   GET /api/admin/depenses?annee=2026
//
// Une « dépense » = un consommable utilisé dans un projet, enregistré à la
// clôture (table consommation). Rien de nouveau en base : on relit les bilans.
// Le prix est celui FIGÉ à la clôture (consommation.prix_unitaire_centimes),
// pas le prix actuel du stock : un changement de tarif ne réécrit pas le passé.
//
// Réponse :
// {
//   annee: 2026,
//   annees: [2026, 2025],                 -> pour le menu déroulant
//   total_centimes: 1100,
//   nb_projets: 2,
//   par_categorie: { filament: 350, peinture: 150, tee_shirt: 600 },
//   lignes: [ { date_cloture, id_projet, titre, client, produit_nom, produit_couleur,
//               categorie, quantite, unite_prix, prix_unitaire_centimes, montant_centimes } ]
// }
// =====================================================================
import { Router } from 'express';
import { query } from '../../db.js';
import { prixLigneCentimes } from '../../services/prix.js';

const router = Router();

const erreur = (status, message) => Object.assign(new Error(message), { status });

// L'année d'une clôture se lit à l'heure de Paris : une clôture le 31 décembre
// à 23 h 30 compte pour cette année-là, même si en heure UTC on est déjà le 1er janvier.
const ANNEE_CLOTURE = `EXTRACT(YEAR FROM b.date_cloture AT TIME ZONE 'Europe/Paris')::int`;

router.get('/', async (req, res) => {
  const anneeEnCours = new Date().getFullYear();
  const annee = req.query.annee === undefined ? anneeEnCours : Number(req.query.annee);
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) {
    throw erreur(400, 'annee : une année sur 4 chiffres, ex. 2026');
  }

  // Une ligne par consommable utilisé, la plus récente en haut
  const { rows } = await query(
    `SELECT b.date_cloture, p.id_projet, p.titre,
            json_build_object('prenom', u.prenom, 'nom', u.nom, 'email', u.email) AS client,
            pr.nom AS produit_nom, pr.couleur AS produit_couleur, pr.categorie, pr.unite_prix,
            c.quantite, c.prix_unitaire_centimes
       FROM consommation c
       JOIN bilan b       ON b.id_bilan = c.id_bilan
       JOIN projet p      ON p.id_projet = b.id_projet
       JOIN utilisateur u ON u.id_utilisateur = p.id_auteur
       JOIN produit pr    ON pr.id_produit = c.id_produit
      WHERE ${ANNEE_CLOTURE} = $1
      ORDER BY b.date_cloture DESC, p.id_projet DESC, pr.categorie, pr.nom`,
    [annee],
  );

  // Montant de chaque ligne : même calcul que la clôture (services/prix.js)
  const lignes = rows.map((l) => ({
    ...l,
    montant_centimes: prixLigneCentimes(l.unite_prix, l.prix_unitaire_centimes, l.quantite),
  }));

  // Totaux
  const parCategorie = { filament: 0, peinture: 0, tee_shirt: 0 };
  for (const l of lignes) parCategorie[l.categorie] = (parCategorie[l.categorie] ?? 0) + l.montant_centimes;
  const totalCentimes = lignes.reduce((t, l) => t + l.montant_centimes, 0);
  const nbProjets = new Set(lignes.map((l) => l.id_projet)).size;

  // Années qui ont au moins une clôture (+ l'année en cours, même vide)
  const { rows: annees } = await query(
    `SELECT DISTINCT ${ANNEE_CLOTURE} AS annee FROM bilan b ORDER BY annee DESC`,
  );
  const listeAnnees = [...new Set([anneeEnCours, ...annees.map((a) => a.annee)])].sort((a, b) => b - a);

  res.json({
    annee,
    annees: listeAnnees,
    total_centimes: totalCentimes,
    nb_projets: nbProjets,
    par_categorie: parCategorie,
    lignes,
  });
});

export default router;
