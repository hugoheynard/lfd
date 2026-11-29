import type { ObservedCancellationCause } from "@lfd/contracts";

import type {
  ObservedCancellationOutcome,
  ObservedCancellationSeen,
  ObservedGoods,
  ObservedWorkshop,
} from "../services/observed-cancellation.js";

/**
 * L'aperçu : l'issue que le geste produirait — avec, informatifs et hors de
 * `seen`, jusqu'où la commande est allée dans les ateliers et ce que
 * deviendrait sa marchandise —, ou le refus qu'il dirait.
 */
export type ObservedClosurePreview =
  | {
      readonly kind: "closable";
      readonly outcome: ObservedCancellationOutcome;
      readonly workshop: ObservedWorkshop;
      readonly goods: ObservedGoods;
    }
  | { readonly kind: "refused"; readonly code: string; readonly message: string };

/**
 * L'intention qui scelle le geste (`OncePerIntent.runSealed`). L'acteur
 * d'intention n'est PAS forcément la fiche qui constate : la validation à
 * deux (V2) passe `proposal:<id>` comme acteur ET comme clé, pour que la
 * reprise par un autre validateur rende le résultat scellé (§ 30 B1).
 */
export interface ObservedClosureIntent {
  readonly actorId: string;
  readonly key: string;
}

/** Ce que l'appelant demande — `seen` tiré de l'aperçu qu'il a montré. */
export interface ObservedClosureRequest {
  readonly orderId: string;
  readonly cause: ObservedCancellationCause;
  /** La commande gardée d'un doublon ; `null` pour toute autre cause. */
  readonly keptOrderId: string | null;
  /** Le motif, obligatoire, validé par `CancellationReason`. */
  readonly reasonText: string;
  /** La fiche staff de qui a CONSTATÉ — `orders.cancelled_by` et le fait. */
  readonly staffUserId: string;
  /** « Prévenir le client par e-mail » — décochée par défaut à l'écran. */
  readonly notifyCustomer: boolean;
  readonly seen: ObservedCancellationSeen;
  readonly intent: ObservedClosureIntent;
}

/**
 * **L'annulation constatée** (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * §§ 29–30, lot V1) — le port que l'annulation PUBLIE pour la surcouche de
 * validation de la comptabilité, dans le même bloc : elle l'injecte, jamais
 * le bus d'un handler à l'autre.
 *
 * Une commande qui ne partira jamais (non livrée par nous, client absent non
 * facturé, doublon) est annulée là où l'annulation de l'équipe s'arrête —
 * prête, colisée, bac fermé —, jamais après un retrait. Le client n'est
 * prévenu que si l'appelant le demande.
 */
export abstract class ObservedOrderClosure {
  /**
   * Ce que le geste ferait, sans verrou ni écriture — les ateliers et la
   * tournée sont interrogés, rien n'est touché. Une indication, pas une
   * promesse : le geste relit tout sous verrou.
   *
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {ObservedKeptOrderRequiredError} @throws {ObservedKeptOrderUnexpectedError}
   */
  abstract preview(
    orderId: string,
    cause: ObservedCancellationCause,
    keptOrderId: string | null,
  ): Promise<ObservedClosurePreview>;

  /**
   * Annule, ou refuse sans rien écrire. Scellé par l'intention : un rejeu ne
   * refait rien, fermeture Stripe comprise.
   *
   * @throws {ObservedSeenChangedError} la commande n'est plus celle que l'auteur a vue.
   * @throws {OrderNotCancellableError} @throws {ObservedClosureRefusedError}
   * @throws les erreurs d'intention (`GestureInFlightError`, `IntentKeyReusedError`)
   *   et celles du noyau de l'annulation.
   */
  abstract close(request: ObservedClosureRequest): Promise<void>;
}
