import { purchasingWorld } from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { PurchaseOrder } from "../../../purchase-order/domain/entities/purchase-order.js";
import type { PurchaseOrderLine } from "../../../purchase-order/domain/entities/purchase-order-line.js";
import {
  LandedCostsReader,
  type LandedCostsView,
} from "../../../landed-cost/domain/ports/landed-costs.reader.js";
import {
  HeldItems,
  InMemoryShipments,
} from "../../../shipment/application/__tests__/shipment-doubles.js";
import {
  DAYS,
  departedShipment,
  shippable,
} from "../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import {
  OrderItemNotFoundError,
  ShipmentStatusError,
} from "../../../shipment/domain/errors/shipment-errors.js";
import type { ReceivedPieces } from "../../../../stock/channels/purchasing/index.js";
import { ReceivedOrderCancelledError } from "../../domain/errors/receiving-errors.js";
import { PurchaseReceipts } from "../../domain/ports/purchase-receipts.js";
import { PurchasingReceiptDesk } from "../purchasing-receipt-desk.js";

/** Le reçu en mémoire ; la commande de chaque article, réglée par le test. */
class InMemoryReceipts extends PurchaseReceipts {
  readonly rows: ReceivedPieces[] = [];
  readonly orderOf = new Map<string, string>();

  add(_shipmentId: string, received: readonly ReceivedPieces[]): Promise<void> {
    this.rows.push(...received);
    return Promise.resolve();
  }

  receivedOf(orderId: string): Promise<ReadonlyMap<string, number>> {
    const total = new Map<string, number>();
    for (const { orderItemId, pieces } of this.rows) {
      if (this.orderOf.get(orderItemId) === orderId) {
        total.set(orderItemId, (total.get(orderItemId) ?? 0) + pieces);
      }
    }
    return Promise.resolve(total);
  }
}

class FixedCosts extends LandedCostsReader {
  of(shipmentId: string): Promise<LandedCostsView> {
    return Promise.resolve({
      shipmentId,
      reference: "MSKU",
      totalCents: 500,
      reversed: [],
      costs: [
        {
          id: "c-1",
          kind: "freight",
          amountCents: 500,
          invoiceReference: null,
          allocation: "pieces",
          addedAt: new Date(0),
          late: false,
        },
      ],
    });
  }
}

class NoCosts extends LandedCostsReader {
  of(): Promise<LandedCostsView | null> {
    return Promise.resolve(null);
  }
}

const line = (id: string, itemId: string, pieces: number): PurchaseOrderLine => ({
  id,
  position: 1,
  packId: null,
  packCount: null,
  unitPriceMinor: 450,
  items: [{ id: itemId, sku: "MUG", pieces }],
});

function scene(status: "placed" | "cancelled" | "closed" = "placed") {
  const world = purchasingWorld();
  const shipments = new InMemoryShipments();
  const shipment = departedShipment();
  shipment.arrive(DAYS.arrival, DAYS.today);
  shipments.seed(shipment);
  const items = new HeldItems(shipments);
  items.items.set("it-1", shippable({ ordered: 40 }));
  items.items.set("it-2", shippable({ orderItemId: "it-2", ordered: 10 }));
  world.orders.rows.set(
    "po-1",
    PurchaseOrder.rehydrate({
      id: "po-1",
      reference: "PO-2000-0001",
      supplierId: "sup-1",
      supplierReference: null,
      currencyCode: "JPY",
      destinationLocationId: "wh-1",
      estimatedArrivalOn: DAYS.expected,
      status,
      draftedAt: new Date(0),
      placedAt: new Date(0),
      seasonId: null,
      lines: [line("l-1", "it-1", 40), line("l-2", "it-2", 10)],
    }).toPersistence(),
  );
  const receipts = new InMemoryReceipts();
  receipts.orderOf.set("it-1", "po-1").set("it-2", "po-1");
  const desk = new PurchasingReceiptDesk(
    items,
    shipments,
    new FixedCosts(),
    world.orders,
    receipts,
    world.journal,
  );
  return { ...world, shipments, receipts, desk };
}

const received = (orderItemId: string, pieces: number): ReceivedPieces => ({
  orderItemId,
  pieces,
  attached: false,
});

describe("le comptoir des achats pour une réception", () => {
  it("rend le prix des articles demandés, leur devise et les frais", async () => {
    const held = await scene().desk.hold("sh-1", ["it-1"]);
    expect([...held.prices]).toEqual([
      ["it-1", { unitPriceMinor: 450, currencyCode: "JPY", currencyExponent: 0 }],
    ]);
    expect(held.costs).toEqual([{ amountCents: 500, allocation: "pieces" }]);
  });

  it("passe le conteneur reçu, garde le reçu, et laisse ouverte une commande incomplète", async () => {
    const world = scene();
    await world.desk.receive("sh-1", [received("it-1", 45)]);
    expect(world.shipments.rows.get("sh-1")?.status).toBe("received");
    expect(world.receipts.rows).toEqual([received("it-1", 45)]);
    expect(world.orders.rows.get("po-1")?.status).toBe("placed");
    expect(world.journal.facts).toMatchObject([
      { type: "folie_shop_shipment.received", payload: { pieces: 45 } },
    ]);
  });

  it("solde la commande quand tout est arrivé, en une ou plusieurs réceptions", async () => {
    const world = scene();
    world.receipts.rows.push(received("it-2", 10));
    await world.desk.receive("sh-1", [received("it-1", 40)]);
    expect(world.orders.rows.get("po-1")?.status).toBe("closed");
    expect(world.journal.facts.map((fact) => fact.type)).toEqual([
      "folie_shop_shipment.received",
      "folie_shop_purchase_order.closed",
    ]);
  });

  it("une commande déjà soldée reçoit encore ce qui était en route", async () => {
    const world = scene("closed");
    await world.desk.hold("sh-1", ["it-1"]);
    await world.desk.receive("sh-1", [received("it-1", 40), received("it-2", 10)]);
    expect(world.orders.saves).toBe(0);
  });

  it("refuse une commande annulée entre-temps, ou un article inconnu", async () => {
    await expect(scene("cancelled").desk.hold("sh-1", ["it-1"])).rejects.toThrow(
      ReceivedOrderCancelledError,
    );
    await expect(scene().desk.hold("sh-1", ["it-?"])).rejects.toThrow(OrderItemNotFoundError);
  });

  it("un conteneur reçu ne se reçoit pas deux fois", async () => {
    const { desk } = scene();
    await desk.receive("sh-1", [received("it-1", 40)]);
    await expect(desk.receive("sh-1", [received("it-1", 40)])).rejects.toThrow(ShipmentStatusError);
  });
});

describe("le comptoir des achats, aux bornes", () => {
  /** Une commande qui ne se solde que quand CHAQUE article est arrivé en entier. */
  it("un surplus sur un article ne compense pas le manque d'un autre", async () => {
    const world = scene();
    await world.desk.receive("sh-1", [received("it-1", 60)]);
    expect(world.orders.rows.get("po-1")?.status).toBe("placed");
    expect(world.journal.facts.map((fact) => fact.type)).toEqual(["folie_shop_shipment.received"]);
  });

  it("une pièce de moins sur le dernier article suffit à garder la commande ouverte", async () => {
    const world = scene();
    world.receipts.rows.push(received("it-2", 9));
    await world.desk.receive("sh-1", [received("it-1", 40)]);
    expect(world.orders.rows.get("po-1")?.status).toBe("placed");
  });

  it("un conteneur reçu à vide (tout hors commande) passe reçu sans rien solder", async () => {
    const world = scene();
    await world.desk.receive("sh-1", []);
    expect(world.shipments.rows.get("sh-1")?.status).toBe("received");
    expect(world.receipts.rows).toEqual([]);
    expect(world.orders.rows.get("po-1")?.status).toBe("placed");
    expect(world.journal.facts).toMatchObject([
      { type: "folie_shop_shipment.received", payload: { pieces: 0 } },
    ]);
  });

  /** Refus en trois temps : l'erreur nommée, rien d'écrit au reçu, rien de plus au journal. */
  it("un second reçu du même conteneur est refusé, sans reçu ni fait en plus", async () => {
    const world = scene();
    await world.desk.receive("sh-1", [received("it-1", 40)]);
    const rows = [...world.receipts.rows];
    const facts = world.journal.facts.length;
    await expect(world.desk.receive("sh-1", [received("it-1", 40)])).rejects.toBeInstanceOf(
      ShipmentStatusError,
    );
    expect(world.receipts.rows).toEqual(rows);
    expect(world.journal.facts).toHaveLength(facts);
  });

  it("ne rend que les prix demandés, et aucun pour une ligne sans prix", async () => {
    const world = scene();
    const order = world.orders.rows.get("po-1");
    if (order === undefined) throw new Error("la commande de la scène manque");
    world.orders.rows.set("po-1", {
      ...order,
      lines: order.lines.map((row) => (row.id === "l-2" ? { ...row, unitPriceMinor: null } : row)),
    });
    const held = await world.desk.hold("sh-1", ["it-1", "it-2"]);
    expect([...held.prices.keys()]).toEqual(["it-1"]);
    expect([...(await world.desk.hold("sh-1", ["it-2"])).prices]).toEqual([]);
  });

  it("n'invente aucun frais quand le conteneur n'en porte pas", async () => {
    const world = scene();
    const desk = new PurchasingReceiptDesk(
      new HeldItems(world.shipments),
      world.shipments,
      new NoCosts(),
      world.orders,
      world.receipts,
      world.journal,
    );
    expect((await desk.hold("sh-1", [])).costs).toEqual([]);
  });

  it("rend l'exposant de chaque devise : 0 pour le yen, 2 pour le dollar, 3 pour le dinar", async () => {
    for (const [currencyCode, currencyExponent] of [
      ["JPY", 0],
      ["USD", 2],
      ["TND", 3],
    ] as const) {
      const world = scene();
      const order = world.orders.rows.get("po-1");
      if (order === undefined) throw new Error("la commande de la scène manque");
      world.orders.rows.set("po-1", { ...order, currencyCode });
      const held = await world.desk.hold("sh-1", ["it-1"]);
      expect(held.prices.get("it-1")).toEqual({
        unitPriceMinor: 450,
        currencyCode,
        currencyExponent,
      });
    }
  });
});
