import type { ObservedCancellationCause, OrderStatus } from "@lfd/contracts";

import {
  ObservedKeptOrderRequiredError,
  ObservedKeptOrderUnexpectedError,
} from "../errors/observed-cancellation-errors.js";
import type { ObservedClosureBlock } from "./observed-cancellation-refusal.js";
import type { CancellableRegime } from "./order-cancellation.js";

/**
 * **L'annulation constatée, ses règles pures** (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * §§ 29–30) : une commande qui ne partira jamais, annulée par l'équipe
 * au-delà de « prête ». Sans horloge ni port : l'aperçu et le geste les
 * appellent tous deux, et disent donc la même chose.
 */

/** Ce que l'équipe constate : la cause, et la commande gardée d'un doublon. */
export interface ObservedCancellationTarget {
  readonly cause: ObservedCancellationCause;
  /** Présente si et seulement si la cause est `duplicate` (CHECK en base). */
  readonly keptOrderId: string | null;
}

/**
 * La cause et la commande gardée vont ensemble : un doublon nomme sa jumelle,
 * une autre cause n'en nomme aucune.
 *
 * @throws {ObservedKeptOrderRequiredError} un doublon sans commande gardée.
 * @throws {ObservedKeptOrderUnexpectedError} une commande gardée hors doublon.
 */
export function observedTargetOf(
  cause: ObservedCancellationCause,
  keptOrderId: string | null,
): ObservedCancellationTarget {
  const kept = keptOrderId === null || keptOrderId.trim() === "" ? null : keptOrderId;
  if (cause === "duplicate" && kept === null) {
    throw new ObservedKeptOrderRequiredError();
  }
  if (cause !== "duplicate" && kept !== null) {
    throw new ObservedKeptOrderUnexpectedError(cause);
  }
  return { cause, keptOrderId: kept };
}

/**
 * **Ce que l'auteur a vu**, et que le geste exige de retrouver (§ 30,
 * mineurs) : le régime, le total, et ce qui a été encaissé par carte. Le bon
 * n'y entre pas — sa restitution dépend de l'horloge —, ni le montant rendu,
 * qui se lit sur la même position que la demande de remboursement et ne se
 * compare pas (une seule arithmétique).
 */
export interface ObservedCancellationSeen {
  readonly regime: CancellableRegime;
  readonly totalCents: number;
  readonly capturedCents: number;
}

/** L'état que l'issue lit : la règle a tranché le régime, la position dit le reste. */
export interface ObservedCancellationState {
  readonly regime: CancellableRegime;
  readonly totalCents: number;
  /** Encaissé par carte, lu à la position du bloc `payment`. */
  readonly capturedCents: number;
  /** Encaissé − remboursé, la même position que `requestRemainder`. */
  readonly refundableCents: number;
  readonly carriesVoucher: boolean;
}

/** L'issue que l'aperçu montre, et dont le geste compare `seen`. */
export interface ObservedCancellationOutcome {
  readonly seen: ObservedCancellationSeen;
  /** Ce que la carte se verra rendre — informatif, jamais comparé. */
  readonly refundCents: number;
  /** Au compte : la ligne d'encaissement sera fermée. */
  readonly closesCollection: boolean;
  /** Un bon de fidélité accompagne la commande : il suivra les règles d'une annulation. */
  readonly carriesVoucher: boolean;
}

/** L'issue d'une annulation constatée — UNE fonction, pour l'aperçu et pour le geste. */
export function observedCancellationOutcomeOf(
  state: ObservedCancellationState,
): ObservedCancellationOutcome {
  return {
    seen: {
      regime: state.regime,
      totalCents: state.totalCents,
      capturedCents: state.capturedCents,
    },
    refundCents: state.regime === "paid" ? state.refundableCents : 0,
    closesCollection: state.regime === "account",
    carriesVoucher: state.carriesVoucher,
  };
}

/** Le geste retrouve-t-il ce que l'auteur a vu ? */
export function sameSeen(seen: ObservedCancellationSeen, now: ObservedCancellationSeen): boolean {
  return (
    seen.regime === now.regime &&
    seen.totalCents === now.totalCents &&
    seen.capturedCents === now.capturedCents
  );
}

/** Une commande vue par la garde du doublon. */
export interface DuplicateParty {
  readonly orderId: string;
  readonly status: OrderStatus;
  /** Le payeur facturé, en clé opaque (`payerKeyOf`). */
  readonly payer: string;
  /** La commande qu'elle-même garde, si elle a été constatée doublon ; `null` sinon. */
  readonly keptOrderId: string | null;
}

/**
 * Le payeur facturé d'une commande : la société qui paie
 * (`COALESCE(billed_company_id, company_id)`, `sous-comptes.md` § 2.3), ou
 * le client lui-même pour une commande personnelle.
 */
export function payerKeyOf(order: {
  readonly companyId: string | null;
  readonly billedCompanyId: string | null;
  readonly placedByUserId: string;
}): string {
  if (order.companyId === null) {
    return `user:${order.placedByUserId}`;
  }
  return `company:${order.billedCompanyId ?? order.companyId}`;
}

/**
 * **La garde du doublon** — relue sous les deux verrous `orders` (§ 30 S3).
 * Refusé : la commande gardée est elle-même, inconnue, un brouillon (jamais
 * passée, elle ne part pas), annulée, d'un autre payeur, ou déjà constatée
 * doublon de celle-ci.
 */
export function duplicateBlockOf(
  cancelled: DuplicateParty,
  keptOrderId: string,
  kept: DuplicateParty | null,
): ObservedClosureBlock | null {
  if (keptOrderId === cancelled.orderId) {
    return { kind: "duplicate_of_itself" };
  }
  if (kept === null) {
    return { kind: "duplicate_kept_unknown" };
  }
  if (kept.keptOrderId === cancelled.orderId) {
    return { kind: "duplicate_crossed" };
  }
  if (kept.status === "cancelled") {
    return { kind: "duplicate_kept_cancelled" };
  }
  if (kept.status === "draft") {
    return { kind: "duplicate_kept_draft" };
  }
  if (kept.payer !== cancelled.payer) {
    return { kind: "duplicate_other_payer" };
  }
  return null;
}

/**
 * **Jusqu'où la commande est allée dans les ateliers** — ce que l'aperçu
 * montre avant de proposer, pour que l'équipe n'ait jamais à le déclarer
 * (décidé avec Hugo le 2026-11-29). Informatif : n'entre pas dans `seen`.
 *
 * - `not_produced` — jamais inscrite au compte à produire ;
 * - `produced` — inscrite, feuille de colisage non fermée ;
 * - `packed` — feuille fermée, avec son instant.
 */
export type ObservedWorkshop =
  | { readonly workshopStage: "not_produced" | "produced"; readonly packedAt: null }
  | { readonly workshopStage: "packed"; readonly packedAt: Date };

/** L'étape, tirée de l'inscription au fournil et de la feuille au colisage. */
export function observedWorkshopOf(inscribed: boolean, packedAt: Date | null): ObservedWorkshop {
  if (!inscribed) {
    return { workshopStage: "not_produced", packedAt: null };
  }
  return packedAt === null
    ? { workshopStage: "produced", packedAt: null }
    : { workshopStage: "packed", packedAt };
}

/**
 * Ce que deviendrait la marchandise (décidé avec Hugo le 2026-11-29) : rendue
 * à la réserve d'un jour de service d'aujourd'hui ou à venir, mise de côté
 * pour un jour passé — la règle du colisage, qui la juge sous son verrou.
 * Informatif : n'entre pas dans `seen`.
 */
export type ObservedGoods = "returned_to_stock" | "set_aside";
