import { InvalidSizeCodeError } from "../errors/size-chart-errors.js";

/** Au-delà, ce n'est plus un code de taille mais une phrase. */
const MAX_LENGTH = 20;

/**
 * Le **code d'une taille** dans sa grille (`XS`, `M`, `3M`, `TU`) : rogné,
 * de 1 à 20 caractères.
 *
 * Deux codes qui ne diffèrent que par la casse désignent la même taille
 * ({@link SizeCode.sameAs}) : « m » et « M » côte à côte dans une grille
 * seraient une faute de frappe, pas deux tailles.
 */
export class SizeCode {
  private constructor(readonly value: string) {}

  static of(raw: string): SizeCode {
    const value = raw.trim();
    if (value.length === 0 || value.length > MAX_LENGTH) {
      throw new InvalidSizeCodeError(raw, MAX_LENGTH);
    }
    return new SizeCode(value);
  }

  sameAs(other: SizeCode): boolean {
    return this.key === other.key;
  }

  /** La forme comparée : sans casse. */
  get key(): string {
    return SizeCode.keyOf(this.value);
  }

  /** La forme comparée d'une saisie brute, sans la valider : pour chercher, pas pour ranger. */
  static keyOf(raw: string): string {
    return raw.trim().toLocaleUpperCase("fr");
  }
}
