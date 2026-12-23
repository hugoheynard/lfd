/** Ce que l'équipe permet à un porteur (`plan-e6.md`, § 5). */
export interface EventTransferRules {
  readonly transferAllowed: boolean;
  readonly transferInvitations: boolean;
}

/**
 * **Ce qu'un porteur peut donner** : déclarée et tenue par le programme, lue
 * par « mes billets » pour n'offrir le geste que s'il existe. Sans verrou :
 * proposer un billet relit la règle sous celui de l'événement (`EventLocks`).
 */
export abstract class TransferRules {
  /** `null` : l'événement n'existe pas. */
  abstract of(eventId: string): Promise<EventTransferRules | null>;
}
