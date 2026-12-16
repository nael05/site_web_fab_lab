// Fin prévue d'une impression ou de la préparation d'un tee-shirt.
// Un menu déroulant pour choisir comment la donner :
//   - Durée : le temps annoncé par le slicer (le back l'ajoute à l'heure de lancement)
//   - Date  : le jour et l'heure de fin prévus
import ChampDuree, { DUREE_VIDE, dureeRemplie, versHhmm } from './ChampDuree.jsx';

// 3D : la durée du slicer est le plus pratique ; tee-shirt : une date
export const finPrevueVide = (categorie) => ({
  mode: categorie === 'impression_3d' ? 'duree' : 'date',
  duree: DUREE_VIDE,
  date: '',
});

// Ce qu'on envoie au back : { duree: "3:20" }, { fin_prevue: "2026-...Z" } ou {} si vide
export function corpsFinPrevue(v) {
  if (v.mode === 'duree' && dureeRemplie(v.duree)) return { duree: versHhmm(v.duree) };
  // datetime-local n'a pas de fuseau : new Date() le lit en heure locale (Paris)
  if (v.mode === 'date' && v.date) return { fin_prevue: new Date(v.date).toISOString() };
  return {};
}

export default function ChampFinPrevue({ id, categorie, valeur, onChange, requis = true }) {
  const est3d = categorie === 'impression_3d';
  return (
    <div className="fin-prevue">
      <div className="champ champ--court">
        <label htmlFor={`${id}-mode`}>Fin prévue {!requis && <span className="texte-doux">(facultatif)</span>}</label>
        <select id={`${id}-mode`} value={valeur.mode} onChange={(e) => onChange({ ...valeur, mode: e.target.value })}>
          <option value="duree">Durée</option>
          <option value="date">Date</option>
        </select>
      </div>

      {valeur.mode === 'duree' ? (
        <ChampDuree
          id={`${id}-duree`}
          label={est3d ? 'Temps d’impression prévu' : 'Temps de préparation prévu'}
          valeur={valeur.duree}
          onChange={(duree) => onChange({ ...valeur, duree })}
          requis={requis}
          aide={est3d
            ? 'Le temps donné par le slicer, compté à partir du lancement de l’impression.'
            : 'Compté à partir du début de la préparation.'}
        />
      ) : (
        <div className="champ champ--court">
          <label htmlFor={`${id}-date`}>{est3d ? 'Fin de l’impression' : 'Tee-shirt prêt le'}</label>
          <input
            id={`${id}-date`} type="datetime-local" required={requis}
            value={valeur.date} onChange={(e) => onChange({ ...valeur, date: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
