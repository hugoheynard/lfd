import { randomInt } from "node:crypto";

import { SHORT_CODE_ALPHABET, SHORT_CODE_LENGTH } from "./short-code.js";

/**
 * Le tirage par `node:crypto` : un code ne se devine pas à partir du précédent.
 * Réservé aux adaptateurs ; un domaine passe par son propre port.
 */
export function randomShortCode(): string {
  return Array.from({ length: SHORT_CODE_LENGTH }, () =>
    SHORT_CODE_ALPHABET.charAt(randomInt(SHORT_CODE_ALPHABET.length)),
  ).join("");
}
