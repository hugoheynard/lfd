/**
 * Les mots du dialogue **« Enregistrer le retrait »** des rattrapages (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.1 et § 19) : le jour de réception, dit en toutes lettres, et la
 * facture qui le prendra.
 *
 * La phrase ne nomme pas de mois : un client facturé chaque semaine ou deux
 * fois par mois n'a pas de « facture de novembre ». Elle dit la règle de
 * l'assiette, vraie pour tous les rythmes : la facture qui couvre ce jour, ou
 * la suivante si elle est déjà émise.
 *
 * Le jour est un jour CIVIL de Paris (`AAAA-MM-JJ`) : il se lit en UTC, comme
 * il est construit, pour qu'aucun fuseau du poste ne le décale d'un jour.
 */

const CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAY_PARTS = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

interface CivilDayParts {
  readonly day: string;
  readonly month: string;
  readonly year: string;
}

function partsOf(day: string): CivilDayParts | null {
  const match = CIVIL_DAY.exec(day);
  if (match === null) {
    return null;
  }
  const [, year, month, date] = match.map(Number);
  const parts = DAY_PARTS.formatToParts(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1)));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  const dayOfMonth = part('day');
  return {
    day: dayOfMonth === '1' ? '1er' : dayOfMonth,
    month: part('month'),
    year: part('year'),
  };
}

/** « 28 novembre 2026 », « 1er décembre 2026 » — un jour civil en toutes lettres. */
export function civilDayLabel(day: string): string {
  const parts = partsOf(day);
  return parts === null ? day : `${parts.day} ${parts.month} ${parts.year}`;
}

/**
 * La phrase que le dialogue affiche avant d'enregistrer : le jour de
 * réception, la facture qui le prendra, et l'irréversibilité du geste.
 */
export function receptionSentence(day: string): string {
  return (
    `Reçue le ${civilDayLabel(day)} — elle entrera dans la facture du client qui couvre ce ` +
    'jour, ou dans la suivante si celle-ci est déjà émise. Ce jour ne pourra plus changer.'
  );
}
