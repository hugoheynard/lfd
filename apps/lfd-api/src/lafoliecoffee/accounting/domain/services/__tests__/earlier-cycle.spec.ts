import { paris } from "./billing-mode-fixtures.js";
import { earlierCycleOf } from "../earlier-cycle.js";

/** Les clôtures sont le SUJET : elles ne se comparent qu'entre elles. */
const LOT = paris("2026-12-14");
const PERIODS = new Map([
  ["inv_nov", { startsAt: paris("2026-11-01"), closesAt: paris("2026-12-01") }],
  ["inv_week", { startsAt: paris("2026-12-07"), closesAt: LOT }],
]);

describe("earlierCycleOf — ce qu'une ligne reprend d'un cycle passé", () => {
  it("nomme la période d'une facture d'une clôture passée, une seule fois", () => {
    expect(
      earlierCycleOf(
        { invoiceIds: ["inv_week", "inv_nov", "inv_nov"], priorOrderCount: 2 },
        PERIODS,
        LOT,
      ),
    ).toEqual({ invoicePeriodLabels: ["du 1er au 30 novembre 2026"], uninvoicedOrderCount: 0 });
  });

  it("ne dit rien d'une facture de cette clôture, même si elle porte un vieux bon", () => {
    expect(
      earlierCycleOf({ invoiceIds: ["inv_week"], priorOrderCount: 1 }, PERIODS, LOT),
    ).toBeNull();
  });

  /** Régression : deux commandes d'octobre prélevées sans que rien ne les signale (2026-12-15). */
  it("compte les commandes d'un cycle passé prélevées sans facture", () => {
    expect(earlierCycleOf({ invoiceIds: [], priorOrderCount: 1 }, PERIODS, LOT)).toEqual({
      invoicePeriodLabels: [],
      uninvoicedOrderCount: 1,
    });
  });

  it("ne dit rien d'une ligne sans facture dont les commandes sont du cycle", () => {
    expect(earlierCycleOf({ invoiceIds: [], priorOrderCount: 0 }, PERIODS, LOT)).toBeNull();
  });

  it("se tait sur une pièce sans période connue", () => {
    expect(
      earlierCycleOf({ invoiceIds: ["inv_lost"], priorOrderCount: 1 }, PERIODS, LOT),
    ).toBeNull();
  });
});
