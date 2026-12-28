import { AT, declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { InvalidEventContactError } from "../../../domain/errors/event-contact-errors.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import { RemoveEventContactCommand } from "../remove-event-contact.command.js";
import { RemoveEventContactHandler } from "../remove-event-contact.handler.js";
import { SetEventContactCommand } from "../set-event-contact.command.js";
import { SetEventContactHandler } from "../set-event-contact.handler.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

const ROY = { name: "Mme Roy", phone: null, email: null };

function setup() {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  events.saved.set(event.id, event);
  const { clock, uow } = ambient();
  return {
    events,
    event,
    set: new SetEventContactHandler(events, clock, uow),
    remove: new RemoveEventContactHandler(events, clock, uow),
  };
}

describe("les gestes sur le client sans compte", () => {
  it("le note avec son auteur, puis l'efface", async () => {
    const { event, set, remove } = setup();
    await set.execute(new SetEventContactCommand("evt_1", ROY, "staff_2"));
    expect(event.contact).toMatchObject({ contact: ROY, updatedBy: "staff_2", updatedAt: AT });
    await remove.execute(new RemoveEventContactCommand("evt_1"));
    expect(event.contact).toBeNull();
  });

  it("n'écrit rien sur un contact mal formé ou un événement inconnu", async () => {
    const { events, set, remove } = setup();
    await expect(
      set.execute(new SetEventContactCommand("evt_1", { ...ROY, name: "" }, "staff_2")),
    ).rejects.toThrow(InvalidEventContactError);
    await expect(set.execute(new SetEventContactCommand("absent", ROY, "staff_2"))).rejects.toThrow(
      EventNotFoundError,
    );
    await expect(remove.execute(new RemoveEventContactCommand("absent"))).rejects.toThrow(
      EventNotFoundError,
    );
    expect(events.saves).toBe(0);
  });
});
