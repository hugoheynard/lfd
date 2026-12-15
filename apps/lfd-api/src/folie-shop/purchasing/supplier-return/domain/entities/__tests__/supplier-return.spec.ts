import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierArchivedError } from "../../../../supplier/domain/errors/supplier-errors.js";
import {
  InvalidRefusalReasonError,
  InvalidReturnedPiecesError,
  InvalidReturnedSkuError,
  ReturnedOrderMismatchError,
  ReturnLineNotFoundError,
  SupplierReturnEmptyError,
  SupplierReturnStateError,
  SupplierReturnTooLongError,
} from "../../errors/supplier-return-errors.js";
import { SupplierCredit } from "../../value-objects/supplier-credit.js";
import { SupplierReturn, type OriginOrder } from "../supplier-return.js";

const AT = new Date(0);
const LATER = new Date(1);
const PLACE = {
  locationId: "q",
  locationName: "Quarantaine",
  binId: "q-gen",
  binCode: "QUARANTAINE",
};
const defect = { sku: "SKU-A", pieces: 3, reason: "defect" } as const;

const draft = (order: OriginOrder | null = null, supplier = declaredSupplier("sup-1")) =>
  SupplierReturn.draft({ id: "rf-1", reference: "RF-2000-0001", supplier, order, draftedAt: AT });

function shipped(): SupplierReturn {
  const one = draft();
  one.setLine(defect, PLACE);
  one.ship([300n], AT);
  return one;
}

const credit = SupplierCredit.of(
  { number: "AV-1", issuedOn: "2000-03-01", currencyCode: "EUR", amountMinor: 1, perEuro: null },
  "2000-03-01",
);
const settlement = { perEuroMicros: 1_000_000n, creditMillicents: 1_000n };

describe("SupplierReturn — le brouillon", () => {
  it("naît sans ligne, avec ou sans commande d'origine", () => {
    expect(draft().toPersistence()).toMatchObject({ status: "draft", orderId: null, lines: [] });
    const origin = { id: "o1", reference: "PO-2000-0001", supplierId: "sup-1", placed: true };
    expect(draft(origin).toPersistence().orderId).toBe("o1");
    expect(() => draft({ ...origin, supplierId: "sup-2" })).toThrow(/autre fournisseur/);
    expect(() => draft({ ...origin, placed: false })).toThrow(ReturnedOrderMismatchError);
  });

  it("refuse un fournisseur archivé", () => {
    const supplier = declaredSupplier("sup-1");
    supplier.archive([], [], []);
    expect(() => draft(null, supplier)).toThrow(SupplierArchivedError);
  });

  it("tient une ligne par article et par adresse, à sa place", () => {
    const one = draft();
    expect(one.setLine(defect, PLACE)).toBe(true);
    expect(one.setLine(defect, PLACE)).toBe(false);
    expect(one.setLine(defect, { ...PLACE, binId: "q-2", binCode: "Q-2" })).toBe(true);
    expect(one.setLine({ ...defect, pieces: 5, reason: "surplus" }, PLACE)).toBe(true);
    expect(one.toPersistence().lines).toMatchObject([
      { position: 1, binId: "q-gen", pieces: 5, reason: "surplus", valueMillicents: null },
      { position: 2, binId: "q-2", pieces: 3 },
    ]);
    expect(one.pieces).toBe(8);
    expect(one.removeLine({ sku: "SKU-A", locationId: "q", binId: "q-gen" }).pieces).toBe(5);
    expect(() => one.removeLine({ sku: "SKU-A", locationId: "q", binId: "q-gen" })).toThrow(
      ReturnLineNotFoundError,
    );
  });

  it("refuse une quantité ou un SKU qui ne se lisent pas, et une ligne de trop", () => {
    const one = draft();
    for (const pieces of [0, -1, 1.5, 100_001]) {
      expect(() => one.setLine({ ...defect, pieces }, PLACE)).toThrow(InvalidReturnedPiecesError);
    }
    for (const sku of ["", "  ", "SKU A"]) {
      expect(() => one.setLine({ ...defect, sku }, PLACE)).toThrow(InvalidReturnedSkuError);
    }
    for (let index = 0; index < 500; index += 1) {
      one.setLine({ ...defect, sku: `SKU-${String(index)}` }, PLACE);
    }
    expect(() => one.setLine(defect, PLACE)).toThrow(SupplierReturnTooLongError);
  });

  it("s'abandonne, une seule fois, et ne part plus", () => {
    const one = draft();
    expect(one.cancel(AT)).toBe(true);
    expect(one.cancel(LATER)).toBe(false);
    expect(one.toPersistence()).toMatchObject({ status: "cancelled", cancelledAt: AT });
    expect(() => one.linesToShip()).toThrow(/abandonné/);
  });
});

describe("SupplierReturn — parti", () => {
  it("ne part pas vide", () => {
    expect(() => draft().linesToShip()).toThrow(SupplierReturnEmptyError);
  });

  it("fige la valeur sortie de chaque ligne, et ne change plus", () => {
    const one = shipped();
    expect(one.toPersistence()).toMatchObject({
      status: "shipped",
      shippedAt: AT,
      lines: [{ valueMillicents: 300n }],
    });
    expect(() => one.setLine(defect, PLACE)).toThrow(SupplierReturnStateError);
    expect(() => one.linesToShip()).toThrow(/ne part plus/);
    expect(() => one.cancel(AT)).toThrow(SupplierReturnStateError);
  });

  it("se solde par un avoir, une seule fois", () => {
    const one = shipped();
    one.creditWith(credit, settlement, LATER);
    expect(one.toPersistence()).toMatchObject({
      status: "settled",
      settledAt: LATER,
      settlement: { outcome: "credited", credit: { number: "AV-1", valueMillicents: 1_000n } },
    });
    expect(() => one.refuse("non", LATER)).toThrow(SupplierReturnStateError);
    expect(() => one.creditWith(credit, settlement, LATER)).toThrow(/soldé/);
  });

  it("se solde par un refus, qui dit pourquoi", () => {
    const one = shipped();
    expect(() => one.refuse(" ", LATER)).toThrow(InvalidRefusalReasonError);
    one.refuse(" hors délai ", LATER);
    expect(one.toPersistence().settlement).toEqual({
      outcome: "refused",
      refusalReason: "hors délai",
    });
  });

  it("un brouillon ne se solde pas", () => {
    expect(() => draft().assertShipped()).toThrow(SupplierReturnStateError);
    expect(() => draft().refuse("non", AT)).toThrow(/expédié/);
  });
});
