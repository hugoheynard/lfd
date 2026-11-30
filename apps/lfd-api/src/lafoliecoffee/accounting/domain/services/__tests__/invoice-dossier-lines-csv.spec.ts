import { orderLinesCsv } from "../invoice-dossier-lines-csv.js";
import type { FrozenInvoiceOrder } from "../invoice-dossier.types.js";
import { frozenOrder } from "./collection-fixtures.js";

const PLACED = new Date(0);
const HEADING = { companyName: "Maison mère", period: "du 1er au 31 octobre", inProgress: false };

function order(
  reference: string,
  day: string,
  patch: Partial<FrozenInvoiceOrder["lines"][number]>,
) {
  const base = frozenOrder(reference, PLACED);
  return {
    order: {
      ...base,
      requestedDeliveryDate: day,
      lines: [{ ...base.lines[0]!, ...patch }],
    },
  };
}

describe("orderLinesCsv — les lignes des bons", () => {
  it("rend le même article bon par bon, chacun avec son jour, son prix et son taux", () => {
    const csv = orderLinesCsv(
      [
        order("ORD-1", "2026-10-03", {}),
        order("ORD-2", "2026-10-20", {
          unitPriceMillicents: 1_000_000,
          vatRate: "10.00",
          lineTotalCents: 1_000,
        }),
      ],
      HEADING,
    );

    expect(csv).toContain(
      '"ORD-1";"2026-10-03";"PAIN-1";"Pain";1;"pièce(s)";"";"";"9,48000";"5,5 %";9,48;"éligible"',
    );
    expect(csv).toContain(
      '"ORD-2";"2026-10-20";"PAIN-1";"Pain";1;"pièce(s)";"";"";"10,00000";"10 %";10,00;"éligible"',
    );
  });

  it("dit le chemin du prix : le catalogue, la mercuriale, puis la promotion", () => {
    const csv = orderLinesCsv(
      [
        order("ORD-1", "2026-10-03", {
          unitPriceMillicents: 900_000,
          lineTotalCents: 900,
          priceTrace: {
            catalogUnitPriceMillicents: 1_100_000,
            steps: [
              { stage: "mercuriale", label: "Hiver", resultMillicents: 1_000_000 },
              { stage: "promotion", label: "Rentrée", resultMillicents: 900_000 },
            ],
          },
        }),
      ],
      HEADING,
    );

    expect(csv).toContain(
      '"11,00000";"Mercuriale (Hiver) → 10,00000 · Promotion (Rentrée) → 9,00000";"9,00000"',
    );
  });

  it("le jour d'un reste livré à part est celui de son envoi", () => {
    const csv = orderLinesCsv(
      [order("ORD-1", "2026-10-03", { deliveryDate: "2026-10-05" })],
      HEADING,
    );

    expect(csv).toContain('"ORD-1";"2026-10-05"');
  });
});
