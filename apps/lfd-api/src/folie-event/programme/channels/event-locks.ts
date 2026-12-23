import type { ResaleSettings } from "../event/domain/value-objects/resale-settings.js";

/**
 * Ce que la vente lit de l'événement sous son verrou : de quoi refuser une
 * soirée annulée, le compte qui encaisse, le repère de l'événement, et ce que
 * l'acheteur peut faire de son billet.
 */
export interface LockedEvent {
  readonly legalEntityId: string;
  /** `EV-2026-0042` : le repère que l'équipe reconnaît, sur le libellé d'un paiement. */
  readonly number: string;
  /** L'événement est annulé : rien ne s'y vend plus, un paiement qui arrive est refusé. */
  readonly cancelled: boolean;
  /** Le compte qui encaisse par carte, par son nom au registre de `payment` ; `null` : aucun. */
  readonly cardAccount: string | null;
  /**
   * Jusqu'à combien d'heures avant sa séance l'acheteur peut demander le
   * remboursement d'un billet payé ; `null` : il ne le peut pas (`plan-e5.md`, § 12.5).
   */
  readonly buyerRefundHoursBefore: number | null;
  /** Les billets payés et gratuits se cèdent à quelqu'un d'autre (`plan-e6.md`, § 5). */
  readonly transferAllowed: boolean;
  /** Les invitations aussi ; jamais vrai quand rien ne se cède. */
  readonly transferInvitations: boolean;
  /** Comment les billets payés se revendent (`plan-e6.md`, § 6.1). */
  readonly resale: ResaleSettings;
}

/**
 * **Verrouiller l'événement en partage** (`plan-e5.md`, § 6.0, point 1) : le
 * premier verrou de tout geste de vente — garder, rendre, payer, encaisser,
 * balayer. Des ventes simultanées ne s'attendent pas entre elles ; une
 * décision de l'équipe, qui prend l'événement en exclusif, passe avant ou
 * après elles, jamais au milieu.
 *
 * Un port à part d'`OpenSessions`, qui verrouille aussi mais demande une
 * séance : une sélection dont aucune place n'est gardée, une commande dont les
 * gardes sont rendues n'ont pas de séance à nommer, et leur geste doit quand
 * même prendre l'événement en premier.
 *
 * 🔴 À appeler **dans la transaction de l'appelant**, avant tout autre verrou.
 */
export abstract class EventLocks {
  /** `null` : aucun événement sous cet identifiant. */
  abstract share(eventId: string): Promise<LockedEvent | null>;
}
