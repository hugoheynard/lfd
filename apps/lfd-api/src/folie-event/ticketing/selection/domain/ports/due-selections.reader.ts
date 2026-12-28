/**
 * **Les sélections échues encore ouvertes** (`plan-e4.md`, § 5.2) : celles
 * dont l'échéance est passée et que personne n'a encore rendues. Des
 * identifiants seulement : chacune se rend ensuite dans sa propre transaction.
 */
export abstract class DueSelectionsReader {
  /** Les plus anciennes d'abord, au plus `limit`. */
  abstract due(at: Date, limit: number): Promise<readonly string[]>;

  /** Celles qui gardent des places à cette séance : la prise refusée « complet » les rend d'abord. */
  abstract dueAtSession(sessionId: string, at: Date): Promise<readonly string[]>;

  /**
   * Celles dont le paiement est engagé et son échéance passée (`plan-e4.md`,
   * § 5.2) : leur intention est à annuler, hors transaction, avant de rendre.
   */
  abstract payingDue(at: Date, limit: number): Promise<readonly string[]>;

  /** Celles de cet acheteur pour cet événement : elles ne l'empêchent pas d'en ouvrir une autre. */
  abstract dueOfBuyer(eventId: string, email: string, at: Date): Promise<readonly string[]>;
}
