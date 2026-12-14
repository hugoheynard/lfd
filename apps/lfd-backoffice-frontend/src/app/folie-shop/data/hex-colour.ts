/**
 * La pastille d'une couleur telle que l'écran la montre en aperçu : `#RRGGBB`
 * seulement. Rien n'est refusé ici — `HexColour` le fait côté serveur, dans
 * ses mots ; l'aperçu se tait simplement tant que la saisie n'en est pas une.
 */
const HEX = /^#[0-9a-f]{6}$/iu;

/** La saisie, rognée et précédée d'un `#` s'il manque. */
export function normalizedHex(text: string): string {
  const trimmed = text.trim();
  return trimmed === '' || trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

/** La couleur à peindre en aperçu, ou `null` si la saisie n'est pas un `#RRGGBB`. */
export function previewHex(text: string): string | null {
  const hex = normalizedHex(text);
  return HEX.test(hex) ? hex.toUpperCase() : null;
}
