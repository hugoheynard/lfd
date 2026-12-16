import type { OrderLineToReserve } from "../../../channels/online-sale.desk.js";
import { SourceNotOpenError } from "../../../fulfillment/domain/errors/source-errors.js";
import type { StockPostingLine } from "../../../ledger/domain/stock-posting-line.js";
import { preorderWorld } from "../../../preorder/application/__tests__/preorder-doubles.js";
import { NoLiveReservationError } from "../../../reservation/domain/errors/reservation-errors.js";
import { OrderLineSale } from "../../domain/entities/order-line-sale.js";
import {
  DuplicateOrderLineError,
  OrderLineAlreadyPromisedError,
  OrderLineStillPreorderedError,
} from "../../domain/errors/online-sale-errors.js";
import { orderLineHolder } from "../../domain/order-line.js";
import { OrderLineReservations } from "../../domain/ports/order-line-reservations.js";
import { ReleaseOrderLinesCommand, ReleaseOrderLinesHandler } from "../release-order-lines.js";
import { ReserveOrderLinesCommand, ReserveOrderLinesHandler } from "../reserve-order-lines.js";
import { SellOrderLineCommand, SellOrderLineHandler } from "../sell-order-line.js";

class RecordingReservations extends OrderLineReservations {
  readonly placed: (readonly OrderLineToReserve[])[] = [];
  readonly consumed: { readonly ref: string; readonly lines: readonly StockPostingLine[] }[] = [];

  place(lines: readonly OrderLineToReserve[]): Promise<void> {
    this.placed.push(lines);
    return Promise.resolve();
  }

  consume(ref: string, lines: readonly StockPostingLine[]): Promise<void> {
    this.consumed.push({ ref, lines });
    return Promise.resolve();
  }
}

function world() {
  const w = preorderWorld();
  w.reservations.stock("o", "TEE", 5);
  w.reservations.stock("o", "CAP", 5);
  w.sources.online();
  w.sources.shop("s", 2, { shipping: false });
  const desk = new RecordingReservations();
  const reserve = new ReserveOrderLinesHandler(
    ...([w.promises, w.sources, w.locations, desk, w.kits, w.uow] as const),
  );
  const release = new ReleaseOrderLinesHandler(
    ...([w.lock, w.values, w.reservations, w.book, w.releases, w.uow, w.clock] as const),
  );
  const sell = new SellOrderLineHandler(
    ...([w.sales, w.reservations, desk, w.book, w.locations, w.values, w.shelves] as const),
    ...([w.uow, w.clock] as const),
  );
  return {
    ...{ ...w, desk },
    reserve: (...lines: readonly Partial<OrderLineToReserve>[]) =>
      reserve.execute(
        new ReserveOrderLinesCommand(
          lines.map((line) => ({
            ...{ orderLineRef: "l1", sourceId: "o", delivery: "shipping", sku: "TEE", quantity: 1 },
            ...line,
          })),
          null,
        ),
      ),
    release: (...refs: readonly string[]) => release.execute(new ReleaseOrderLinesCommand(refs)),
    sell: (ref: string) => sell.execute(new SellOrderLineCommand(ref, null)),
  };
}

describe("Réserver des lignes de commande", () => {
  it("refuse une ligne deux fois, déjà réservée, précommandée ou partie", async () => {
    const { reserve, desk, promise, open, preorder, sales } = world();
    await expect(reserve({}, { sku: "CAP" })).rejects.toThrow(DuplicateOrderLineError);
    promise(orderLineHolder("réservée"), "o", "TEE", 1);
    open("TEE", 5);
    preorder("précommandée", "TEE", 1);
    const pieces = [{ sku: "TEE", quantity: 1 }];
    await sales.add(
      OrderLineSale.leave({ orderLineRef: "partie", locationId: "o", pieces, at: new Date(0) }),
    );
    for (const orderLineRef of ["réservée", "précommandée", "partie"]) {
      await expect(reserve({ orderLineRef })).rejects.toThrow(OrderLineAlreadyPromisedError);
    }
    expect(desk.placed).toEqual([]);
    await reserve({ orderLineRef: "neuve" });
    expect(desk.placed).toHaveLength(1);
  });

  /** Régression : un panier échu que le balayage n'avait pas pris bloquait sa propre ligne. */
  it("une promesse échue ne compte plus : elle expire, et la ligne se réserve de nouveau", async () => {
    const { reserve, desk, promise, open, preorder, reservations, book } = world();
    const past = new Date(0);
    promise(orderLineHolder("l1"), "o", "TEE", 1, past);
    open("CAP", 5);
    preorder("l2", "CAP", 1, past);
    await reserve({ orderLineRef: "l1" }, { orderLineRef: "l2" });
    expect(desk.placed).toHaveLength(1);
    expect([...reservations.rows.values()].map(({ state }) => state)).toEqual(["expired"]);
    expect(reservations.reservedAt("o", "TEE")).toBe(0);
    expect([...book.preorders.values()].map(({ state }) => state)).toEqual(["expired"]);
    expect(book.quotas.get("o|CAP")).toMatchObject({ reserved: 0 });
  });

  it("une promesse encore en cours refuse tout, sans solder l'échue d'une autre ligne", async () => {
    const { reserve, promise, reservations } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 1, new Date(0));
    promise(orderLineHolder("l2"), "o", "TEE", 1, new Date(1));
    await expect(reserve({ orderLineRef: "l1" }, { orderLineRef: "l2" })).rejects.toThrow(
      OrderLineAlreadyPromisedError,
    );
    expect([...reservations.rows.values()].map(({ state }) => state)).toEqual(["live", "live"]);
  });

  it("une ligne vendue pendant qu'on solde sa réservation échue ne se réserve pas", async () => {
    const { reserve, promise, reservations, sales, desk } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 1, new Date(0));
    reservations.afterLiveOf = () => {
      reservations.afterLiveOf = null;
      const [held] = [...reservations.rows.values()];
      reservations.endBehindTheScenes(held?.id ?? "", "consumed");
      const pieces = [{ sku: "TEE", quantity: 1 }];
      const sale = { orderLineRef: "l1", locationId: "o", pieces, at: new Date(0) };
      sales.rows.set("l1", OrderLineSale.leave(sale).toPersistence());
    };
    await expect(reserve({ orderLineRef: "l1" })).rejects.toThrow("déjà partie");
    expect(desk.placed).toEqual([]);
  });

  it("refuse une source qui n'offre pas ce service, et la nomme", async () => {
    const { reserve } = world();
    await expect(reserve({ sourceId: "s" })).rejects.toThrow(SourceNotOpenError);
    await expect(reserve({ sourceId: "o", delivery: "pickup" })).rejects.toThrow("En ligne");
    await expect(reserve({ sourceId: "w" })).rejects.toThrow("Entrepôt de Lyon");
    await reserve({ sourceId: "s", delivery: "pickup" });
  });
});

describe("Rendre des lignes de commande", () => {
  it("rend réservations et précommandes, dans l'ordre des SKU toutes lignes confondues", async () => {
    const { release, promise, open, preorder, reservations, log, book } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 2);
    promise(orderLineHolder("l2"), "o", "CAP", 1);
    open("TEE", 5);
    preorder("l3", "TEE", 2);
    await release("l1", "l2", "l3");
    expect(log.calls.filter((call) => call.startsWith("reservations.settle"))).toEqual([
      "reservations.settle:CAP:released",
      "reservations.settle:TEE:released",
    ]);
    expect(reservations.reservedAt("o", "TEE")).toBe(0);
    expect(book.quotas.get("o|TEE")).toMatchObject({ reserved: 0 });
    await release("l1", "l2", "l3", "inconnue");
    expect(reservations.reservedAt("o", "TEE")).toBe(0);
  });
});

/**
 * Régression : un réacheminement ou une réception qui passait entre la lecture
 * et l'écriture laissait une réservation vivante, et la relâche réussissait.
 */
describe("Rendre une ligne pendant qu'un autre geste la déplace", () => {
  it("un réacheminement la pose ailleurs : la nouvelle réservation est rendue aussi", async () => {
    const { release, promise, reservations } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 2);
    reservations.stock("s", "TEE", 5);
    reservations.afterLiveOf = () => {
      reservations.afterLiveOf = null;
      const [held] = [...reservations.rows.values()];
      reservations.endBehindTheScenes(held?.id ?? "", "released");
      promise(orderLineHolder("l1"), "s", "TEE", 2);
    };
    await release("l1");
    expect([...reservations.rows.values()].map(({ state }) => state)).toEqual([
      "released",
      "released",
    ]);
    expect(reservations.reservedAt("s", "TEE")).toBe(0);
  });

  it("une réception sert sa précommande : la réservation née est rendue aussi", async () => {
    const { release, promise, open, preorder, reservations, book } = world();
    open("TEE", 5);
    preorder("l1", "TEE", 2);
    reservations.afterLiveOf = () => {
      reservations.afterLiveOf = null;
      const [waiting] = book.live();
      waiting?.serve(2, new Date(0));
      if (waiting !== undefined) {
        book.preorders.set(waiting.id, waiting.toPersistence());
      }
      promise(orderLineHolder("l1"), "o", "TEE", 2);
    };
    await release("l1");
    expect(book.live()).toEqual([]);
    expect(reservations.reservedAt("o", "TEE")).toBe(0);
  });

  it("prend les verrous dans l'ordre : les lignes, la valeur des SKU, les réservations", async () => {
    const { release, promise, open, preorder, lock, log, values } = world();
    promise(orderLineHolder("l2"), "o", "TEE", 1);
    open("CAP", 5);
    preorder("l1", "CAP", 1);
    await release("l2", "l1");
    expect(lock.held).toEqual(["order_line:l1", "order_line:l2"]);
    expect(values.lockOrders).toEqual([["CAP", "TEE"]]);
    expect(log.calls.indexOf("values.lockMany")).toBeLessThan(
      log.calls.indexOf("reservations.settle:TEE:released"),
    );
  });
});

describe("Faire partir une ligne de commande", () => {
  it("verrouille la valeur, note la ligne, et sort d'abord de GENERAL", async () => {
    const { sell, promise, shelves, desk, values, sales } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 3);
    const onHand = { locationId: "o", picked: 0 };
    shelves.put("w-gen", "TEE", [{ ...onHand, onHand: 2 }]);
    shelves.put("w-a1", "TEE", [{ ...onHand, onHand: 3 }]);
    await sell("l1");
    expect(values.lockOrders).toEqual([["TEE"]]);
    expect(desk.consumed[0]?.lines).toEqual([
      ...(["w-gen", "w-a1"] as const).map((binId, index) => ({
        ...{ kind: "exit", reason: "sale", itemRef: "TEE", quantity: 2 - index },
        place: { locationId: "o", binId },
      })),
    ]);
    expect(sales.rows.get("l1")).toMatchObject({
      ...{ locationId: "o", items: [{ sku: "TEE", quantity: 3, returned: 0 }] },
    });
    await sell("l1");
    expect(desk.consumed).toHaveLength(1);
  });

  it("une autre vente de la même ligne est passée pendant l'attente : rien ne sort deux fois", async () => {
    const { sell, promise, desk, sales } = world();
    promise(orderLineHolder("l1"), "o", "TEE", 1);
    sales.beforeAdd = () => {
      const pieces = [{ sku: "TEE", quantity: 1 }];
      const other = { orderLineRef: "l1", locationId: "o", pieces, at: new Date(0) };
      sales.rows.set("l1", OrderLineSale.leave(other).toPersistence());
    };
    await sell("l1");
    expect(desk.consumed).toEqual([]);
  });

  it("refuse une ligne sans réservation, ou dont des pièces ne sont pas arrivées", async () => {
    const { sell, promise, open, preorder, sales } = world();
    await expect(sell("l1")).rejects.toThrow(NoLiveReservationError);
    open("TEE", 5);
    preorder("l2", "TEE", 2);
    await expect(sell("l2")).rejects.toThrow(OrderLineStillPreorderedError);
    // Servie en partie : le reste n'est pas arrivé, rien ne part.
    promise(orderLineHolder("l2"), "o", "TEE", 1);
    await expect(sell("l2")).rejects.toThrow(OrderLineStillPreorderedError);
    expect(sales.rows.size).toBe(0);
  });
});
