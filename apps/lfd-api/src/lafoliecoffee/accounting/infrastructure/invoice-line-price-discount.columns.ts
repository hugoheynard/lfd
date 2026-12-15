import { orderLineGestureSchema, priceStepsSchema } from "@lfd/contracts";

import type { Prisma } from "../../../platform/database/client/client.js";
import type { FrozenLinePriceTrace } from "../domain/services/invoice-dossier.types.js";
import { gesturePriceDiscountOf } from "../domain/services/invoice-gesture-discount.js";
import {
  promotionPriceDiscountOf,
  type InvoicePriceDiscount,
} from "../../../invoicing/channels/body/index.js";

/**
 * Les colonnes de la trace de prix d'une ligne de commande que la facture lit
 * pour chiffrer la remise d'une promotion « dans le prix affiché » (plan
 * `plan-remise-par-ligne.md`, § 18.6, point 2). La ligne d'un bon de
 * livraison ne porte pas la trace : elle la reprend de la ligne de commande
 * au même article et au même prix (`priceDiscountOfNoteLine`).
 *
 * `pricing_gesture` : le geste commercial ponctuel figé sur la ligne
 * (`plan-geste-commercial.md`, § 5). La promotion se compare alors au prix
 * d'avant le geste, et la remise de ligne nomme la promotion puis le geste.
 */
export const ORDER_LINE_PRICE_TRACE_SELECT = {
  basePriceMillicents: true,
  pricingSteps: true,
  pricingFloored: true,
  pricingClampedToZero: true,
  pricingGesture: true,
} as const;

interface TracedLineRow {
  readonly sku: string;
  readonly unitPriceMillicents: number;
  readonly basePriceMillicents: number | null;
  readonly pricingSteps: Prisma.JsonValue;
  readonly pricingFloored: boolean | null;
  readonly pricingClampedToZero: boolean | null;
  readonly pricingGesture: Prisma.JsonValue;
}

/** La remise d'une ligne de commande ; `undefined` quand la trace se tait ou ne se lit pas. */
export function priceDiscountOfOrderLine(row: TracedLineRow): InvoicePriceDiscount | undefined {
  if (row.basePriceMillicents === null || row.pricingFloored === null) {
    return undefined;
  }
  const steps = priceStepsSchema.safeParse(row.pricingSteps);
  if (!steps.success) {
    return undefined;
  }
  // Un geste illisible se tait comme une trace illisible : on ne chiffre pas
  // une remise qu'on ne sait pas nommer.
  const gesture =
    row.pricingGesture === null ? null : orderLineGestureSchema.safeParse(row.pricingGesture);
  if (gesture !== null && !gesture.success) {
    return undefined;
  }
  const trace = {
    basePriceMillicents: row.basePriceMillicents,
    steps: steps.data,
    floored: row.pricingFloored,
    clampedToZero: row.pricingClampedToZero,
    gestureChainUnitMillicents: gesture?.data.chainUnitMillicents ?? null,
  };
  const promotion = promotionPriceDiscountOf(trace, row.unitPriceMillicents);
  return gesture === null
    ? (promotion ?? undefined)
    : gesturePriceDiscountOf(promotion, gesture.data);
}

/** Le chemin du prix d'une ligne de commande ; `undefined` sans trace lisible. */
export function priceTraceOfOrderLine(row: TracedLineRow): FrozenLinePriceTrace | undefined {
  if (row.basePriceMillicents === null) {
    return undefined;
  }
  const steps = priceStepsSchema.safeParse(row.pricingSteps);
  if (!steps.success) {
    return undefined;
  }
  return {
    catalogUnitPriceMillicents: row.basePriceMillicents,
    steps: steps.data.map(({ stage, label, resultMillicents }) => ({
      stage,
      label,
      resultMillicents,
    })),
  };
}

/**
 * Le chemin du prix d'une ligne de BL : celui de la ligne de commande au même
 * article et au même prix, comme la remise ; deux candidates qui divergent :
 * on se tait.
 */
export function priceTraceOfNoteLine(
  orderLines: readonly TracedLineRow[],
  noteLine: { readonly sku: string; readonly unitPriceMillicents: number },
): FrozenLinePriceTrace | undefined {
  const candidates = orderLines
    .filter((l) => l.sku === noteLine.sku && l.unitPriceMillicents === noteLine.unitPriceMillicents)
    .map(priceTraceOfOrderLine);
  const [first] = candidates;
  const key = (trace: FrozenLinePriceTrace | undefined): string => JSON.stringify(trace ?? null);
  return candidates.every((c) => key(c) === key(first)) ? first : undefined;
}

/**
 * La remise d'une ligne de bon de livraison : celle de la ligne de commande
 * au même article ET au même prix — un BL recopie la commande (invariant 3
 * du plan-cadre des BL). Deux lignes de commande candidates aux remises
 * différentes : on se tait plutôt que d'en choisir une.
 */
export function priceDiscountOfNoteLine(
  orderLines: readonly TracedLineRow[],
  noteLine: { readonly sku: string; readonly unitPriceMillicents: number },
): InvoicePriceDiscount | undefined {
  const candidates = orderLines
    .filter((l) => l.sku === noteLine.sku && l.unitPriceMillicents === noteLine.unitPriceMillicents)
    .map(priceDiscountOfOrderLine);
  const [first] = candidates;
  const same = candidates.every(
    (c) =>
      c?.grossUnitPriceMillicents === first?.grossUnitPriceMillicents &&
      c?.labels.join("\u001f") === first?.labels.join("\u001f"),
  );
  return same ? first : undefined;
}
