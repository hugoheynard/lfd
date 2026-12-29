import {
  linkedOrder,
  supplyOrders,
} from "../../../../supply-order/application/__tests__/supply-doubles.js";
import { KnownSuppliers } from "../../../../supplier/application/__tests__/known-suppliers.js";
import type { EventSupplierState } from "../../../../supplier/domain/entities/event-supplier.js";
import { EventSupplierNotFoundError } from "../../../../supplier/domain/errors/event-supplier-errors.js";
import { EventOrganizerArchivedError } from "../../../domain/errors/event-organizer-errors.js";
import {
  EventArchivedError,
  EventNotFoundError,
  EventPeriodReversedError,
  InvalidEventNameError,
} from "../../../domain/errors/event-errors.js";
import { AT, declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventSupplyOrderOpenError } from "../../../domain/errors/event-order-errors.js";
import { ReviseEventCommand } from "../revise-event.command.js";
import { ReviseEventHandler } from "../revise-event.handler.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

const HOTEL: EventSupplierState = {
  id: "hotel",
  name: "Hôtel",
  kind: "external",
  account: null,
  createdBy: "staff_1",
  createdAt: AT,
  updatedBy: "staff_1",
  updatedAt: AT,
  archivedAt: null,
};
const FORMER = { ...HOTEL, id: "ancien", name: "Ancien", archivedAt: AT };

const organizedBy = (organizerId: string | null, eventId = "evt_1") =>
  new ReviseEventCommand(eventId, null, null, null, null, organizerId);

function setup(start?: string, end?: string, open = supplyOrders()) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent(undefined, start, end);
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  return {
    events,
    event,
    handler: new ReviseEventHandler(events, new KnownSuppliers([HOTEL, FORMER]), open, clock, uow),
  };
}

describe("ReviseEventHandler", () => {
  it("renomme seulement quand la date n'est pas donnée", async () => {
    const { events, event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, "Mariage", null, null));
    expect(events.saved.get(event.id)?.name.value).toBe("Mariage");
    expect(events.saved.get(event.id)?.period.start.value).toBe("2026-12-05");
  });

  it("déplace seulement quand le nom n'est pas donné", async () => {
    const { events, event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, null, "2026-12-06", null));
    expect(events.saved.get(event.id)?.period.start.value).toBe("2026-12-06");
    expect(events.saved.get(event.id)?.name.value).toBe("Salon du chocolat");
  });

  it("un nom refusé ne laisse pas passer la date", async () => {
    const { events, event, handler } = setup();
    await expect(
      handler.execute(new ReviseEventCommand(event.id, " ", "2026-12-06", null)),
    ).rejects.toThrow(InvalidEventNameError);
    expect(events.saves).toBe(0);
  });

  it("404 sur un événement inconnu", async () => {
    const { handler } = setup();
    await expect(
      handler.execute(new ReviseEventCommand("absent", "X", null, null)),
    ).rejects.toThrow(EventNotFoundError);
  });

  it("409 sur un événement archivé", async () => {
    const { event, handler } = setup();
    event.archive(event.createdAt);
    await expect(
      handler.execute(new ReviseEventCommand(event.id, "X", null, null)),
    ).rejects.toThrow(EventArchivedError);
  });

  it("le premier jour changé seul déplace l'événement sans changer sa durée", async () => {
    const { event, handler } = setup("2026-12-05", "2026-12-07");
    await handler.execute(new ReviseEventCommand(event.id, null, "2026-12-12", null));
    expect(event.period.end.value).toBe("2026-12-14");
  });

  it("le dernier jour changé seul allonge l'événement", async () => {
    const { event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, null, null, "2026-12-06"));
    expect([event.period.start.value, event.period.end.value]).toEqual([
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("refuse un dernier jour avant le premier, sans rien écrire", async () => {
    const { events, event, handler } = setup();
    await expect(
      handler.execute(new ReviseEventCommand(event.id, "Mariage", null, "2026-12-01")),
    ).rejects.toThrow(EventPeriodReversedError);
    expect(events.saves).toBe(0);
  });

  it("choisit l'organisateur, le retire, et ne le touche pas quand il n'est pas donné", async () => {
    const { event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, "Mariage", null, null));
    expect(event.organizer.isChanged).toBe(false);
    await handler.execute(organizedBy("hotel"));
    expect(event.organizer).toMatchObject({ id: "hotel", isChanged: true });
    await handler.execute(new ReviseEventCommand(event.id, "Gala", null, null));
    expect(event.organizer.id).toBe("hotel");
    await handler.execute(organizedBy(null));
    expect(event.organizer.id).toBeNull();
  });

  it("refuse un organisateur inconnu ou archivé, et un événement archivé", async () => {
    const { events, event, handler } = setup();
    await expect(handler.execute(organizedBy("absent"))).rejects.toThrow(
      EventSupplierNotFoundError,
    );
    await expect(handler.execute(organizedBy("ancien"))).rejects.toThrow(
      EventOrganizerArchivedError,
    );
    event.archive(AT);
    await expect(handler.execute(organizedBy("hotel"))).rejects.toThrow(EventArchivedError);
    expect([events.saves, event.organizer.id]).toEqual([0, null]);
  });

  it("pose le type sans toucher au nom ni aux jours", async () => {
    const { event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, null, null, null, "internal"));
    expect(event.purpose.kind).toBe("internal");
    expect(event.isRescheduled).toBe(false);
  });

  it("🔴 l'atelier prépare une commande : pas de déplacement, mais un nom ou un jour de plus passent", async () => {
    const open = supplyOrders([{ eventOrderId: "o1", orderId: "ord_1" }], [linkedOrder()]);
    const { events, event, handler } = setup(undefined, undefined, open);
    const refused = handler.execute(new ReviseEventCommand(event.id, null, "2026-12-06", null));
    await expect(refused).rejects.toThrow(EventSupplyOrderOpenError);
    await expect(refused).rejects.toThrow(/LFC-1/u);
    expect(events.saves).toBe(0);

    await handler.execute(new ReviseEventCommand(event.id, "Mariage", null, "2026-12-06"));
    expect([event.name.value, event.period.end.value]).toEqual(["Mariage", "2026-12-06"]);
  });
});
