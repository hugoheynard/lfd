import type {
  OrderRevisionDiscountRefusal,
  OrderRevisionLineRefusal,
  OrderRevisionQuoteSettlement,
  OrderRevisionQuoteView,
} from "@lfd/contracts";

import type { RevisableOrder } from "../../domain/entities/order-revision.js";
import type { RevisionSettlement } from "../../domain/entities/revision-settlement.js";
import type { BasketDiscountRefusal } from "../../../domain/services/basket-discount-replay.js";
import { giftOf, isGiftLine, withGiftLine } from "../../../domain/value-objects/gift-line.js";
import { quotedGiftsOf } from "../../../application/services/order-gift-view.js";
import type { KeptLineRefusal } from "../../../domain/services/kept-line-prices.js";
import type { QuotedRevision } from "./order-revising.service.js";

/**
 * **Le devis dit au lecteur** : la commande recomposée, l'écart avec la
 * révision courante, quelles lignes gardent leur prix d'origine (R3), et ce
 * que la modification refusera — par ligne et par remise, avec ses deux prix
 * (`documentation/promotions/plan-remises-acquises.md`, § 10.4). Partagé par
 * le devis de la modification et celui d'une demande (M4).
 */
export function quoteViewOf(
  current: RevisableOrder,
  quoted: QuotedRevision,
): OrderRevisionQuoteView {
  const { revision, refusals } = quoted;
  const { state } = revision;
  const previous = new Set(current.lines.map((line) => line.sku));
  const gift = giftOf(state);
  const lineRefusals = new Map(
    refusals.flatMap((refusal) =>
      refusal.kind === "below_threshold" ? [] : [[refusal.sku, lineRefusalOf(refusal)] as const],
    ),
  );
  return {
    revision: current.revision,
    lines: withGiftLine(state, state.clientele).map((line) => ({
      sku: line.sku,
      productName: line.productName,
      quantity: line.quantity,
      saleUnit: line.saleUnit,
      unitPriceMillicents: line.unitPriceMillicents,
      vatRate: line.vatRate,
      lineTotalCents: line.lineTotalCents,
      // Le cadeau ne se retarife jamais : il garde son prix, nul.
      priceFrozen: isGiftLine(line) || previous.has(line.sku),
      refusal: isGiftLine(line) ? null : (lineRefusals.get(line.sku) ?? null),
      ...(isGiftLine(line) ? { gift: true as const } : {}),
    })),
    ...quotedGiftsOf(gift),
    subtotalCents: state.subtotalCents,
    discountCents: state.discountCents,
    deliveryFeeCents: state.deliveryFeeCents,
    lateFeeCents: state.lateFeeCents,
    voucherDiscountCents: state.voucherDiscountCents,
    vatCents: state.vatCents,
    totalCents: state.totalCents,
    previousTotalCents: current.totalCents,
    differenceCents: state.totalCents - current.totalCents,
    changes: revision.changes,
    discountRefusals: refusals.flatMap((refusal) =>
      refusal.kind === "below_threshold" ? [discountRefusalOf(refusal)] : [],
    ),
    settlement: settlementViewOf(quoted.settlement),
  };
}

/** Plan S2 (R3) : le règlement annoncé — comme la commande, un complément, ou pas encore possible. */
function settlementViewOf(settlement: RevisionSettlement): OrderRevisionQuoteSettlement {
  switch (settlement.kind) {
    case "same_settlement":
      return { kind: "as_placed" };
    case "card_complement":
      return { kind: "card_complement", complementCents: settlement.complementCents };
    case "card_refund":
      return { kind: "card_refund", refundCents: settlement.refundCents };
    case "card_not_revisable":
      return { kind: "card_not_revisable", reason: settlement.reason };
  }
}

function lineRefusalOf(refusal: KeptLineRefusal): OrderRevisionLineRefusal {
  return refusal.kind === "withdrawn"
    ? { kind: "withdrawn" }
    : { kind: "price_changed", frozen: refusal.frozen, current: refusal.current };
}

function discountRefusalOf(refusal: BasketDiscountRefusal): OrderRevisionDiscountRefusal {
  return {
    kind: "below_threshold",
    label: refusal.label,
    minQuantity: refusal.minQuantity,
    sku: refusal.sku,
    quantity: refusal.quantity,
  };
}
