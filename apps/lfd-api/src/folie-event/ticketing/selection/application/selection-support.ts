import type { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionNotFoundError } from "../domain/selection-errors.js";

/**
 * Le secret ouvre-t-il cette sélection ? Une sélection inconnue, un secret
 * absent ou faux : la même 404, pour ne rien laisser deviner.
 *
 * @throws {SelectionNotFoundError}
 */
export function assertSecretOpens<T extends { readonly secretHash: string }>(
  secrets: SelectionSecrets,
  found: T | null,
  secret: string | null,
): T {
  if (found === null || secret === null || !secrets.matches(secret, found.secretHash)) {
    throw new SelectionNotFoundError();
  }
  return found;
}
