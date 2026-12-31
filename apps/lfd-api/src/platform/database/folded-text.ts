import { Prisma } from "./client/client.js";

/**
 * Un texte sans majuscules ni accents, en SQL : le même pli que le moteur commun
 * (`@lfd/contracts/text-search`), à comparer aux morceaux que rend `searchTermsOf`.
 *
 * Il ne tolère pas de faute de frappe : une recherche qui la veut résout les
 * textes approchés en mémoire, quand rien ne répond exactement.
 */
export function foldedText(text: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`REGEXP_REPLACE(NORMALIZE(LOWER(${text}), NFD), '[\\u0300-\\u036f]', '', 'g')`;
}
