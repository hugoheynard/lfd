import { CSV_BOM } from "../../../../../platform/csv/csv-cells.js";
import { FISCAL_EXPORT_HEADERS, fiscalExportCsv } from "../fiscal-export-csv.js";
import { UnknownFiscalValueError } from "../fiscal-export-errors.js";
import type { FiscalSale } from "../fiscal-sale.js";

const SOLD: FiscalSale = {
  legalEntityName: "La Folie Douce Les Arcs",
  eventTitle: "Soirée; d'ouverture",
  ticketTypeName: "Plein tarif",
  mention: "paid",
  priceCents: 1550,
  vatRatePercent: 5.5,
  originTicketCode: "ABCD2345",
  purchaseId: "pur-1",
  purchaseState: "paid",
  issuedAt: new Date("2026-01-10T23:30:00.000Z"),
  originStartsAt: new Date("2026-02-01T20:00:00.000Z"),
  finalStartsAt: new Date("2026-02-08T20:00:00.000Z"),
  finalVenueName: "Le Chalet",
  finalState: "cancelled",
  finalCancellationReason: "refunded",
  finalCancelledAt: new Date("2026-02-02T09:15:00.000Z"),
  refundDecidedCents: 1550,
};

// Sans `;` dans le titre : ces lignes se découpent cellule par cellule.
const FREE: FiscalSale = {
  ...SOLD,
  eventTitle: "Soirée",
  mention: "free",
  priceCents: 0,
  vatRatePercent: null,
  originTicketCode: "WXYZ6789",
  purchaseId: null,
  purchaseState: null,
  finalStartsAt: SOLD.originStartsAt,
  finalVenueName: null,
  finalState: "used",
  finalCancellationReason: null,
  finalCancelledAt: null,
  refundDecidedCents: 0,
};

function rowsOf(csv: string): readonly string[] {
  return csv.slice(CSV_BOM.length).split("\r\n");
}

describe("fiscalExportCsv — le fichier du cabinet, dans la forme de La Folie Coffee", () => {
  it("rend l'en-tête seul sans vente, avec le BOM et la fin de ligne CRLF", () => {
    const csv = fiscalExportCsv([]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(rowsOf(csv)).toEqual([FISCAL_EXPORT_HEADERS.map((h) => `"${h}"`).join(";"), ""]);
  });

  it("écrit une vente payée, reportée et remboursée : séances, taux et dates à l'heure de Paris", () => {
    const [, row] = rowsOf(fiscalExportCsv([SOLD]));
    expect(row).toBe(
      [
        '"La Folie Douce Les Arcs"',
        '"Soirée; d\'ouverture"',
        '"01/02/2026 21:00"',
        '"08/02/2026 21:00"',
        '"Le Chalet"',
        '"Plein tarif"',
        '"Payant"',
        "15,50",
        "5,5",
        '"ABCD2345"',
        '"pur-1"',
        '"Payée"',
        '"Remboursé"',
        "15,50",
        '"11/01/2026 00:30"',
        '"02/02/2026 10:15"',
      ].join(";"),
    );
  });

  it("une gratuité n'a ni taux, ni commande, ni remboursement", () => {
    const [, row = ""] = rowsOf(fiscalExportCsv([FREE]));
    const cells = row.split(";");
    expect(cells[6]).toBe('"Gratuit"');
    expect(cells[7]).toBe("0,00");
    expect(cells.slice(8, 14)).toEqual(["", '"WXYZ6789"', '""', '""', '"Entré"', ""]);
  });

  it("une commande remboursée à la main se dit, sans montant inventé", () => {
    const [, row = ""] = rowsOf(
      fiscalExportCsv([
        {
          ...SOLD,
          eventTitle: "Soirée",
          purchaseState: "refunded_by_hand",
          finalCancellationReason: "cancelled_by_team",
          refundDecidedCents: 0,
        },
      ]),
    );
    const cells = row.split(";");
    expect(cells.slice(11, 14)).toEqual(['"Remboursée à la main"', '"Annulé par l\'équipe"', ""]);
  });

  it("refuse le fichier entier sur une valeur qu'il ne sait pas dire, en nommant le billet", () => {
    expect(() => fiscalExportCsv([FREE, { ...SOLD, mention: "vip" }])).toThrow(
      UnknownFiscalValueError,
    );
    expect(() => fiscalExportCsv([{ ...SOLD, finalCancellationReason: "rescheduled" }])).toThrow(
      /ABCD2345/u,
    );
  });
});
