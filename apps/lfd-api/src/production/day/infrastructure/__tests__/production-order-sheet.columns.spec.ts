import { sheetDetailsOf, type SheetRow } from "../production-order-sheet.columns.js";

/** Un bon figé AVANT les colonnes du téléphone et du règlement. */
const LEGACY: SheetRow = {
  tradeName: "",
  legalName: "Jeanne Roux",
  pickupLabel: "Boutique Centre",
  addressLine1: null,
  addressLine2: null,
  addressPostalCode: null,
  addressCity: null,
  windowStart: null,
  windowEnd: null,
  contactSource: null,
  contactName: null,
  contactPhone: null,
  signatureRequired: false,
  note: "",
  recurring: false,
  externalOrderNumber: null,
  cratePickupMode: null,
  cratePickupTime: null,
  cratePickupEnd: null,
  cratePickupDay: null,
  sheetCustomerPhone: null,
  sheetSettlement: null,
};

describe("sheetDetailsOf — le téléphone et le règlement relus", () => {
  it('un bon figé avant les colonnes rend `""` et `null`, rien de deviné', () => {
    expect(sheetDetailsOf(LEGACY)).toMatchObject({ customerPhone: "", settlement: null });
  });

  it("un bon figé après les relit tels quels", () => {
    const row = {
      ...LEGACY,
      sheetCustomerPhone: "06 12 34 56 78",
      sheetSettlement: { kind: "to_collect", label: "À régler" },
    };
    expect(sheetDetailsOf(row)).toMatchObject({
      customerPhone: "06 12 34 56 78",
      settlement: { kind: "to_collect", label: "À régler" },
    });
  });
});
