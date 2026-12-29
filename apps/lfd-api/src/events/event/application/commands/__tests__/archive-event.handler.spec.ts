import {
  linkedOrder,
  supplyOrders,
} from "../../../../supply-order/application/__tests__/supply-doubles.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import { declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventSupplyOrderOpenError } from "../../../domain/errors/event-order-errors.js";
import { ArchiveEventCommand } from "../archive-event.command.js";
import { ArchiveEventHandler } from "../archive-event.handler.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

function setup(open = supplyOrders()) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  return { events, event, handler: new ArchiveEventHandler(events, open, clock, uow) };
}

describe("ArchiveEventHandler", () => {
  it("archive l'événement sans l'effacer", async () => {
    const { events, event, handler } = setup();
    await handler.execute(new ArchiveEventCommand(event.id));
    expect(events.saved.get(event.id)?.archivedAt).not.toBeNull();
  });

  it("rejoué, garde le premier instant d'archivage", async () => {
    const { events, event, handler } = setup();
    event.archive(event.createdAt);
    await handler.execute(new ArchiveEventCommand(event.id));
    expect(events.saved.get(event.id)?.archivedAt).toEqual(event.createdAt);
  });

  it("404 sur un événement inconnu", async () => {
    const { handler } = setup();
    await expect(handler.execute(new ArchiveEventCommand("absent"))).rejects.toThrow(
      EventNotFoundError,
    );
  });

  it("🔴 une commande que l'atelier prépare encore le retient, en la nommant ; remise ou annulée, non", async () => {
    const link = { eventOrderId: "o1", orderId: "ord_1" };
    const { events, event, handler } = setup(supplyOrders([link], [linkedOrder()]));
    const refused = handler.execute(new ArchiveEventCommand(event.id));
    await expect(refused).rejects.toThrow(EventSupplyOrderOpenError);
    await expect(refused).rejects.toThrow(/LFC-1/u);
    expect(events.saves).toBe(0);

    for (const state of ["done", "cancelled"] as const) {
      const free = setup(supplyOrders([link], [linkedOrder({ state })]));
      await free.handler.execute(new ArchiveEventCommand(free.event.id));
      expect(free.event.archivedAt).not.toBeNull();
    }
  });
});
