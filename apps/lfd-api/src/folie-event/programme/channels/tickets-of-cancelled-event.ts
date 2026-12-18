/** L'événement qu'on annule, tel que le programme le tient verrouillé. */
export interface CancelledEvent {
  readonly eventId: string;
  readonly legalEntityId: string;
}

/**
 * **Annuler les billets d'une soirée annulée** (`plan-e2.md`, § 7) : déclaré
 * par le programme, qui sait quand une soirée s'annule, et tenu par la
 * billetterie, qui sait ce qu'est un billet. Le programme ne lit ni n'écrit
 * aucune table de la billetterie.
 *
 * 🔴 À appeler **dans la transaction de l'annulation**, après que le
 * programme a verrouillé l'événement en exclusif (`FOR UPDATE`) : une
 * inscription, qui le prend en partage, passe avant — ses billets sont alors
 * annulés ici — ou après, et trouve la soirée annulée. L'annulation et ses
 * billets s'écrivent ensemble, ou pas du tout.
 */
export abstract class TicketsOfCancelledEvent {
  /** Chaque billet encore valide passe annulé, et sa place revient. Refait, ne fait rien. */
  abstract cancelAll(event: CancelledEvent, at: Date): Promise<void>;
}
