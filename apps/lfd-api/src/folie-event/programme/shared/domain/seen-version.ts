import { StaleVersionError } from "./programme-errors.js";

/** En service, ou archivé. Rien ne se supprime. */
export type ProgrammeStatus = "active" | "archived";

/**
 * Le geste porte la version que la personne avait sous les yeux. À appeler
 * APRÈS avoir constaté que le geste change quelque chose : un envoi rejoué
 * trouve son état déjà en place et réussit sans rien écrire.
 *
 * @throws {StaleVersionError} quelqu'un d'autre a écrit depuis.
 */
export function assertSeenVersion(current: number, seen: number, label: string): void {
  if (current !== seen) {
    throw new StaleVersionError(label);
  }
}
