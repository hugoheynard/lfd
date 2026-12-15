import { InvalidNafPrefixError } from "../errors/activity-family-errors.js";

/** Division (2 chiffres), puis groupe, classe et sous-classe : `56`, `561`, `5610`, `5610A`. */
const NAF_PREFIX_SHAPE = /^\d{2}(\d{1,2}[A-Z]?)?$/u;

/**
 * Un code NAF tel qu'on le compare : sans espace ni point, en majuscules.
 * `56.10a ` et `5610A` sont le même code — la base porte l'un ou l'autre selon
 * la source qui l'a écrit.
 */
export function normalizeNafCode(raw: string): string {
  return raw.replace(/[\s.]/gu, "").toUpperCase();
}

/**
 * **Un début de code NAF** — ce qu'une famille d'activité regroupe.
 *
 * Normalisé à la construction, il se compare à un code normalisé par simple
 * début de chaîne : `561` couvre `5610A` et `5610C`, pas `5630Z`.
 */
export class NafPrefix {
  private constructor(readonly value: string) {}

  static create(raw: string): NafPrefix {
    const normalized = normalizeNafCode(raw);
    if (!NAF_PREFIX_SHAPE.test(normalized)) {
      throw new InvalidNafPrefixError(raw);
    }
    return new NafPrefix(normalized);
  }

  /** Vrai si ce début couvre le code, déjà normalisé. */
  covers(normalizedCode: string): boolean {
    return normalizedCode.startsWith(this.value);
  }

  /** Vrai si l'un des deux commence l'autre — égalité comprise. */
  overlaps(other: NafPrefix): boolean {
    return this.covers(other.value) || other.covers(this.value);
  }
}
