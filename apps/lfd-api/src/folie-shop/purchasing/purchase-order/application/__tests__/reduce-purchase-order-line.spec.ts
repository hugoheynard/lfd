import {
  OrderLineBelowShippedError,
  PurchaseOrderInShipmentError,
} from "../../domain/errors/purchase-order-errors.js";
import {
  DRAFTED_AT,
  draftOrder,
  STANDINGS,
} from "../../domain/entities/__tests__/purchase-order-fixtures.js";
import {
  CancelPurchaseOrderCommand,
  CancelPurchaseOrderHandler,
} from "../cancel-purchase-order.js";
import {
  ReducePurchaseOrderLineCommand,
  ReducePurchaseOrderLineHandler,
} from "../reduce-purchase-order-line.js";
import { purchasingWorld } from "./purchasing-doubles.js";

async function worldWithPlacedOrder() {
  const w = purchasingWorld();
  const order = draftOrder();
  order.addPieceLine({
    lineId: "l-1",
    itemId: "it-1",
    sku: "MUG",
    pieces: 100,
    standings: STANDINGS,
  });
  order.priceLine("l-1", 450);
  order.place(DRAFTED_AT);
  await w.orders.save(order);
  w.orders.saves = 0;
  return w;
}

const reduceTo = (pieces: number) =>
  new ReducePurchaseOrderLineCommand("po-1", "l-1", "MUG", pieces);

describe("ReducePurchaseOrderLineHandler", () => {
  it("réduit sous le verrou de la commande et journalise l'ancienne et la nouvelle quantité", async () => {
    const w = await worldWithPlacedOrder();
    const handler = new ReducePurchaseOrderLineHandler(w.orders, w.shipped, w.journal, w.uow);
    await handler.execute(reduceTo(80));
    await handler.execute(reduceTo(80));
    expect(w.shipped.held).toEqual(["po-1", "po-1"]);
    expect(w.orders.rows.get("po-1")?.lines[0]?.items[0]?.pieces).toBe(80);
    expect(w.orders.saves).toBe(1);
    expect(w.journal.facts.map((fact) => [fact.type, fact.payload])).toEqual([
      [
        "folie_shop_purchase_order.line_reduced",
        { subjectLabel: "PO-2000-0001", lineId: "l-1", sku: "MUG", from: 100, to: 80 },
      ],
    ]);
  });

  it("ne descend pas sous ce que les conteneurs emportent, et n'écrit rien", async () => {
    const w = await worldWithPlacedOrder();
    w.shipped.byOrder.set("po-1", { pieces: new Map([["it-1", 90]]), shipments: ["MSKU-1"] });
    const handler = new ReducePurchaseOrderLineHandler(w.orders, w.shipped, w.journal, w.uow);
    await expect(handler.execute(reduceTo(80))).rejects.toBeInstanceOf(OrderLineBelowShippedError);
    expect(w.orders.saves).toBe(0);
    expect(w.journal.facts).toEqual([]);
  });
});

describe("CancelPurchaseOrderHandler", () => {
  it("refuse d'annuler une commande qu'un conteneur emporte", async () => {
    const w = await worldWithPlacedOrder();
    w.shipped.byOrder.set("po-1", { pieces: new Map([["it-1", 1]]), shipments: ["MSKU-1"] });
    const handler = new CancelPurchaseOrderHandler(w.orders, w.shipped, w.journal, w.uow);
    await expect(handler.execute(new CancelPurchaseOrderCommand("po-1"))).rejects.toBeInstanceOf(
      PurchaseOrderInShipmentError,
    );
    expect(w.orders.rows.get("po-1")?.status).toBe("placed");
  });
});
