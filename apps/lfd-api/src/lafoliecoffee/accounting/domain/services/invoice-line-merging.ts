import { grams, lineTotalCents, pieces } from "@lfd/money";

import { priceDiscountKey } from "../../../../invoicing/channels/body/index.js";
import type { InvoiceLine } from "./invoice-dossier.types.js";

/**
 * **Les lignes que la facture imprime** : une par article, prix, taux et
 * remise, même quand les arrondis des bons empêchent quantité × prix de
 * retomber sur le montant (décidé par Hugo le 2026-12-16). L'écart se dit
 * alors à part, en « Arrondi des bons » : ni prix moyen, ni quinze lignes du
 * même pain.
 *
 * Le montant reste Σ des bons, donc la base de chaque taux, la TVA et le
 * total ne bougent pas.
 *
 * Appliqué à l'impression et à l'émission, jamais dans `aggregateInvoiceLines` :
 * l'empreinte d'un devis de période se calcule sur les lignes du dossier
 * (`period-quote-fingerprint.ts`, vérifié le 2026-12-16), et un découpage
 * différent périmerait les devis en attente.
 */
export interface PrintedInvoiceLine extends InvoiceLine {
  /**
   * Montant − arrondi(quantité × prix), en centimes ; jamais zéro. Absent :
   * la ligne n'a pas été regroupée ici.
   */
  readonly roundingCents?: number;
}

/**
 * L'écart qu'un bon peut devoir à l'arrondi. Au-delà, ce n'est plus un
 * arrondi (l'étiquette TTC d'un particulier sur un gros poids, un montant
 * incohérent) : les lignes restent bon par bon plutôt que de cacher l'écart.
 */
const MAX_ROUNDING_CENTS_PER_ORDER = 1;

const THOUSANDTHS_PER_PIECE = 1_000;

export function mergeInvoiceLines(lines: readonly InvoiceLine[]): readonly PrintedInvoiceLine[] {
  const groups = new Map<string, InvoiceLine[]>();
  for (const line of lines) {
    const key = mergeKeyOf(line);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [line]);
    } else {
      group.push(line);
    }
  }
  return [...groups.values()].flatMap(mergeGroup);
}

/** La clé d'`aggregateInvoiceLines`, relue sur ses lignes. */
function mergeKeyOf(line: InvoiceLine): string {
  return JSON.stringify([
    line.sku,
    line.unitCode,
    line.unitPriceMillicents,
    line.vatRate,
    line.pickupDiscountEligible ?? true,
    priceDiscountKey(line.priceDiscount),
    line.substitution?.supplementReference ?? null,
    line.gift ?? false,
  ]);
}

function mergeGroup(group: readonly InvoiceLine[]): readonly PrintedInvoiceLine[] {
  // Les bons arrivent dans l'ordre de la passation : le dernier donne le nom.
  const last = group.at(-1);
  if (last === undefined || group.length === 1) {
    return group;
  }
  const amountCents = sum(group.map((line) => line.amountCents));
  const quantityThousandths = sum(group.map((line) => line.quantityThousandths));
  const roundingCents =
    amountCents -
    lineTotalCents(last.unitPriceMillicents, saleQuantityOf(quantityThousandths, last.unitCode));
  if (Math.abs(roundingCents) > group.length * MAX_ROUNDING_CENTS_PER_ORDER) {
    return group;
  }
  const names = new Set(group.flatMap((line) => [line.label, ...line.otherLabels]));
  return [
    {
      ...last,
      otherLabels: [...names].filter((name) => name !== last.label).sort(),
      quantityThousandths,
      amountCents,
      ordersLineTotalCents: sum(group.map((line) => line.ordersLineTotalCents)),
      firstDeliveryDate: datesOf(group, "firstDeliveryDate").at(0) ?? null,
      lastDeliveryDate: datesOf(group, "lastDeliveryDate").at(-1) ?? null,
      ...(roundingCents === 0 ? {} : { roundingCents }),
    },
  ];
}

/** La quantité facturée dans l'unité de vente : des grammes au kilo, sinon des pièces. */
function saleQuantityOf(quantityThousandths: number, unitCode: InvoiceLine["unitCode"]) {
  return unitCode === "KGM"
    ? grams(quantityThousandths)
    : pieces(quantityThousandths / THOUSANDTHS_PER_PIECE);
}

function datesOf(
  group: readonly InvoiceLine[],
  field: "firstDeliveryDate" | "lastDeliveryDate",
): readonly string[] {
  return group
    .map((line) => line[field])
    .filter((date) => date !== null)
    .sort();
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
