import { instantToLocal, type SettlementRegime } from "@lfd/contracts";
import type { VatShare } from "@lfd/money";

import { billingSumsNotes } from "../../../../orders/domain/entities/order-billing.js";
import type { OrderRateAmounts } from "../../../../orders/domain/value-objects/order-rate-amounts.js";
import { moneySquares, type CardOrderMoney } from "../../../domain/services/card-invoicing.js";
import {
  RetailSaleMoneyMismatchError,
  RetailSaleRefundPendingError,
  RetailSaleWithoutRateDetailError,
} from "../errors/retail-sale-errors.js";
import type { SaleRefund } from "../entities/retail-sale.js";
import { RetailSaleAmounts } from "../value-objects/retail-sale-amounts.js";

/** Un bon remis : son rang, et ses montants par taux (`null` : il n'en porte pas). */
export interface HandedOverRates {
  readonly rank: number;
  readonly rates: readonly OrderRateAmounts[] | null;
}

/** Le solde posé d'une commande. */
export interface RetailOrderBilling {
  readonly totalCents: number;
  /** Par taux, la TVA seule, les taux sans TVA tus ; `null` : jamais ventilée. */
  readonly vatShares: readonly VatShare[] | null;
  /** `AAAA-MM-JJ`. */
  readonly settledOn: string;
}

/** La commande, telle que la vente la juge. */
export interface RetailOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedAt: Date;
  /** La clientèle de la passation : un rattachement ultérieur à une société n'y change rien. */
  readonly clientele: "pro" | "public" | null;
  readonly cancelled: boolean;
  readonly regime: SettlementRegime;
  readonly paidAt: Date | null;
  readonly billing: RetailOrderBilling | null;
  /** Une décision de départ incomplet, ou un livré corrigé : le solde suit les bons. */
  readonly partial: boolean;
  readonly orderRates: readonly OrderRateAmounts[] | null;
  readonly notes: readonly HandedOverRates[];
}

/** L'argent carte de la commande. */
export interface RetailOrderMoney extends CardOrderMoney {
  readonly refundedCents: number;
  /** Le compte de chaque paiement réussi, du plus ancien au plus récent. */
  readonly paymentAccounts: readonly string[];
  readonly refunds: readonly SaleRefund[];
}

/** Pourquoi la commande n'est pas, ou pas encore, une vente en ligne à un particulier. */
export type NoRetailSaleCause =
  "pro_order" | "cancelled" | "not_paid_online" | "unpaid" | "unsettled" | "nothing_delivered";

/** Où en est la commande, avant de regarder son argent. */
export type RetailOrderStanding =
  | { readonly kind: "settled"; readonly billing: RetailOrderBilling }
  | {
      readonly kind: "waiting" | "not_a_sale";
      readonly cause: NoRetailSaleCause;
      readonly message: string;
    };

/** Le jour de passation, à Paris. */
export function placedOnOf(order: Pick<RetailOrder, "placedAt">): string {
  return instantToLocal(order.placedAt).day;
}

/**
 * La commande est-elle une vente en ligne à un particulier, soldée ? Une
 * commande réglée à la caisse de la boutique ou par une application y est déjà
 * encaissée ailleurs : le régime l'écarte, elle compterait deux fois.
 */
export function retailOrderStanding(order: RetailOrder): RetailOrderStanding {
  if (order.clientele !== "public") {
    return notASale("pro_order", "Cette commande n'est pas celle d'un particulier.");
  }
  if (order.cancelled) {
    return notASale("cancelled", "La commande est annulée.");
  }
  if (order.regime !== "paid" && order.regime !== "due") {
    return notASale(
      "not_paid_online",
      "La commande n'est pas payée par carte en ligne : rien à enregistrer ici.",
    );
  }
  if (order.regime === "due" || order.paidAt === null) {
    return waiting("unpaid", "La commande n'est pas encore payée : la vente s'enregistrera seule.");
  }
  if (order.billing === null) {
    return waiting(
      "unsettled",
      "La commande n'est pas encore soldée : la vente s'enregistrera à la remise.",
    );
  }
  return order.billing.totalCents <= 0
    ? notASale("nothing_delivered", "Rien n'a été livré : pas de vente.")
    : { kind: "settled", billing: order.billing };
}

/**
 * L'argent tombe-t-il juste ? — la même égalité que la facture carte. Une
 * commande dont les remboursements couvrent le livré n'est pas une vente.
 *
 * @returns `false` : remboursée en totalité.
 * @throws {RetailSaleRefundPendingError}
 * @throws {RetailSaleMoneyMismatchError}
 */
export function paidForDelivery(
  order: Pick<RetailOrder, "orderNumber">,
  billing: RetailOrderBilling,
  money: RetailOrderMoney,
): boolean {
  if (money.adjustmentPending || money.adjustmentStopped) {
    throw new RetailSaleRefundPendingError(order.orderNumber);
  }
  if (!moneySquares(money, billing.totalCents)) {
    throw new RetailSaleMoneyMismatchError(
      order.orderNumber,
      money.chargedCents - money.adjustmentRefundedCents,
      billing.totalCents,
    );
  }
  return money.refundedCents - money.adjustmentRefundedCents < billing.totalCents;
}

/**
 * Les montants par taux de ce qui a été livré, lus là où le solde s'est lu :
 * ceux de la commande s'il en est la recopie, la somme des bons remis sinon.
 *
 * @throws {RetailSaleWithoutRateDetailError} l'un d'eux n'en porte pas.
 * @throws {InvalidRetailSaleAmountsError} ils ne tiennent pas entre eux.
 */
export function deliveredAmountsOf(order: RetailOrder): RetailSaleAmounts {
  const rates = deliveredRatesOf(order);
  if (rates === null) {
    throw new RetailSaleWithoutRateDetailError(order.orderNumber);
  }
  return RetailSaleAmounts.sumOf(rates);
}

/** Le détail par taux de chaque papier du livré ; `null` : l'un d'eux ne l'a pas figé. */
export function deliveredRatesOf(
  order: Pick<RetailOrder, "partial" | "notes" | "orderRates">,
): readonly (readonly OrderRateAmounts[])[] | null {
  const details = billingSumsNotes(order.partial, order.notes)
    ? order.notes.map((note) => note.rates)
    : [order.orderRates];
  const known = details.filter((rates) => rates !== null);
  return known.length === details.length ? known : null;
}

function notASale(cause: NoRetailSaleCause, message: string): RetailOrderStanding {
  return { kind: "not_a_sale", cause, message };
}

function waiting(cause: NoRetailSaleCause, message: string): RetailOrderStanding {
  return { kind: "waiting", cause, message };
}
