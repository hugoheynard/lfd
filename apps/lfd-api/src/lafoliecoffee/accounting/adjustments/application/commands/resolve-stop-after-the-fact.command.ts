import type { HandoverAdjustmentReasonCode } from "@lfd/contracts";

/**
 * L'issue que la comptabilité constate d'un arrêt resté ouvert. L'heure ne
 * se donne que pour une remise ; `null` : « heure non connue », la remise est
 * datée du départ de la tournée.
 */
export type StopAfterTheFactOutcome =
  | { readonly outcome: "handed_over"; readonly handedOverAt: Date | null }
  | { readonly outcome: "already_handed_over" }
  | { readonly outcome: "brought_back" }
  | { readonly outcome: "order_cancelled" };

/**
 * **« Constater l'arrêt »** — la comptabilité clôt après coup l'arrêt resté
 * ouvert d'une tournée partie, rentrée ou non
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2, § 18 et § 19).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ResolveStopAfterTheFactCommand {
  constructor(
    readonly stopId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    readonly resolution: StopAfterTheFactOutcome,
    readonly reasonCode: HandoverAdjustmentReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
  ) {}
}
