import { instantToLocal } from "@lfd/contracts";

/**
 * **Ce qu'une impression provisoire porte sur chaque page** (Hugo,
 * 2026-11-24 et 2026-11-28) : un tampon rouge encadré, « PROVISOIRE », puis
 * le jour du lot, l'heure du tirage **à l'heure de Paris** et le numéro
 * d'impression de la journée. Une fiche qui traîne dit d'elle-même qu'elle n'est pas le papier
 * arrêté, et laquelle elle est.
 */
export interface ProvisionalStamp {
  readonly run: number;
  readonly printedAt: Date;
}

/** Le pied d'une impression provisoire, à la place de « Arrêté par … ». */
export const PROVISIONAL_FOOTER = "Provisoire — plan non arrêté";

/** Le rouge du tampon : celui d'un tampon encreur, lisible en noir et blanc par son cadre. */
export const PROVISIONAL_STAMP_RED = "#D0021B";

/**
 * Les deux lignes du tampon, qui remplace le bandeau d'en-tête : « PROVISOIRE »,
 * puis le jour du lot, l'heure du tirage à Paris et son numéro.
 */
export function provisionalStampLines(
  serviceDay: string,
  stamp: ProvisionalStamp,
): readonly [string, string] {
  const dayMonth = `${serviceDay.slice(8, 10)}/${serviceDay.slice(5, 7)}`;
  const { time } = instantToLocal(stamp.printedAt);
  return ["PROVISOIRE", `${dayMonth} · tiré à ${time} · #${String(stamp.run)}`];
}
