import { InvalidLegalEntityError } from "../errors/legal-entity-errors.js";

/** Un texte obligatoire de l'identité, sans ses blancs. */
export function requireText(raw: string, field: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new InvalidLegalEntityError(field, "obligatoire");
  }
  return trimmed;
}

/** Le capital s'imprime sur les mentions légales : entier, en centimes, positif. */
export function requireCapital(cents: number): number {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new InvalidLegalEntityError("Capital social", "entier positif, en centimes");
  }
  return cents;
}
