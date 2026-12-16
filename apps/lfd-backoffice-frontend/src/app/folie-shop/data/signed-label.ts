/**
 * **Le seul signe des nombres de la Folie Shop** : « − 3 », « + 12 », et rien
 * devant zéro. Le signe moins et son espace insécable, jamais le trait d'union
 * qu'écrit `Intl`.
 *
 * @param size la grandeur déjà écrite, sans signe.
 */
export function signedLabel(size: string, value: number | bigint): string {
  if (value < 0) {
    return `−\u00a0${size}`;
  }
  return value > 0 ? `+\u00a0${size}` : size;
}

/** Ce qui manque porte son « − » ; ce qu'on a ne porte pas de « + ». */
export function minusLabel(size: string, value: number | bigint): string {
  return value < 0 ? signedLabel(size, value) : size;
}

/** « − 3 », « + 12 », « 0 ». */
export function signedPieces(pieces: number): string {
  return signedLabel(String(Math.abs(pieces)), pieces);
}
