import {
  RetailSalesStartInThePastError,
  RetailSalesStartLockedError,
  RetailSalesStartNeedsLedgerExportError,
} from "../../errors/retail-sales-start-errors.js";
import { RetailSalesStart, type StartCircumstances } from "../retail-sales-start.js";

/** Des jours comparés entre eux seulement. */
const YESTERDAY = "2026-12-21";
const TODAY = "2026-12-22";
const TOMORROW = "2026-12-23";

const READY: StartCircumstances = {
  entityName: "CRZ",
  today: TODAY,
  hasSale: false,
  hasLedgerExport: true,
};

describe("RetailSalesStart", () => {
  it("se pose à partir d'aujourd'hui, se déplace, se retire", () => {
    const start = RetailSalesStart.unset("le_1");
    expect(start.covers(TODAY)).toBe(false);
    expect(start.moveTo(TODAY, READY)).toBe(true);
    expect([YESTERDAY, TODAY, TOMORROW].map((day) => start.covers(day))).toEqual([
      false,
      true,
      true,
    ]);
    expect(start.moveTo(TOMORROW, READY)).toBe(true);
    expect(start.moveTo(null, READY)).toBe(true);
    expect(start.startsOn).toBeNull();
  });

  it("refuse un jour passé", () => {
    expect(() => RetailSalesStart.unset("le_1").moveTo(YESTERDAY, READY)).toThrow(
      RetailSalesStartInThePastError,
    );
  });

  it("refuse une société sans premier fichier d'export", () => {
    expect(() =>
      RetailSalesStart.unset("le_1").moveTo(TODAY, { ...READY, hasLedgerExport: false }),
    ).toThrow(RetailSalesStartNeedsLedgerExportError);
  });

  it("se fige à la première vente, sauf pour redire la même date", () => {
    const start = RetailSalesStart.fromState({ legalEntityId: "le_1", startsOn: YESTERDAY });
    const locked = { ...READY, hasSale: true };
    expect(start.moveTo(YESTERDAY, locked)).toBe(false);
    expect(() => start.moveTo(TOMORROW, locked)).toThrow(RetailSalesStartLockedError);
    expect(() => start.moveTo(null, locked)).toThrow(RetailSalesStartLockedError);
  });
});
