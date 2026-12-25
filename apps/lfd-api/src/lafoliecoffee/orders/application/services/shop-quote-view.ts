import type { OrderGiftLine } from "../../domain/value-objects/gift-line.js";
import type {
  FulfillmentMethod,
  OrderDiscountView,
  ShopQuoteLineView,
  ShopQuoteView,
} from "@lfd/contracts";
import { orderPretaxCents, ttcCentsOf } from "@lfd/money";

import type { OrderVoucher } from "../../domain/entities/order.js";
import {
  draftedAmountsOf,
  type DraftAmountsInput,
  type DraftedAmounts,
} from "../../domain/entities/order-amounts.js";
import { offerAppliedTo } from "../../domain/entities/order-offered-amounts.js";
import type { OrderOfferReason } from "../../domain/value-objects/order-offer.js";
import type { BasketAmounts, BasketTerms } from "../../domain/services/basket-pricing-context.js";
import { pickupDiscountBaseOf } from "../../domain/services/pickup-discount-base.js";
import type { OrderLine } from "../../domain/value-objects/order-line.js";
import type { OrderVatMethod } from "../../domain/value-objects/order-vat-method.js";

/**
 * Le décompte **et** ce que le bon a baissé du TTC. Deux champs plutôt qu'une
 * vue élargie : le devis anonyme ne doit pas porter la clé (contrat servi,
 * plan des points E2.1), et un spread de la vue l'y ferait passer.
 */
export interface ShopCartQuote {
  readonly view: ShopQuoteView;
  readonly voucherTotalEffectCents: number;
  /** Cf. `MyShopQuoteView.voucherRemainderCents` — hors vue, pour la même raison. */
  readonly voucherRemainderCents: number | null;
}

/** Ce que les montants lisent de la commande que le devis annonce. */
export interface QuotedOrder {
  readonly companyId: string | null;
  readonly voucher: OrderVoucher | null;
  /** `null` : l'acheminement n'est pas encore choisi. */
  readonly method: FulfillmentMethod | null;
  readonly vatMethod: OrderVatMethod;
  /** L'offre que la passation posera (commande interne) ; absente sinon. */
  readonly offer?: OrderOfferReason | undefined;
}

/**
 * **L'adaptateur `BasketAmounts` → `ShopQuoteView`** (plan
 * `documentation/pricing/centime-et-tva/le-prix-d-un-panier.md`, § 2.5,
 * lot L2). Les totaux sortent de `draftedAmountsOf` — la composition par
 * méthode (`AMOUNTS_BY_METHOD`) que l'agrégat appelle à la passation —, pas
 * d'une entrée de `ventilateVat` assemblée ici : c'était l'écart É15, deux
 * assemblages de la même ventilation qui divergeaient en silence dès qu'un
 * terme n'était ajouté que d'un côté.
 *
 * Le contrat servi ne change pas : les termes y restent HT (ceux que la
 * commande figera), le total est ce qui sera débité.
 */
export function shopQuoteOf(priced: BasketAmounts, order: QuotedOrder): ShopCartQuote {
  const input: DraftAmountsInput = {
    companyId: order.companyId,
    voucher: order.voucher,
    ...priced.terms,
  };
  // L'offre retranche ce qui était dû par la fonction même de `Order.draft`.
  const { amounts } = offerAppliedTo(
    draftedAmountsOf(input, { method: order.method }, order.vatMethod),
    order.offer === undefined
      ? { voucher: order.voucher }
      : { voucher: order.voucher, offer: order.offer },
  );
  const lines = amounts.lines.map(lineViewOf);
  const { terms } = priced;
  const cumulated = terms.basketDiscounts;
  const base = pickupDiscountBaseOf(
    terms.discountAdjustment !== null || cumulated !== undefined,
    amounts.lines.map((line, index) => ({
      sku: line.sku,
      lineTotalCents: line.lineTotalCents,
      lineTotalTtcCents: lines[index]?.lineTotalTtcCents ?? null,
      eligible: line.pickupDiscountEligible,
    })),
  );
  const view: ShopQuoteView = {
    lines,
    subtotalHtCents: amounts.subtotalCents,
    discountCents: amounts.discountCents,
    discountAdjustment: terms.discountAdjustment,
    ...(cumulated === undefined ? {} : { discounts: discountViewsOf(cumulated, amounts) }),
    ...(base === null ? {} : { pickupDiscountBase: base }),
    voucherDiscountCents: amounts.voucherDiscountCents,
    deliveryFeeCents: amounts.deliveryFeeCents,
    // La surtaxe prévue (T1) : absente à zéro, « 0 € ne dit rien » (Hugo).
    ...(terms.lateFeeCents === 0 ? {} : { lateFeeCents: terms.lateFeeCents }),
    deliveryVatMode: terms.deliveryVatMode,
    vat: amounts.vatShares.map((share) => ({ rate: share.rate, amountCents: share.amountCents })),
    pretaxCents: orderPretaxCents({
      subtotalCents: amounts.subtotalCents,
      discountCents: amounts.discountCents,
      voucherDiscountCents: amounts.voucherDiscountCents,
      deliveryFeeCents: amounts.deliveryFeeCents,
      lateFeeCents: terms.lateFeeCents,
    }),
    totalCents: amounts.totalCents,
  };
  return {
    view: withFreeDelivery(
      withAwaiting(withEndedDiscounts(withDiscountLabel(view, terms), priced), priced),
      priced,
    ),
    voucherTotalEffectCents: voucherEffectOf(input, order, amounts),
    voucherRemainderCents: voucherRemainderOf(order.voucher, voucherFaceOf(amounts)),
  };
}

/**
 * La ligne de la commande → sa vue publique. 🔴 **Rien de la trace ne
 * franchit** : cette réponse est servie sans jeton, et la règle de tri est
 * celle de `ShopItemView` — « qu'est-ce que c'est, et combien ça coûte ».
 * Le TTC d'une ligne pro n'est pas scellé par la commande : il se dérive de
 * son HT arrondi une fois, comme le devis l'a toujours servi.
 */
function lineViewOf(line: OrderLine): ShopQuoteLineView {
  return {
    sku: line.sku,
    quantity: line.quantity,
    saleUnit: line.saleUnit,
    unitPriceMillicents: line.unitPriceMillicents,
    lineTotalCents: line.lineTotalCents,
    lineTotalTtcCents: line.lineTotalTtcCents ?? ttcCentsOf(line.lineTotalCents, line.vatRate),
    vatRatePercent: line.vatRate,
  };
}

/** La ligne qu'une offre cadeau ajoutera, à 0 € : aucun total du devis ne la compte. */
export function giftQuoteLineOf(gift: OrderGiftLine): ShopQuoteLineView {
  return {
    sku: gift.sku,
    quantity: gift.quantity,
    saleUnit: "piece",
    unitPriceMillicents: 0,
    lineTotalCents: 0,
    lineTotalTtcCents: 0,
    vatRatePercent: gift.vatRate,
    gift: true,
  };
}

/** Une entrée par remise cumulée (M7), montants de l'étape que la commande figera. */
function discountViewsOf(
  cumulated: NonNullable<BasketTerms["basketDiscounts"]>,
  amounts: DraftedAmounts,
): OrderDiscountView[] {
  return cumulated.map((discount, index) => {
    const step = amounts.basketSteps[index];
    return {
      ...(discount.label === null ? {} : { label: discount.label }),
      adjustment: discount.adjustment,
      amountCents: step?.amountCents ?? 0,
      amountTtcCents: step?.amountTtcCents ?? null,
    };
  });
}

/**
 * La part de la valeur faciale imputée — TTC sur une commande composée en TTC,
 * HT sinon : la règle de `Order.voucherFaceCents`, que le reliquat émis lit.
 */
function voucherFaceOf(amounts: DraftedAmounts): number {
  return amounts.ttcTerms?.voucherCents ?? amounts.voucherDiscountCents;
}

/**
 * Ce qui reste du bon après imputation ; `null` sans bon, sans part imputée
 * (rien ne s'est imputé : il n'y a pas de « reste ») ou sans reste.
 */
function voucherRemainderOf(voucher: OrderVoucher | null, imputedCents: number): number | null {
  if (voucher === null || imputedCents <= 0) {
    return null;
  }
  const rest = voucher.valueCents - imputedCents;
  return rest > 0 ? rest : null;
}

/**
 * La baisse de TTC que le bon procure : le total sans le bon moins le total
 * avec (`MyShopQuoteView.voucherTotalEffectCents`), les deux par la même
 * composition — aucune seconde règle d'arrondi.
 */
function voucherEffectOf(
  input: DraftAmountsInput,
  order: QuotedOrder,
  amounts: DraftedAmounts,
): number {
  if (input.voucher === null) {
    return 0;
  }
  const without = draftedAmountsOf(
    { ...input, voucher: null },
    { method: order.method },
    order.vatMethod,
  );
  return without.totalCents - amounts.totalCents;
}

/**
 * Le nom de la remise UNIQUE, quand une promotion la fait (décision du
 * 2026-11-01) : absent sans remise, sans libellé (remise d'un point d'avant
 * les promotions) et quand `discounts` porte déjà chaque nom (M7).
 */
function withDiscountLabel(
  view: ShopQuoteView,
  terms: Pick<BasketTerms, "discountLabel">,
): ShopQuoteView {
  const label = terms.discountLabel ?? null;
  return label === null || view.discounts !== undefined || view.discountCents === 0
    ? view
    : { ...view, discountLabel: label };
}

/** Les remises à heures finies aujourd'hui (plan jours et heures, § 8) ; absent sinon. */
function withEndedDiscounts(view: ShopQuoteView, priced: BasketAmounts): ShopQuoteView {
  return priced.ended.length === 0
    ? view
    : {
        ...view,
        endedDiscounts: priced.ended.map((entry) => ({
          label: entry.label,
          endedAt: entry.endedAt,
        })),
      };
}

/** Ce que le décompte attend encore (§ 2.5) ; absent quand c'est le prix de la commande. */
function withAwaiting(view: ShopQuoteView, priced: BasketAmounts): ShopQuoteView {
  return priced.awaiting.length === 0 ? view : { ...view, awaiting: priced.awaiting };
}

/**
 * La livraison offerte, ou ce qu'il manque pour l'obtenir (plan
 * `frais-et-livraison-offerte.md`) — telle que `priceBasket` l'a jugée ;
 * absente sans franco à dire.
 */
function withFreeDelivery(view: ShopQuoteView, priced: BasketAmounts): ShopQuoteView {
  const progress = priced.freeDeliveryProgress;
  if (progress === null) {
    return view;
  }
  return { ...view, freeDelivery: { ...progress } };
}
