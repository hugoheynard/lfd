import { InvalidPosterColorError } from "./programme-errors.js";

const HEX = /^#[0-9a-f]{6}$/u;

/**
 * **La couleur d'une affiche**, `#rrggbb` en minuscules ; `null` : aucune. Le
 * site en déduit l'encre lisible : ici, seule sa forme compte.
 *
 * @param held la couleur en place, gardée quand l'envoi n'en dit rien.
 * @throws {InvalidPosterColorError} ce n'est pas une couleur à six chiffres.
 */
export function posterColorOf(
  input: string | null | undefined,
  held: string | null = null,
): string | null {
  if (input === undefined) {
    return held;
  }
  const color = input?.trim().toLowerCase() ?? "";
  if (color === "") {
    return null;
  }
  if (!HEX.test(color)) {
    throw new InvalidPosterColorError(color);
  }
  return color;
}
