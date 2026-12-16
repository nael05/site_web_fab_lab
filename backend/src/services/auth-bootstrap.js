import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { query, transaction } from '../db.js';

function nomDepuisEmail(email) {
  const maj = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : null);
  const [prenom, nom] = email.split('@')[0].split('.');
  return { prenom: maj(prenom), nom: maj(nom) };
}

export async function initialiserAuthentification() {
  await query('ALTER TABLE utilisateur ADD COLUMN IF NOT EXISTS mot_de_passe_hash VARCHAR(255)');

  if (config.adminEmails.length === 0) {
    await query("UPDATE utilisateur SET role = 'client' WHERE role = 'admin'");
    return;
  }

  const { rows: adminsExistants } = await query(
    'SELECT email, mot_de_passe_hash FROM utilisateur WHERE email = ANY($1::text[])',
    [config.adminEmails],
  );
  const emailsAvecMotDePasse = new Set(adminsExistants.filter((admin) => admin.mot_de_passe_hash).map((admin) => admin.email));
  const initialisationNecessaire = config.adminEmails.some((email) => !emailsAvecMotDePasse.has(email));

  if (initialisationNecessaire &&
      (Buffer.byteLength(config.adminInitialPassword, 'utf8') < 8 || Buffer.byteLength(config.adminInitialPassword, 'utf8') > 72)) {
    throw new Error('ADMIN_INITIAL_PASSWORD doit contenir entre 8 et 72 octets');
  }

  const passwordHash = initialisationNecessaire ? await bcrypt.hash(config.adminInitialPassword, 12) : null;
  await transaction(async (db) => {
    await db.query(
      "UPDATE utilisateur SET role = 'client' WHERE role = 'admin' AND NOT (email = ANY($1::text[]))",
      [config.adminEmails],
    );
    for (const email of config.adminEmails) {
      const { prenom, nom } = nomDepuisEmail(email);
      if (passwordHash) {
        await db.query(
          `INSERT INTO utilisateur (email, prenom, nom, role, est_verifie, mot_de_passe_hash)
           VALUES ($1, $2, $3, 'admin', true, $4)
           ON CONFLICT (email) DO UPDATE SET
             prenom = COALESCE(utilisateur.prenom, EXCLUDED.prenom),
             nom = COALESCE(utilisateur.nom, EXCLUDED.nom),
             role = 'admin',
             est_verifie = true,
             mot_de_passe_hash = COALESCE(utilisateur.mot_de_passe_hash, EXCLUDED.mot_de_passe_hash)`,
          [email, prenom, nom, passwordHash],
        );
      } else {
        await db.query(
          `UPDATE utilisateur SET
             prenom = COALESCE(prenom, $2),
             nom = COALESCE(nom, $3),
             role = 'admin',
             est_verifie = true
           WHERE email = $1`,
          [email, prenom, nom],
        );
      }
    }
  });
}
