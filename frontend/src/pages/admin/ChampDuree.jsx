// Saisie d'une durée en deux champs : heures (facultatif) + minutes (0 à 59)
// Utilisé par la clôture (temps passés) et par la fin prévue (durée du slicer).
// La conversion hh:mm -> minutes est faite par le back.

// Une durée = { h: '3', m: '20' } (des textes, comme les valeurs des <input>)
export const DUREE_VIDE = { h: '', m: '' };

// { h: '3', m: '5' } -> "3:05" ; { h: '', m: '40' } -> "0:40"
export const versHhmm = ({ h, m }) => `${Number(h) || 0}:${String(Number(m) || 0).padStart(2, '0')}`;

export const dureeRemplie = ({ h, m }) => h !== '' || m !== '';

// requis = true  : minutes obligatoires
// requis = false : tout peut rester vide, mais dès que les heures sont remplies,
//                  les minutes deviennent obligatoires (« 3 h » s'écrit 3 h 0 min)
export default function ChampDuree({ id, label, valeur, onChange, requis = true, aide }) {
  const minutesObligatoires = requis || valeur.h !== '';
  return (
    <fieldset className="champ-duree">
      <legend>{label}</legend>
      <div className="duree-champs">
        <label htmlFor={`${id}-h`}>
          <input
            id={`${id}-h`} type="number" min="0" max="999" inputMode="numeric"
            value={valeur.h} onChange={(e) => onChange({ ...valeur, h: e.target.value })}
          />
          h
        </label>
        <label htmlFor={`${id}-m`}>
          <input
            id={`${id}-m`} type="number" min="0" max="59" inputMode="numeric" required={minutesObligatoires}
            value={valeur.m} onChange={(e) => onChange({ ...valeur, m: e.target.value })}
          />
          min {minutesObligatoires && <span className="obligatoire" aria-hidden="true">*</span>}
        </label>
      </div>
      {aide && <p className="aide">{aide}</p>}
    </fieldset>
  );
}
