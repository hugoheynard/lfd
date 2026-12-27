import {
  EventArchivedError,
  EventNotFoundError,
  EventPeriodReversedError,
  InvalidEventNameError,
} from "../../../domain/errors/event-errors.js";
import { declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { ReviseEventCommand } from "../revise-event.command.js";
import { ReviseEventHandler } from "../revise-event.handler.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

function setup(start?: string, end?: string) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent(undefined, start, end);
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  return { events, event, handler: new ReviseEventHandler(events, clock, uow) };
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

  it("pose le type sans toucher au nom ni aux jours", async () => {
    const { event, handler } = setup();
    await handler.execute(new ReviseEventCommand(event.id, null, null, null, "internal"));
    expect(event.purpose.kind).toBe("internal");
    expect(event.isRescheduled).toBe(false);
  });
});
