import { RecordingRecipients } from "../../../../purchase-order/application/commands/__tests__/purchase-order-doubles.js";
import { AT, day, declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { InvalidEventContactError } from "../../../domain/errors/event-contact-errors.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import { ADDRESS } from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";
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
  const recipients = new RecordingRecipients();
  return {
    recipients,
    events,
    event,
    set: new SetEventContactHandler(events, clock, uow),
    remove: new RemoveEventContactHandler(events, recipients, clock, uow),
  };
}

const DELIVERY = {
  name: "Buffet",
  day: day("2026-12-05"),
  time: null,
  fulfillment: { method: "delivery", address: ADDRESS },
} as const;

describe("les gestes sur le client sans compte", () => {
  it("le note avec son auteur, puis l'efface", async () => {
    const { event, set, remove } = setup();
    await set.execute(new SetEventContactCommand("evt_1", ROY, "staff_2"));
    expect(event.contact).toMatchObject({ contact: ROY, updatedBy: "staff_2", updatedAt: AT });
    await remove.execute(new RemoveEventContactCommand("evt_1"));
    expect(event.contact).toBeNull();
  });

  it("🔴 efface aussi la personne des bons, même sans contact et sur un événement archivé", async () => {
    const { event, recipients, remove } = setup();
    event.archive(AT);
    await remove.execute(new RemoveEventContactCommand("evt_1"));
    expect(recipients.erased).toEqual([{ eventId: "evt_1", at: AT }]);
  });

  it("🔴 efface l'adresse des livraisons, et le rejeu n'y touche plus", async () => {
    const { event, set, remove } = setup();
    await set.execute(new SetEventContactCommand("evt_1", ROY, "staff_2"));
    event.addOrder("o1", DELIVERY, { by: "staff_1", at: AT });
    await remove.execute(new RemoveEventContactCommand("evt_1"));
    const erased = event.activeOrders[0]?.snapshot;
    expect(erased?.fulfillment).toEqual({ method: "delivery", address: null, erasedAt: AT });
    await remove.execute(new RemoveEventContactCommand("evt_1"));
    expect(event.activeOrders[0]?.snapshot).toBe(erased);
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
