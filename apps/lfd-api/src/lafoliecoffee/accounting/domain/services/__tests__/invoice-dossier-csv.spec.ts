import { grams, lineTotalCents } from "@lfd/money";

import { csvEuros } from "../../../../../platform/csv/csv-cells.js";
import { simulateInvoiceDossier } from "../invoice-dossier.js";
import { billedDossiersOf } from "../invoice-dossier-bills.js";
import { gapsCsv, invoiceCsv } from "../invoice-dossier-csv.js";
import { frozenOrder } from "./collection-fixtures.js";

/**
 * Le CSV de la facture simulée dit le poids (plan `vente-au-poids.md`,
 * § 3 bis, point 6) : une colonne « Unité », et le kilo à trois décimales.
 */
const PLACED = new Date(0);
const HEADING = { companyName: "Maison mère", period: "du 1er au 31 octobre", inProgress: false };

describe("invoiceCsv — la vente au poids", () => {
  it("écrit « 1,250 » « kg » pour une ligne au poids, « 1 » « pièce(s) » pour le pain", () => {
    const base = frozenOrder("ORD-1", PLACED);
    const weighed = {
      sku: "GRAV-1",
      productNameSnapshot: "Saumon gravlax",
      unitPriceMillicents: 1_240_000,
      vatRate: "5.50",
      quantity: 1_250,
      saleUnit: "weight" as const,
      lineTotalCents: lineTotalCents(1_240_000, grams(1_250)),
    };
    const dossier = simulateInvoiceDossier([
      { ...base, lines: [...base.lines, weighed], vatShares: null },
    ]);

    const csv = invoiceCsv({ dossier, invoices: [] }, HEADING);

    expect(csv).toContain('"Quantité";"Unité";"Montant HT (€)"');
    expect(csv).toContain('"GRAV-1";"Saumon gravlax";"12,40000";"5,5 %";1,250;"kg";15,50');
    expect(csv).toContain('"PAIN-1";"Pain";"9,48000";"5,5 %";1;"pièce(s)";9,48');
  });

  it("écrit deux factures l'une après l'autre, chacune avec ses bons, puis leur somme", () => {
    const base = frozenOrder("CMD-1", PLACED);
    const separate = frozenOrder("CMD-2", PLACED);
    const bill = { number: null, commitmentNumber: null };
    const separateOrder = { orderId: "o2", orderNumber: "CMD-2" };
    const invoices = billedDossiersOf([
      { order: base, bill: { ...bill, key: "a" } },
      { order: separate, bill: { ...bill, key: "b", separateOrder } },
    ]);
    const built = { invoices, dossier: simulateInvoiceDossier([base, separate]) };
    const sum = invoices.reduce((total, { dossier }) => total + dossier.invoice.totalCents, 0);

    const csv = invoiceCsv(built, HEADING);

    const usual = csv.indexOf('"Facture à venir — facture habituelle"');
    const apart = csv.indexOf('"Facture à venir — à part : CMD-2"');
    expect(usual).toBeGreaterThan(0);
    expect(apart).toBeGreaterThan(usual);
    expect(csv).toContain('"Bons : CMD-2"');
    expect(csv).toContain(`"Total TTC des 2 factures (€)";${csvEuros(sum)}`);
    expect(gapsCsv(built, HEADING).match(/"Total";/gu)).toHaveLength(2);
  });
});
