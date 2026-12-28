import type { CancelledEvent } from "./tickets-of-cancelled-event.js";

/** Ce que la personne a lu sur l'aperçu de l'annulation, avant de valider. */
export interface SeenCancellationPreview {
  readonly purchases: number;
  readonly amountCents: number;
}

/** La décision d'annuler une soirée payante, telle que le programme la demande. */
export interface PaidCancellationRequest {
  readonly event: CancelledEvent;
  readonly cancellationId: string;
  readonly decidedBy: string;
  readonly at: Date;
  readonly seen: SeenCancellationPreview;
}

/**
 * **Annuler une soirée payante** (`plan-e5.md`, § 6.4) : déclaré par le
 * programme, qui sait quand une soirée s'annule, tenu par la billetterie, qui
 * sait ce qu'est une commande et ce qu'elle a payé. Le programme ne lit ni
 * n'écrit aucune table de la billetterie.
 *
 * Mille commandes ne tiennent pas dans une transaction : le geste se coupe en
 * une **décision**, écrite avec l'annulation, et un **exécuteur** de la
 * billetterie, qui rembourse ensuite commande par commande sur le cron de
 * cinq minutes.
 */
export abstract class PaidEventCancellations {
  /**
   * 🔴 Dans la transaction de l'annulation, l'événement verrouillé en exclusif :
   * la décision s'écrit si l'aperçu lu dit encore ce que la base dit, et les
   * billets gratuits et offerts s'annulent. Aucun billet payé n'est touché ici.
   */
  abstract decide(request: PaidCancellationRequest): Promise<void>;
}
