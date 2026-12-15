import { addDays } from "@lfd/contracts";

import { DiscontinuedSkuError } from "../../../../shared/domain/purchasing-shared-errors.js";
import { SupplierPackArchivedError } from "../../../../supplier-pack/domain/errors/supplier-pack-errors.js";
import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierArchivedError } from "../../../../supplier/domain/errors/supplier-errors.js";
import {
  DestinationNotWarehouseError,
  InvalidEstimatedArrivalError,
  InvalidOrderQuantityError,
  InvalidUnitPriceError,
  PackOfAnotherSupplierError,
  PurchaseOrderEmptyError,
  PurchaseOrderEndedError,
  PurchaseOrderLineNotFoundError,
  PurchaseOrderNotDraftError,
  PurchaseOrderNotPlacedError,
  PurchaseOrderUnpricedError,
} from "../../errors/purchase-order-errors.js";
import { PurchaseOrder } from "../purchase-order.js";
import {
  assortment,
  DRAFTED_AT,
  draftOrder,
  itemIds,
  STANDINGS,
  TODAY,
} from "./purchase-order-fixtures.js";

function withPieceLine(order: PurchaseOrder, lineId = "l1", sku = "MUG", pieces = 10) {
  return order.addPieceLine({ lineId, itemId: `${lineId}-it`, sku, pieces, standings: STANDINGS });
}

describe("PurchaseOrder.draft", () => {
  it("copie la devise du fournisseur, et estime l'arrivée au jour plus ses délais", () => {
    const order = draftOrder();
    expect(order.toPersistence()).toMatchObject({
      currencyCode: "USD",
      status: "draft",
      estimatedArrivalOn: addDays(TODAY, 70),
      placedAt: null,
      lines: [],
    });
  });

  it("prend la date donnée plutôt que l'estimation", () => {
    expect(draftOrder({ estimatedArrivalOn: addDays(TODAY, 3) }).estimatedArrivalOn).toBe(
      addDays(TODAY, 3),
    );
  });

  it("refuse une destination qui n'est pas un entrepôt en service", () => {
    expect(() => draftOrder({ destination: { id: "shop-1", name: null } })).toThrow(
      DestinationNotWarehouseError,
    );
  });

  it("refuse un fournisseur archivé", () => {
    const supplier = declaredSupplier();
    supplier.archive([]);
    expect(() => draftOrder({ supplier })).toThrow(SupplierArchivedError);
  });

  it.each(["2000-02-31", "01/02/2000", "demain"])("refuse la date « %s »", (day) => {
    expect(() => draftOrder({ estimatedArrivalOn: day })).toThrow(InvalidEstimatedArrivalError);
  });
});

describe("les lignes d'un brouillon", () => {
  it("ajoute une ligne en pièces, au rang suivant", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    const second = withPieceLine(order, "l2", "TEE-S", 4);
    expect(second).toMatchObject({ position: 2, packId: null, unitPriceMinor: null });
    expect(order.pieces).toBe(14);
  });

  it("développe une ligne en cartons en pièces par SKU", () => {
    const order = draftOrder();
    const line = order.addPackLine({
      lineId: "l1",
      nextItemId: itemIds(),
      pack: assortment(),
      packCount: 3,
      standings: STANDINGS,
    });
    expect(line.items).toEqual([
      { id: "it-1", sku: "TEE-S", pieces: 3 },
      { id: "it-2", sku: "TEE-M", pieces: 6 },
      { id: "it-3", sku: "TEE-L", pieces: 6 },
    ]);
    expect(line).toMatchObject({ packId: "pk-1", packCount: 3 });
  });

  it("refuse le carton d'un autre fournisseur, ou archivé", () => {
    const order = draftOrder();
    const foreign = assortment(declaredSupplier("sup-2"), "pk-2");
    const input = { lineId: "l1", nextItemId: itemIds(), packCount: 1, standings: STANDINGS };
    expect(() => order.addPackLine({ ...input, pack: foreign })).toThrow(
      PackOfAnotherSupplierError,
    );
    const archived = assortment();
    archived.archive();
    expect(() => order.addPackLine({ ...input, pack: archived })).toThrow(
      SupplierPackArchivedError,
    );
  });

  it("refuse un carton dont un SKU a été arrêté depuis", () => {
    const order = draftOrder();
    const standings = new Map([...STANDINGS, ["TEE-M", { active: false }]]);
    expect(() =>
      order.addPackLine({
        lineId: "l1",
        nextItemId: itemIds(),
        pack: assortment(),
        packCount: 1,
        standings,
      }),
    ).toThrow(DiscontinuedSkuError);
  });

  it.each([0, -2, 2.5, 100_001])("refuse une quantité de %s pièces", (pieces) => {
    expect(() => withPieceLine(draftOrder(), "l1", "MUG", pieces)).toThrow(
      InvalidOrderQuantityError,
    );
  });

  it("retire une ligne, et refuse une ligne inconnue", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.removeLine("l1");
    expect(order.lines).toEqual([]);
    expect(() => order.removeLine("l1")).toThrow(PurchaseOrderLineNotFoundError);
  });

  it("pose un prix une fois, et refuse un prix négatif ou fractionnaire", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    expect(order.priceLine("l1", 450)).toBe(true);
    expect(order.priceLine("l1", 450)).toBe(false);
    expect(() => order.priceLine("l1", -1)).toThrow(InvalidUnitPriceError);
    expect(() => order.priceLine("l1", 4.5)).toThrow(InvalidUnitPriceError);
  });
});

describe("PurchaseOrder.place", () => {
  it("refuse une commande vide, puis une ligne sans prix", () => {
    const order = draftOrder();
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderEmptyError);
    withPieceLine(order, "l1");
    expect(() => order.place(DRAFTED_AT)).toThrow(PurchaseOrderUnpricedError);
  });

  it("passe une commande chiffrée, une fois, et fige ses lignes", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 0);
    expect(order.place(DRAFTED_AT)).toBe(true);
    expect(order.place(DRAFTED_AT)).toBe(false);
    expect(order.toPersistence()).toMatchObject({ status: "placed", placedAt: DRAFTED_AT });
    expect(() => withPieceLine(order, "l2")).toThrow(PurchaseOrderNotDraftError);
    expect(() => order.priceLine("l1", 10)).toThrow(PurchaseOrderNotDraftError);
    expect(() => order.removeLine("l1")).toThrow(PurchaseOrderNotDraftError);
  });

  it("garde la date et la référence fournisseur corrigeables une fois passée", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.place(DRAFTED_AT);
    expect(order.changeEstimatedArrival(addDays(TODAY, 90))).toBe(true);
    expect(order.changeEstimatedArrival(addDays(TODAY, 90))).toBe(false);
    expect(order.changeSupplierReference(" SO-778 ")).toBe(true);
    expect(order.supplierReference).toBe("SO-778");
    expect(order.changeSupplierReference("")).toBe(true);
    expect(order.supplierReference).toBeNull();
  });
});

describe("annuler et solder", () => {
  it("abandonne un brouillon ; ensuite rien ne change", () => {
    const order = draftOrder();
    expect(order.cancel()).toBe(true);
    expect(order.cancel()).toBe(false);
    expect(() => withPieceLine(order)).toThrow(PurchaseOrderEndedError);
    expect(() => order.changeEstimatedArrival(TODAY)).toThrow(PurchaseOrderEndedError);
    expect(() => order.close()).toThrow(PurchaseOrderEndedError);
  });

  it("ne solde pas un brouillon ; solde une commande passée, une fois", () => {
    const order = draftOrder();
    expect(() => order.close()).toThrow(PurchaseOrderNotPlacedError);
    withPieceLine(order, "l1");
    order.priceLine("l1", 100);
    order.place(DRAFTED_AT);
    expect(order.close()).toBe(true);
    expect(order.close()).toBe(false);
    expect(() => order.cancel()).toThrow(PurchaseOrderEndedError);
  });
});

describe("PurchaseOrder.rehydrate", () => {
  it("rend l'instantané qu'on lui donne", () => {
    const order = draftOrder();
    withPieceLine(order, "l1");
    const snapshot = order.toPersistence();
    expect(PurchaseOrder.rehydrate(snapshot).toPersistence()).toEqual(snapshot);
  });
});
