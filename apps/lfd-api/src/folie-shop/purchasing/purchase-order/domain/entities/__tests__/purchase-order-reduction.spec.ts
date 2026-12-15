import {
  InvalidReducedQuantityError,
  OrderLineBelowShippedError,
  OrderLineNotReducedError,
  PurchaseOrderEndedError,
  PurchaseOrderInShipmentError,
  PurchaseOrderNotPlacedError,
  SkuNotInLineError,
} from "../../errors/purchase-order-errors.js";
import type { PurchaseOrder } from "../purchase-order.js";
import {
  assortment,
  DRAFTED_AT,
  draftOrder,
  itemIds,
  STANDINGS,
} from "./purchase-order-fixtures.js";

const NOTHING_SHIPPED = new Map<string, number>();

/** Deux cartons d'assortiment : 2 S (it-1… par SKU), 4 M, 4 L. */
function packedOrder(): PurchaseOrder {
  const order = draftOrder();
  order.addPackLine({
    lineId: "l-1",
    nextItemId: itemIds(),
    pack: assortment(),
    packCount: 2,
    standings: STANDINGS,
  });
  order.priceLine("l-1", 450);
  return order;
}

function placedOrder(): PurchaseOrder {
  const order = packedOrder();
  order.place(DRAFTED_AT);
  return order;
}

function itemOf(order: PurchaseOrder, sku: string) {
  const item = order.lines[0]?.items.find((candidate) => candidate.sku === sku);
  if (item === undefined) throw new Error(`pas de ${sku} dans la ligne`);
  return item;
}

describe("PurchaseOrder.reduceLine", () => {
  it("baisse un SKU de la ligne et laisse les autres, la ligne gardant ses cartons commandés", () => {
    const order = placedOrder();
    expect(order.reduceLine("l-1", { sku: "TEE-M", pieces: 3, shipped: NOTHING_SHIPPED })).toBe(4);
    expect(order.lines[0]?.packCount).toBe(2);
    expect(itemOf(order, "TEE-M").pieces).toBe(3);
    expect(order.pieces).toBe(9);
  });

  it("ne change rien quand la quantité est déjà celle-là", () => {
    const order = placedOrder();
    expect(
      order.reduceLine("l-1", { sku: "TEE-M", pieces: 4, shipped: NOTHING_SHIPPED }),
    ).toBeNull();
  });

  it("descend jusqu'à ce qui est en conteneur, zéro compris, jamais dessous", () => {
    const order = placedOrder();
    const shipped = new Map([[itemOf(order, "TEE-M").id, 2]]);
    expect(() => order.reduceLine("l-1", { sku: "TEE-M", pieces: 1, shipped })).toThrow(
      OrderLineBelowShippedError,
    );
    expect(order.reduceLine("l-1", { sku: "TEE-M", pieces: 2, shipped })).toBe(4);
    expect(order.reduceLine("l-1", { sku: "TEE-L", pieces: 0, shipped })).toBe(4);
  });

  it("refuse de monter, un SKU étranger, une quantité qui n'en est pas une", () => {
    const order = placedOrder();
    const reduce = (sku: string, pieces: number) => () =>
      order.reduceLine("l-1", { sku, pieces, shipped: NOTHING_SHIPPED });
    expect(reduce("TEE-M", 5)).toThrow(OrderLineNotReducedError);
    expect(reduce("MUG", 1)).toThrow(SkuNotInLineError);
    expect(reduce("TEE-M", -1)).toThrow(InvalidReducedQuantityError);
    expect(reduce("TEE-M", 1.5)).toThrow(InvalidReducedQuantityError);
  });

  it("ne vaut que pour une commande passée", () => {
    const reduction = { sku: "TEE-M", pieces: 1, shipped: NOTHING_SHIPPED };
    expect(() => packedOrder().reduceLine("l-1", reduction)).toThrow(PurchaseOrderNotPlacedError);
    const closed = placedOrder();
    closed.close();
    expect(() => closed.reduceLine("l-1", reduction)).toThrow(PurchaseOrderEndedError);
  });
});

describe("PurchaseOrder.cancel", () => {
  it("refuse tant qu'un conteneur emporte une ligne, et nomme le conteneur", () => {
    const order = placedOrder();
    expect(() => order.cancel(["MSKU-1"])).toThrow(PurchaseOrderInShipmentError);
    expect(() => order.cancel(["MSKU-1"])).toThrow(/MSKU-1/);
    expect(order.status).toBe("placed");
    expect(order.cancel([])).toBe(true);
  });
});
