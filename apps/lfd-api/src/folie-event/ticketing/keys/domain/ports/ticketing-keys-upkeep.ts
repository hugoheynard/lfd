/** **Tenir les clés en mémoire à jour** (`plan-cles-des-billets.md`, § 4), hors transaction. */
export abstract class TicketingKeysUpkeep {
  /**
   * Relit les clés si l'une des deux manque pour signer, et crée la première
   * d'un usage qui n'en a jamais eu. Ne lève jamais : ce qui manque encore se
   * dit à l'usage, par `TicketingKeysMissingError`.
   */
  abstract retryIfMissing(): Promise<void>;

  /** Relit toujours. Lève si la base ne répond pas : la mémoire garde alors ce qu'elle avait. */
  abstract refresh(): Promise<void>;
}
