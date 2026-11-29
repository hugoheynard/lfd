import type { StopAdjustmentOutcome } from "@lfd/contracts";

/**
 * Ce que la comptabilité constate d'un arrêt resté ouvert. L'heure et le motif
 * ne voyagent que pour une remise : c'est le retrait qui les grave, avec sa
 * marque « après coup ». Les deux autres issues ne gravent rien chez la
 * livraison que la clôture — leur motif vit dans la trace de la comptabilité.
 */
export type StopAdjustmentResolution =
  | {
      readonly outcome: "handed_over";
      /** L'heure de la remise si quelqu'un la connaît ; `null` : datée du départ de la tournée. */
      readonly handedOverAt: Date | null;
      /** Le motif en toutes lettres — libellé du motif, puis le texte saisi. */
      readonly reason: string;
    }
  | { readonly outcome: "already_handed_over" }
  | { readonly outcome: "brought_back" }
  | { readonly outcome: "order_cancelled" };

/** L'arrêt constaté : sa commande, et ce que la cloche en dira. */
export interface ResolvedStopAdjustment {
  readonly orderId: string;
  /** Le numéro de la commande ; son identifiant quand le commerce ne la connaît plus. */
  readonly reference: string;
  readonly outcome: StopAdjustmentOutcome;
  /**
   * Pour une remise : l'instant gravé par le retrait — l'heure déclarée, ou le
   * départ de la tournée. `null` pour les deux autres issues.
   */
  readonly handedOverAt: Date | null;
  /** Faux : l'heure n'était pas connue. Vrai pour les issues sans heure. */
  readonly timeKnown: boolean;
}

/**
 * **Le guichet de la livraison pour les rattrapages de la comptabilité**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2 et § 19) — « Constater l'arrêt ».
 *
 * Déclaré ET implémenté par la livraison, appelé par la comptabilité du
 * commerce DANS l'unité de travail où elle écrit sa trace : la clôture, la
 * remise attestée par le retrait et la trace partent ensemble, ou aucune. La
 * matrice n'ouvre `lafoliecoffee → delivery` que par ce dossier ; la livraison
 * reste seule à clore ses arrêts.
 *
 * L'arrêt d'une tournée PARTIE, rentrée ou non. Quatre issues : la remise à
 * la porte (le retrait l'atteste après coup, règle de la porte), la commande
 * déjà retirée ou annulée (l'arrêt se clôt seulement), la marchandise
 * rapportée (l'arrêt se clôt, la décision « rapporter » s'écrit — la
 * composition la propose à replacer — et le fait durable
 * `delivery.orders_brought_back` rend la garde au retrait). Verrous : la
 * tournée, puis la commande — l'ordre de la remise à la porte.
 */
export abstract class StopAdjustmentDesk {
  /**
   * Constate l'arrêt au nom de `staffUserId`.
   *
   * @throws {StopToResolveNotFoundError} aucun arrêt vivant sous cet identifiant (404).
   * @throws {StopRoundNeverDepartedError} la tournée n'est jamais partie (409).
   * @throws {StopAlreadyResolvedError} l'arrêt est déjà clos (409).
   * @throws les refus de l'issue (`StopOrderCancelledError`,
   *   `StopOrderNotCancelledError`, `StopOrderNotHandedOverError`,
   *   `StopOrderAlreadyHandedOverError`) et, pour une remise, ceux du retrait.
   */
  abstract resolveAfterTheFact(
    stopId: string,
    staffUserId: string,
    resolution: StopAdjustmentResolution,
  ): Promise<ResolvedStopAdjustment>;
}
