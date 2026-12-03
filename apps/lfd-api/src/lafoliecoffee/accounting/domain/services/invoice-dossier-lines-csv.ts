import { CSV_SEPARATOR, csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import {
  invoiceThousandthsOf,
  invoiceUnitCodeOf,
} from "../../../../invoicing/invoice/domain/value-objects/invoice-unit.js";
import { rateLabel } from "./cycle-statement-csv.js";
import {
  file,
  headingRows,
  millicentsAsEuros,
  type InvoiceDossierCsvHeading,
} from "./invoice-dossier-csv.js";
import type { DossierOrderRecord } from "./invoice-dossier-history.js";
import type { FrozenInvoiceLine, FrozenLinePriceTrace } from "./invoice-dossier.types.js";
import { normalizedVatRate } from "./invoice-lines.js";
import {
  PRINTED_UNIT_SYMBOLS,
  printedQuantity,
} from "../../../../invoicing/documents/domain/services/invoice-printed-quantity.js";

/** Le nom d'un étage de prix, tel qu'un comptable le lit. */
const STAGE_LABELS: Readonly<Record<string, string>> = {
  mercuriale: "Mercuriale",
  volume: "Volume",
  promotion: "Promotion",
  geste: "Geste",
};

/**
 * **Les lignes des bons** : une ligne par article et par bon, telle que figée
 * — le chaînon entre « Les bons » (un total par bon) et « La facture » (une
 * ligne par produit, prix et taux). Un même article à deux prix ou deux taux
 * se retrouve ici bon par bon, avec son jour et le chemin de son prix
 * (catalogue, puis mercuriale, volume, promotion, geste).
 *
 * Rien n'est recalculé : prix, taux et montant sont ceux du bon.
 */
export function orderLinesCsv(
  records: readonly Pick<DossierOrderRecord, "order">[],
  heading: InvoiceDossierCsvHeading,
): string {
  const rows = [
    row([
      "Bon",
      "Jour",
      "SKU",
      "Libellé",
      "Quantité",
      "Unité",
      "Prix catalogue HT (€)",
      "Chemin du prix",
      "Prix unitaire HT (€)",
      "Taux",
      "Montant HT (€)",
      "Remise de retrait",
    ]),
    ...records.flatMap(({ order }) =>
      order.lines.map((line) =>
        lineRow(order.reference, line.deliveryDate ?? order.requestedDeliveryDate, line),
      ),
    ),
  ];
  return file(headingRows("Lignes des bons", heading), rows);
}

function lineRow(reference: string, day: string | null, line: FrozenInvoiceLine): string {
  const unit = invoiceUnitCodeOf(line.saleUnit);
  const thousandths = invoiceThousandthsOf({ amount: line.quantity, unit: line.saleUnit });
  return [
    csvQuoted(reference),
    csvQuoted(day ?? ""),
    csvQuoted(line.sku),
    csvQuoted(line.productNameSnapshot),
    printedQuantity(thousandths, unit).replace(".", ","),
    csvQuoted(PRINTED_UNIT_SYMBOLS[unit]),
    csvQuoted(
      line.priceTrace === undefined
        ? ""
        : millicentsAsEuros(line.priceTrace.catalogUnitPriceMillicents),
    ),
    csvQuoted(line.priceTrace === undefined ? "" : pricePath(line.priceTrace)),
    csvQuoted(millicentsAsEuros(line.unitPriceMillicents)),
    csvQuoted(rateLabel(normalizedVatRate(line.vatRate, reference))),
    csvEuros(line.lineTotalCents),
    csvQuoted(line.pickupDiscountEligible === false ? "exclue" : "éligible"),
  ].join(CSV_SEPARATOR);
}

/** « Mercuriale (Hiver 2026) → 1,10000 · Promotion (Rentrée) → 1,00000 ». */
function pricePath(trace: FrozenLinePriceTrace): string {
  return trace.steps
    .map(
      (step) =>
        `${STAGE_LABELS[step.stage] ?? step.stage} (${step.label}) → ${millicentsAsEuros(step.resultMillicents)}`,
    )
    .join(" · ");
}

function row(cells: readonly string[]): string {
  return cells.map(csvQuoted).join(CSV_SEPARATOR);
}
