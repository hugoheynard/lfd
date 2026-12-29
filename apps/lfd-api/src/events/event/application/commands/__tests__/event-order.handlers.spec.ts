import {
  linkedOrder,
  supplyOrders,
} from "../../../../supply-order/application/__tests__/supply-doubles.js";
import { KnownLivePurchaseOrders } from "../../../../purchase-order/application/commands/__tests__/purchase-order-doubles.js";
import { AT, declaredEvent, period } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import {
  EventCustomerMissingError,
  EventOrderPurchaseOrderInForceError,
  EventPickupPointNotFoundError,
  EventSupplyOrderOpenError,
} from "../../../domain/errors/event-order-errors.js";
import {
  ADDRESS,
  agreedTerms,
} from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";
import { AddEventOrderCommand } from "../add-event-order.command.js";
import { AddEventOrderHandler } from "../add-event-order.handler.js";
import { ArchiveEventOrderCommand } from "../archive-event-order.command.js";
import { ArchiveEventOrderHandler } from "../archive-event-order.handler.js";
import type { EventOrderRequest } from "../event-order-request.js";
import { ReviseEventOrderCommand } from "../revise-event-order.command.js";
import { ReviseEventOrderHandler } from "../revise-event-order.handler.js";
import { KnownPickupPoints } from "./commerce-doubles.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

const COCKTAIL: EventOrderRequest = {
  name: "Cocktail",
  day: "2026-12-05",
  time: "18:00",
  fulfillment: { method: "pickup", pickupAddressId: "pk_1" },
};

function setup(options: { readonly withCustomer: boolean } = { withCustomer: true }) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  if (options.withCustomer) {
    event.setOrderTerms(agreedTerms(), "staff_1", AT);
  }
  events.saved.set(event.id, event);
  const points = new KnownPickupPoints();
  const { clock, ids, uow, intents } = ambient();
  return {
    events,
    event,
    points,
    add: new AddEventOrderHandler(events, points, ids, clock, uow, intents),
    revise: new ReviseEventOrderHandler(events, points, supplyOrders(), clock, uow),
    archive: new ArchiveEventOrderHandler(
      events,
      new KnownLivePurchaseOrders(),
      supplyOrders(),
      clock,
      uow,
    ),
  };
}

function adding(order: EventOrderRequest = COCKTAIL, eventId = "evt_1") {
  return new AddEventOrderCommand(eventId, order, "staff_2", "k1");
}

describe("AddEventOrderHandler", () => {
  it("rend l'identifiant, et fige le nom du point, l'auteur et l'instant", async () => {
    const { event, add } = setup();
    const id = await add.execute(adding());
    expect(event.activeOrders.map(({ snapshot }) => snapshot)).toMatchObject([
      {
        id,
        name: "Cocktail",
        time: "18:00",
        fulfillment: { method: "pickup", pickupAddressId: "pk_1", pickupName: "Labo" },
        createdBy: "staff_2",
        createdAt: AT,
      },
    ]);
  });

  it("rejouée avec la même clé, n'ajoute qu'une commande", async () => {
    const { event, add } = setup();
    expect(await add.execute(adding())).toBe(await add.execute(adding()));
    expect(event.activeOrders).toHaveLength(1);
  });

  it("une livraison ne demande aucun point au commerce", async () => {
    const { points, add } = setup();
    await add.execute(
      adding({ ...COCKTAIL, fulfillment: { method: "delivery", address: ADDRESS } }),
    );
    expect(points.asked).toEqual([]);
  });

  it("n'écrit rien sur un point inconnu, un événement inconnu ou sans client", async () => {
    const { events, add } = setup();
    const elsewhere = { method: "pickup", pickupAddressId: "absent" } as const;
    await expect(add.execute(adding({ ...COCKTAIL, fulfillment: elsewhere }))).rejects.toThrow(
      EventPickupPointNotFoundError,
    );
    await expect(add.execute(adding(COCKTAIL, "absent"))).rejects.toThrow(EventNotFoundError);
    expect(events.saves).toBe(0);

    const bare = setup({ withCustomer: false });
    await expect(bare.add.execute(adding())).rejects.toThrow(EventCustomerMissingError);
    expect(bare.events.saves).toBe(0);
  });
});

describe("ReviseEventOrderHandler / ArchiveEventOrderHandler", () => {
  it("modifie l'ensemble, puis retire sans effacer", async () => {
    const { event, add, revise, archive } = setup();
    const id = await add.execute(adding());
    const next = { ...COCKTAIL, name: "Dîner", time: null };
    await revise.execute(new ReviseEventOrderCommand("evt_1", id, next, "staff_3"));
    expect(event.activeOrders[0]?.snapshot).toMatchObject({
      name: "Dîner",
      time: null,
      createdBy: "staff_2",
      updatedBy: "staff_3",
    });

    await archive.execute(new ArchiveEventOrderCommand("evt_1", id, "staff_3"));
    expect(event.activeOrders).toEqual([]);
    expect(event.changedOrders).toHaveLength(1);
  });

  it("un bon en vigueur retient la commande, en le nommant", async () => {
    const { events, event, add } = setup();
    const id = await add.execute(adding());
    const { clock, uow } = ambient();
    const live = new KnownLivePurchaseOrders([{ number: "BC-2026-0001", supplierName: "LFC" }]);
    const removal = new ArchiveEventOrderHandler(events, live, supplyOrders(), clock, uow).execute(
      new ArchiveEventOrderCommand("evt_1", id, "staff_3"),
    );
    await expect(removal).rejects.toThrow(EventOrderPurchaseOrderInForceError);
    await expect(removal).rejects.toThrow(/BC-2026-0001 \(LFC\)/u);
    expect(event.activeOrders).toHaveLength(1);
  });

  it("🔴 l'atelier la prépare : ni autre jour ni retrait, mais l'heure change", async () => {
    const { events, event, points, add } = setup();
    event.reschedule(period("2026-12-05", "2026-12-06"), AT);
    const id = await add.execute(adding());
    const open = supplyOrders([{ eventOrderId: id, orderId: "ord_1" }], [linkedOrder()]);
    const { clock, uow } = ambient();
    const revise = new ReviseEventOrderHandler(events, points, open, clock, uow);
    const none = new KnownLivePurchaseOrders();
    const archive = new ArchiveEventOrderHandler(events, none, open, clock, uow);
    const revising = (over: Partial<EventOrderRequest>) =>
      revise.execute(new ReviseEventOrderCommand("evt_1", id, { ...COCKTAIL, ...over }, "staff_3"));

    await expect(revising({ day: "2026-12-06" })).rejects.toThrow(EventSupplyOrderOpenError);
    await expect(
      archive.execute(new ArchiveEventOrderCommand("evt_1", id, "staff_3")),
    ).rejects.toThrow(/LFC-1/u);
    await revising({ time: "19:00" });
    expect(event.activeOrders[0]?.snapshot).toMatchObject({ time: "19:00" });
    expect(event.activeOrders[0]?.day.value).toBe("2026-12-05");
  });

  it("404 sur un événement inconnu", async () => {
    const { revise, archive } = setup();
    await expect(
      revise.execute(new ReviseEventOrderCommand("absent", "o1", COCKTAIL, "staff_3")),
    ).rejects.toThrow(EventNotFoundError);
    await expect(
      archive.execute(new ArchiveEventOrderCommand("absent", "o1", "staff_3")),
    ).rejects.toThrow(EventNotFoundError);
  });
});
