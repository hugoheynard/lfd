/**
 * **Les gardes encore vivantes d'une séance** — `held` ou `paying` — lues
 * dans la transaction du report : une garde `paying` peut encore devenir des
 * billets (`plan-e4.md`, § 5.2).
 */
export abstract class LiveHoldsReader {
  /** Seulement dans cette société : le mur est dans la requête. */
  abstract countOn(sessionId: string, legalEntityId: string): Promise<number>;
}
