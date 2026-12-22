import type { SettlementRegime } from "@lfd/contracts";

import type { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { ShortfallQuantity } from "../entities/order-shortfall.js";
import type {
  DepartingQuantity,
  ShortfallDecisionSubject,
} from "../entities/shortfall-decision.js";
import {
  CardIncreasePendingShortfallError,
  CardOrderUnpaidShortfallError,
  OrderTooOldForShortfallError,
  ShortfallAlreadyDecidedError,
  ShortfallOrderNotConfirmedError,
  VoucherOrderShortfallError,
} from "../errors/shortfall-decision-errors.js";

/**
 * Pourquoi le départ de cet envoi ne se décide pas, sans lire le bac — dans
 * l'ordre où la décision juge : déjà décidé, commande plus à coliser (pas
 * confirmée), carte pas encore encaissée, hausse par carte en cours, bon de
 * fidélité, termes non figés.
 */
export type ShortfallDecisionRefusal =
  | "already_decided"
  | "not_confirmed"
  | "card_unpaid"
  | "card_increase_pending"
  | "voucher"
  | "too_old";

const UNPAID_CARD: SettlementRegime = "due";
const PAID_CARD: SettlementRegime = "paid";

/** Le rang de la commande elle-même (comme `order-billing.ts`). */
const FIRST_SHIPMENT_RANK = 1;

/**
 * **Les refus qui ne dépendent pas du bac**, rendus au lieu d'être levés —
 * une règle, deux lecteurs : la décision (`ShortfallDecision`, qui lève) et
 * l'aperçu du départ incomplet au comptoir (lot C1b, Hugo, 2026-11-03, qui
 * les dit avant le geste). `null` : rien ne s'y oppose.
 */
export function decidabilityRefusalOf(
  subject: ShortfallDecisionSubject,
): ShortfallDecisionRefusal | null {
  if (subject.decided) {
    return "already_decided";
  }
  return (subject.status === "confirmed" ? null : "not_confirmed") ?? termsRefusalOf(subject);
}

/** Ce que le juge des termes lit d'une commande : son règlement et ses montants figés. */
export type ShortfallTermsSubject = Pick<
  ShortfallDecisionSubject,
  "settlementRegime" | "increasePending" | "voucherDiscountCents" | "frozenTerms"
>;

/**
 * **Le juge des termes seuls** — sans la garde du statut ni celle d'une
 * décision déjà prise : ce qui, dans le règlement et les montants figés,
 * empêche de recomposer la commande sur ce qui part. Lu par la décision de
 * départ ({@link decidabilityRefusalOf}) et par le livré corrigé après la
 * remise (`le-pointage-et-les-rattrapages.md`), qui vise une commande
 * remise.
 *
 * Une carte ENCAISSÉE se décide : le reste se rembourse au solde (plan
 * `documentation/commandes/reliquat/plan-e9-reste-carte.md`, § 2.1). Pas
 * encore encaissée, il n'y a rien à rendre ; une hausse vivante changerait le
 * total sous la décision — la révision la refuse ensuite
 * (`ensureNoShortfallDecision`), la décision la refuse avant.
 */
export function termsRefusalOf(subject: ShortfallTermsSubject): ShortfallDecisionRefusal | null {
  if (subject.settlementRegime === UNPAID_CARD) {
    return "card_unpaid";
  }
  if (subject.settlementRegime === PAID_CARD && subject.increasePending) {
    return "card_increase_pending";
  }
  if (subject.voucherDiscountCents > 0) {
    return "voucher";
  }
  const unfrozen = subject.frozenTerms.some(
    (term) => term.amountCents !== 0 && !term.hasAdjustment,
  );
  return unfrozen ? "too_old" : null;
}

const REFUSAL_ERRORS: Readonly<
  Record<ShortfallDecisionRefusal, (subject: ShortfallDecisionSubject) => BusinessError>
> = {
  already_decided: (subject) => new ShortfallAlreadyDecidedError(shipmentLabelOf(subject)),
  not_confirmed: (subject) =>
    new ShortfallOrderNotConfirmedError(subject.reference, subject.status),
  card_unpaid: (subject) => new CardOrderUnpaidShortfallError(subject.reference),
  card_increase_pending: (subject) => new CardIncreasePendingShortfallError(subject.reference),
  voucher: (subject) => new VoucherOrderShortfallError(subject.reference),
  too_old: (subject) => new OrderTooOldForShortfallError(subject.reference),
};

/** L'erreur que la décision lève pour ce refus — la même qu'avant l'extraction. */
export function decidabilityError(
  refusal: ShortfallDecisionRefusal,
  subject: ShortfallDecisionSubject,
): BusinessError {
  return REFUSAL_ERRORS[refusal](subject);
}

/**
 * Ce qui part : la quantité au bac de chaque ligne — ou `null` si rien n'y
 * est (« rien au bac », renvoyé à l'annulation). Partagé par la décision et
 * l'aperçu du comptoir (C1b).
 */
export function departingOf(
  lines: readonly Pick<ShortfallQuantity, "sku" | "packed" | "missingOptions">[],
): readonly DepartingQuantity[] | null {
  const departing = lines.map((line) => ({
    sku: line.sku,
    quantity: line.packed,
    ...(line.missingOptions === undefined ? {} : { missingOptions: line.missingOptions }),
  }));
  return departing.every((line) => line.quantity === 0) ? null : departing;
}

/**
 * L'envoi tel que l'équipe le lit : le numéro de commande au rang 1,
 * `ORD-…-<rang>` au-delà — la référence du comptoir et du BL d'un reste.
 */
export function shipmentLabelOf(subject: ShortfallDecisionSubject): string {
  return subject.rank === FIRST_SHIPMENT_RANK
    ? subject.reference
    : `${subject.reference}-${String(subject.rank)}`;
}
