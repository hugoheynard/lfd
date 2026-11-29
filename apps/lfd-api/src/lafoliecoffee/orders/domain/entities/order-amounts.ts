import type { FulfillmentMethod } from "@lfd/contracts";
import type { VatBasketDiscount, VatShare } from "@lfd/money";

import { computeOrderTotals } from "../services/vat.js";
import { OrderLine } from "../value-objects/order-line.js";
import type { OrderVatMethod } from "../value-objects/order-vat-method.js";
import {
  ensureDeliveryFeeMatches,
  ensureDiscountMatches,
  ensureFreeDeliveryHolds,
  ensureLateFeeMatches,
  ensurePickupDiscountOnlyOnPickup,
  voucherDiscountOf,
} from "./order-amount-guards.js";
import { lineHtBasketStepsOf, type BasketDiscountStepAmounts } from "./order-basket-discounts.js";
import { lineHtCeilingStepsOf, promotionCentsOf } from "./order-ceiling-discount.js";
import { ensureCumulatedShape, lineHtCumulatedStepsOf } from "./order-cumulated-discounts.js";
import { clienteleOf } from "./order-fulfillment.js";
import { exactAmountsOf } from "./order-exact-amounts.js";
import type { BasketTerms } from "../services/basket-pricing-context.js";
import type { DraftOrderInput } from "./order-shapes.js";
import type { OrderRateAmounts } from "../value-objects/order-rate-amounts.js";

/**
 * Ce que le calcul des montants lit d'une commande : ses termes chiffrés
 * (`priceBasket`), la société et le bon. Plus étroit que `DraftOrderInput`
 * pour que le devis appelle la MÊME fonction sans fabriquer une identité de
 * commande qu'il n'a pas (plan `le-prix-d-un-panier.md`, L2, É15).
 */
export type DraftAmountsInput = Pick<DraftOrderInput, "companyId" | "voucher" | keyof BasketTerms>;

/**
 * L'acheminement, tel que les montants le lisent : sa méthode seule — `null`
 * pour le panier partiel d'un devis, qui n'a ni remise ni frais.
 */
export interface AmountsFulfillment {
  readonly method: FulfillmentMethod | null;
}

/**
 * **Les montants d'une commande, selon sa méthode** — plan
 * `documentation/pricing/centime-et-tva/le-ttc-fait-foi.md` (§ 4, § 6).
 *
 * Deux compositions, une forme de sortie : `line_ht` (ci-dessous, le calcul
 * d'avant la voie B, inchangé) et `exact_ht` (`order-exact-amounts.ts`). Sorti
 * d'`order.ts` le 2026-10-27, quand la seconde est arrivée.
 */

/**
 * Les TTC des termes sans colonne TTC propre — d'une commande `exact_ht`
 * seulement. Positifs, comme leurs HT ; le bon y est sa valeur faciale imputée.
 */
export interface OrderTtcTerms {
  readonly discountCents: number;
  readonly voucherCents: number;
  readonly deliveryFeeCents: number;
}

/** Ce que l'agrégat fige : HT de chaque terme, TVA, total, et les TTC s'il y en a. */
export interface DraftedAmounts {
  readonly vatMethod: OrderVatMethod;
  readonly lines: readonly OrderLine[];
  readonly subtotalCents: number;
  /** HT — la colonne `discount_cents`. */
  readonly discountCents: number;
  /** HT — la colonne `delivery_fee_cents`. */
  readonly deliveryFeeCents: number;
  /** HT — la colonne `voucher_discount_cents`. */
  readonly voucherDiscountCents: number;
  readonly vatCents: number;
  readonly vatShares: readonly VatShare[];
  readonly totalCents: number;
  /** `null` pour `line_ht`. */
  readonly ttcTerms: OrderTtcTerms | null;
  /** La part de chaque taux, taux croissants ; `null` pour `line_ht`. */
  readonly ttcByRate: readonly OrderRateAmounts[] | null;
  /** Les étapes de remise de panier, `order_discounts` (plan des promotions, § 18.2, M3). */
  readonly basketSteps: readonly BasketDiscountStepAmounts[];
}

/**
 * **`line_ht`** — le calcul pro, et celui de toute commande d'avant la voie B.
 * Le corps de l'ancien `Order.draft`, déplacé sans changer une opération : les
 * vingt paniers figés (`order-pro-frozen.spec.ts`) le tiennent.
 *
 * Les montants reçus sont HT, l'ajustement figé doit les reproduire.
 */
export function lineHtAmountsOf(
  input: DraftAmountsInput,
  fulfillment: AmountsFulfillment,
): DraftedAmounts {
  // 🔴 **L'audience est décidée UNE fois, ici** — le seul endroit qui la
  // connaisse au moment où elle est encore vraie. Chaque ligne scelle alors
  // son taxe compris, ou ne le scelle pas ; le document, plus tard, n'a plus
  // qu'à regarder ce qu'il a (R3, 2026-09-21).
  const clientele = clienteleOf(input.companyId);
  const lines = input.lines.map((line) => OrderLine.create(line, clientele));
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  // L'assiette de la remise de retrait, relue sur le drapeau des lignes —
  // jamais reçue de l'appelant (V1 du plan des exclusions).
  const eligibleSubtotalCents = lines.reduce(
    (sum, line) => (line.pickupDiscountEligible ? sum + line.lineTotalCents : sum),
    0,
  );
  const stepLines = lines.map((line) => ({
    amountCents: line.lineTotalCents,
    vatRate: line.vatRate,
    eligible: line.pickupDiscountEligible,
  }));
  const basket = lineHtBasketOf(input, stepLines, eligibleSubtotalCents);
  ensureLateFeeMatches(input, subtotalCents);
  ensureDeliveryFeeMatches(input, subtotalCents);
  // La base du franco : marchandises HT après les remises, avant le bon (1b).
  ensureFreeDeliveryHolds(input, subtotalCents - input.discountCents, "line_ht");
  ensurePickupDiscountOnlyOnPickup(promotionPartOf(input), fulfillment);
  const voucherDiscountCents = voucherDiscountOf(
    input.voucher,
    input.companyId,
    subtotalCents - input.discountCents,
  );
  // 🔴 **Une seule définition du TTC**, et elle est dans la ventilation : la
  // surtaxe et les frais s'ajoutent APRÈS la remise — on ne fait pas de geste
  // commercial sur une pénalité de retard —, règle appliquée dans
  // `ventilateVat`, où les extras sont proratisés sur le sous-total brut quand
  // les lignes le sont sur le net.
  const { vatCents, vatShares, totalCents } = computeOrderTotals({
    lines: lines.map((line) => ({
      htCents: line.lineTotalCents,
      vatRate: line.vatRate,
      discountEligible: line.pickupDiscountEligible,
    })),
    discountCents: basket.eligibleDiscounts === undefined ? input.discountCents : 0,
    eligibleDiscounts: basket.eligibleDiscounts,
    voucherDiscountCents,
    deliveryFeeCents: input.deliveryFeeCents,
    deliveryVatMode: input.deliveryVatMode,
    lateFeeCents: input.lateFeeCents,
    lateFeeVatRate: input.lateFeeAdjustment?.vatRatePercent ?? null,
  });
  return {
    vatMethod: "line_ht",
    lines,
    subtotalCents,
    discountCents: input.discountCents,
    deliveryFeeCents: input.deliveryFeeCents,
    voucherDiscountCents,
    vatCents,
    vatShares,
    totalCents,
    ttcTerms: null,
    ttcByRate: null,
    basketSteps: basket.steps,
  };
}

/**
 * Les remises de panier `line_ht` : la remise unique d'hier (sa garde, son
 * étape de rang 1), ou plusieurs remises cumulées (lot M7), rejouées par la
 * chaîne et passées à `ventilateVat` chacune sur ses lignes.
 *
 * @throws {InvalidOrderPaymentError} un montant qui ne découle pas de ses ajustements.
 */
function lineHtBasketOf(
  input: DraftAmountsInput,
  lines: readonly { amountCents: number; vatRate: number; eligible: boolean }[],
  eligibleSubtotalCents: number,
): {
  readonly steps: readonly BasketDiscountStepAmounts[];
  readonly eligibleDiscounts: readonly VatBasketDiscount[] | undefined;
} {
  if (input.ceilingDiscount !== undefined) {
    return lineHtCeilingStepsOf(input, lines, eligibleSubtotalCents, input.ceilingDiscount);
  }
  const cumulated = input.basketDiscounts;
  if (cumulated === undefined) {
    ensureDiscountMatches(input, eligibleSubtotalCents);
    return {
      steps: lineHtBasketStepsOf(lines, input.discountAdjustment, input.discountCents),
      eligibleDiscounts: undefined,
    };
  }
  ensureCumulatedShape(input, cumulated, lines);
  return lineHtCumulatedStepsOf(lines, cumulated, input.discountCents);
}

/**
 * Ce que la garde de la remise de retrait juge : les remises de PROMOTION.
 * La remise de plafond d'un remplacement n'est pas une remise de retrait —
 * elle vaut à la porte comme au comptoir (§ 36, B2).
 */
function promotionPartOf(input: DraftAmountsInput): DraftAmountsInput {
  const ceiling = input.ceilingDiscount;
  return ceiling === undefined
    ? input
    : { ...input, discountCents: promotionCentsOf(input, ceiling), ceilingDiscount: undefined };
}

/**
 * Une composition par méthode de TVA (plan du centime, § 4) : on ajoute une
 * méthode en ajoutant une entrée, pas une branche dans `compose`. Sortie
 * d'`order.ts` le 2026-11-03 (lot L1a de `le-prix-d-un-panier.md`) : le
 * chiffrage d'un panier la réemploie, il ne la réécrit pas.
 */
const AMOUNTS_BY_METHOD: Readonly<
  Record<
    OrderVatMethod,
    (input: DraftAmountsInput, fulfillment: AmountsFulfillment) => DraftedAmounts
  >
> = {
  line_ht: lineHtAmountsOf,
  exact_ht: exactAmountsOf,
};

/**
 * Les montants d'une commande dans SA méthode — décidée par `Order.draft`,
 * relue par `Order.recompose` ; appelée aussi par le devis de la boutique
 * (L2), qui ne recompose plus l'entrée de `ventilateVat` à la main.
 *
 * @throws {InvalidOrderPaymentError} un terme qui ne découle pas de son ajustement.
 */
export function draftedAmountsOf(
  input: DraftAmountsInput,
  fulfillment: AmountsFulfillment,
  vatMethod: OrderVatMethod,
): DraftedAmounts {
  return AMOUNTS_BY_METHOD[vatMethod](input, fulfillment);
}
