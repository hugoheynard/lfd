import type { SaleUnit } from "@lfd/money";

import {
  replayableDiscountsOf,
  type RevisableDiscount,
  type ReplayableOrder,
} from "../../../domain/services/basket-discount-replay.js";
import type { ReplayedFrom } from "../../../domain/services/basket-pricing-context.js";
import type {
  OrderLineInput,
  OrderLineSnapshot,
} from "../../../domain/value-objects/order-line.js";

/** Une ligne déjà remise pour l'origine, telle que le palier la compte. */
export interface HandedOverQuantity {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Une ligne demandée au complément. */
export interface SupplementRequestLine {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit?: SaleUnit | undefined;
}

/**
 * **La quantité sur laquelle chaque palier se juge** (arbitrage 1 de Hugo,
 * `le-pointage-et-les-rattrapages.md`, révisé par le § 36 :
 * `tierQuantity`) : ce qui est déjà remis — le bon de l'origine et ceux des
 * compléments déjà écrits sur elle — plus la demande, pour le même article
 * dans la même unité. « On ne facture jamais plus que si la commande avait
 * été bien saisie » : deux compléments successifs atteignent le palier que
 * leur somme atteindrait. Pur.
 */
export function tierQuantitiesOf(
  handedOver: readonly HandedOverQuantity[],
  requested: readonly SupplementRequestLine[],
): ReadonlyMap<string, number> {
  const tiers = new Map<string, number>();
  for (const line of requested) {
    tiers.set(line.sku, (tiers.get(line.sku) ?? 0) + line.quantity);
  }
  for (const line of handedOver) {
    const unit = requested.find((wanted) => wanted.sku === line.sku)?.saleUnit ?? "piece";
    const current = tiers.get(line.sku);
    if (current !== undefined && unit === line.saleUnit) {
      tiers.set(line.sku, current + line.quantity);
    }
  }
  return tiers;
}

/**
 * **Le palier d'un complément « geste »** (`plan-geste-commercial.md`, § 2.3) :
 * ce qui était remis AVANT la revue — le bon de l'origine avant correction et
 * les compléments des revues précédentes —, sans y ajouter la demande. Les N
 * articles du geste sont déjà dans ce qui a été remis : les ajouter
 * compterait deux fois la même marchandise.
 *
 * `handedOver` ne porte aucun complément de la revue en cours : l'ordre
 * d'écriture des compléments d'une même revue ne change donc rien. Un article
 * demandé qui n'a rien de remis dans la même unité n'a pas de palier, et
 * n'apparaît pas — un geste n'y a rien à réduire. Pur.
 */
export function gestureTierQuantitiesOf(
  handedOver: readonly HandedOverQuantity[],
  requested: readonly SupplementRequestLine[],
): ReadonlyMap<string, number> {
  const tiers = new Map<string, number>();
  for (const wanted of requested) {
    const unit = wanted.saleUnit ?? "piece";
    const delivered = handedOver
      .filter((line) => line.sku === wanted.sku && line.saleUnit === unit)
      .reduce((total, line) => total + line.quantity, 0);
    if (delivered > 0) {
      tiers.set(wanted.sku, delivered);
    }
  }
  return tiers;
}

/**
 * **Les remises de panier de l'origine, rejouées sur le complément**
 * (arbitrage 2 de Hugo, § 35 ; § 36) — comme le reliquat
 * (`backorder-replay.ts`) : les pourcentages acquis sur l'origine, sans
 * rejuger leur fenêtre ; un montant fixe a déjà servi sur l'origine et ne
 * revient pas. Rejouées, jamais rejugées : aucune promotion de panier n'est
 * jugée à neuf, et un article qu'une remise de l'origine ne couvrait pas n'en
 * reçoit aucune (`replayBasketDiscounts`). Pur.
 */
export function supplementReplayOf(
  origin: ReplayableOrder & { readonly lines: readonly OrderLineSnapshot[] },
): ReplayedFrom {
  return {
    lines: origin.lines,
    discounts: replayableDiscountsOf(origin).filter(isPercent),
  };
}

function isPercent(discount: RevisableDiscount): boolean {
  return discount.adjustment?.mode === "percent";
}

/** Un article dont le taux d'aujourd'hui n'est plus celui de sa ligne sur l'origine. */
export interface VatRateChange {
  readonly sku: string;
  readonly productName: string;
  readonly originRate: number;
  readonly currentRate: number;
}

/**
 * **Le taux de TVA a-t-il changé ?** (§ 36, mineurs) — la porte du prix ne
 * rescelle que le prix : le taux est celui d'aujourd'hui. Un article déjà
 * présent sur l'origine à un autre taux mettrait sur la même facture le même
 * article à deux taux ; le geste refuse. Rend le premier, ou `null`. Pur.
 */
export function vatRateChangeOf(
  origin: readonly Pick<OrderLineSnapshot, "sku" | "vatRate">[],
  priced: readonly Pick<OrderLineInput, "sku" | "productName" | "vatRate">[],
): VatRateChange | null {
  for (const line of priced) {
    const before = origin.find((candidate) => candidate.sku === line.sku);
    if (before !== undefined && before.vatRate !== line.vatRate) {
      return {
        sku: line.sku,
        productName: line.productName,
        originRate: before.vatRate,
        currentRate: line.vatRate,
      };
    }
  }
  return null;
}
