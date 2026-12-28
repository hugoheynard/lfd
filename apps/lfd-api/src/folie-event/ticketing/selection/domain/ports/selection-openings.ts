/**
 * **Les sélections ouvertes depuis une connexion** (`plan-e4.md`, § 13,
 * points 1 et 2) : comptées EN BASE, sous un verrou consultatif sur
 * `(événement, IP)` pris dans la transaction de l'appelant. Deux ouvertures
 * simultanées de la même connexion passent l'une après l'autre, et la seconde
 * compte la première — sur toutes les instances à la fois, ce que le limiteur
 * en mémoire ne sait pas faire.
 */
export abstract class SelectionOpenings {
  abstract countSinceUnderLock(eventId: string, clientIpHash: string, since: Date): Promise<number>;
}
