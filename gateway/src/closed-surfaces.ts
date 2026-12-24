/**
 * **Folie Event est fermé au public** (`documentation/ops/securite-frontiere-de-confiance.md`,
 * § 5). L'API sert les inscriptions, les billets et la porte sans compte : sans
 * ce refus, les déployer les ouvrirait à tous, sous l'adresse de la boutique.
 *
 * 🔴 On nomme ce qui PASSE (`folie-event/admin`, l'équipe, derrière ses droits),
 * jamais ce qui se ferme : une adresse ajoutée demain à l'API est fermée d'office.
 */
const SURFACE = "folie-event";
const STAFF = "admin";

/** @param path le chemin transmis à l'API, préfixe retiré. */
export function isClosedSurface(path: string): boolean {
  const [surface, area] = path
    .split(/[/\\]|%2f|%5c/iu)
    .filter(Boolean)
    .map(readable);
  return surface === SURFACE && area !== STAFF;
}

/**
 * Un segment comme l'API pourrait le lire : Express ignore la casse. Indécodable,
 * il reste tel quel : une adresse mal écrite de la boutique suit son cours.
 */
function readable(segment: string): string {
  try {
    return decodeURIComponent(segment).toLowerCase();
  } catch {
    return segment.toLowerCase();
  }
}
