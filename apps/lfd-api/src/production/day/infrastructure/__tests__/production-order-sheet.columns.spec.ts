import { sheetDetailsOf, sheetRowOf, type SheetRow } from "../production-order-sheet.columns.js";
import { StoredSheetDeliveryProcedureUnreadableError } from "../sheet-delivery-procedure.column.js";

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
  sheetAddressNote: null,
  sheetDeliveryProcedure: null,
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

describe("sheetDetailsOf — les consignes de l'adresse relues", () => {
  it("un bon figé avant les colonnes se relit sans consignes ni procédure", () => {
    expect(sheetDetailsOf(LEGACY)).toMatchObject({ addressNote: "", procedure: [] });
  });

  it("la note et les étapes écrites par sheetRowOf se relisent telles quelles, dans l'ordre", () => {
    const details = sheetDetailsOf({
      ...LEGACY,
      sheetAddressNote: "Sonner au 2",
      sheetDeliveryProcedure: [
        { title: "Portail", body: "Code 1234" },
        { title: "Quai", body: "Déposer à gauche" },
      ],
    });
    expect(details).not.toBeNull();
    const row = sheetRowOf(details);
    expect(row.sheetAddressNote).toBe("Sonner au 2");
    expect(row.sheetDeliveryProcedure).toEqual([
      { title: "Portail", body: "Code 1234" },
      { title: "Quai", body: "Déposer à gauche" },
    ]);
  });

  it("une procédure d'une autre forme se refuse plutôt que d'imprimer une consigne devinée", () => {
    expect(() => sheetDetailsOf({ ...LEGACY, sheetDeliveryProcedure: [{ title: 3 }] })).toThrow(
      StoredSheetDeliveryProcedureUnreadableError,
    );
    expect(() => sheetDetailsOf({ ...LEGACY, sheetDeliveryProcedure: { title: "x" } })).toThrow(
      StoredSheetDeliveryProcedureUnreadableError,
    );
  });
});
