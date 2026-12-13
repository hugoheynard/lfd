import { InvalidHexColourError } from "../errors/colour-errors.js";

const HEX = /^#[0-9A-F]{6}$/u;

/**
 * La **pastille** d'une couleur, `#RRGGBB` (`plan-catalogue.md`, § 5.5).
 *
 * Rangée en majuscules : `#1a1a1a` et `#1A1A1A` sont la même couleur, et une
 * seule écriture évite qu'un changement de casse passe pour un changement.
 */
export class HexColour {
  private constructor(readonly value: string) {}

  /** @throws {InvalidHexColourError} ce n'est pas un `#RRGGBB`. */
  static of(raw: string): HexColour {
    const value = raw.trim().toUpperCase();
    if (!HEX.test(value)) {
      throw new InvalidHexColourError(raw);
    }
    return new HexColour(value);
  }

  equals(other: HexColour): boolean {
    return this.value === other.value;
  }
}
