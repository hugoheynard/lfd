/**
 * **Le logo de la maison** — le bonhomme au croissant, sans texte — servi par
 * la boutique depuis `public/brand/`. C'est le repli de tout article sans
 * photo (Hugo, 2026-10-28) : la boutique le montre à la place d'un cadre
 * vide, et le flux de la vitrine l'envoie en vignette, que l'agence exige
 * toujours (Hugo, 2026-12-02).
 *
 * UNE constante pour ses deux lecteurs : la boutique, qui sert le fichier et
 * l'affiche, et le flux, qui en publie l'adresse absolue. Un fichier renommé
 * d'un seul côté laisserait l'agence sur une adresse morte.
 *
 * Sans dépendance (ni zod) : la boutique l'importe par son sous-chemin
 * `@lfd/contracts/house-mark`, sans embarquer le baril.
 */

/** Le chemin du fichier sous l'origine de la boutique, sans barre initiale. */
export const HOUSE_MARK_PATH = "brand/lfc-mark.png";

/** Ses dimensions en pixels : le fichier ne change pas sans elles. */
export const HOUSE_MARK_WIDTH = 227;
export const HOUSE_MARK_HEIGHT = 264;

/**
 * L'URL absolue du logo, ou `null` sans origine connue : une adresse sans
 * hôte ne se télécharge pas, et on n'en invente pas.
 */
export function houseMarkUrl(origin: string | null): string | null {
  if (origin === null || origin === "") {
    return null;
  }
  return `${origin.replace(/\/+$/, "")}/${HOUSE_MARK_PATH}`;
}
