import { ADDRESS, agreedTerms } from "../../value-objects/__tests__/order-terms-fixtures.js";
import { EventContact } from "../../value-objects/event-contact.js";
import { Event } from "../event.js";
import { AT, day, declaredEvent, LATER, period } from "./event-fixtures.js";
import { lineRequest, lineSources } from "./event-lines-fixtures.js";

const GESTURE = { by: "staff_1", at: AT };
const DELIVERY = {
  name: "Buffet",
  day: day("2026-12-05"),
  time: "17:30",
  fulfillment: { method: "delivery", address: ADDRESS },
} as const;
const PICKUP = {
  ...DELIVERY,
  fulfillment: { method: "pickup", pickupAddressId: "pk_1", pickupName: "Labo" },
} as const;
const ERASED = { method: "delivery", address: null, erasedAt: LATER };

/** Chez Mme Roy : une livraison, une livraison retirée, un retrait. */
function prepared(): Event {
  const event = declaredEvent();
  event.setContact(EventContact.of({ name: "Mme Roy", phone: null, email: null }), "staff_1", AT);
  event.addOrder("live", DELIVERY, GESTURE);
  event.addOrder("retired", DELIVERY, GESTURE);
  event.archiveOrder("retired", GESTURE, []);
  event.addOrder("pickup", PICKUP, GESTURE);
  return event;
}

function fulfillmentOf(event: Event, id: string) {
  return event.changedOrders.find((order) => order.id === id)?.snapshot.fulfillment;
}

describe("l'adresse effacée avec le client sans compte", () => {
  it("🔴 part de toutes les livraisons, retirées comprises, même sur un événement archivé", () => {
    const event = prepared();
    event.archive(AT);
    event.removeContact(LATER);
    expect(fulfillmentOf(event, "live")).toEqual(ERASED);
    expect(fulfillmentOf(event, "retired")).toEqual(ERASED);
    expect(fulfillmentOf(event, "pickup")).toMatchObject({ method: "pickup" });
  });

  it("un client enregistré qui le remplace garde celle des commandes en vigueur", () => {
    const event = prepared();
    event.setOrderTerms(agreedTerms(), "staff_1", LATER);
    expect(fulfillmentOf(event, "live")).toMatchObject({ address: ADDRESS });
    expect(fulfillmentOf(event, "retired")).toEqual(ERASED);
  });

  it("🔴 effacé alors qu'un client enregistré est aussi là, il laisse l'adresse en vigueur", () => {
    const source = prepared();
    const event = Event.rehydrate({
      id: source.id,
      name: source.name,
      period: source.period,
      applications: source.applications,
      archivedAt: null,
      createdBy: source.createdBy,
      createdAt: AT,
      updatedAt: AT,
      sheets: [],
      orderTerms: { terms: agreedTerms(), updatedBy: "staff_1", updatedAt: AT },
      contact: source.contact,
      orders: source.changedOrders.map(({ snapshot }) => ({
        ...snapshot,
        linesRevision: 0,
        lines: [],
      })),
      purpose: source.purpose,
      organizerId: null,
    });
    event.removeContact(LATER);
    event.removeContact(LATER);
    expect(event.hasDroppedContact).toBe(true);
    expect(event.activeOrders.find(({ id }) => id === "live")?.snapshot.fulfillment).toEqual({
      method: "delivery",
      address: ADDRESS,
    });
    expect(event.changedOrders.map(({ id }) => id)).toEqual(["retired"]);
    expect(fulfillmentOf(event, "retired")).toEqual(ERASED);
  });

  it("un changement de règlement, sans client remplacé, n'efface rien", () => {
    const event = declaredEvent();
    event.setOrderTerms(agreedTerms(), "staff_1", AT);
    event.addOrder("retired", DELIVERY, GESTURE);
    event.archiveOrder("retired", GESTURE, []);
    event.setOrderTerms(agreedTerms(), "staff_1", LATER);
    expect(fulfillmentOf(event, "retired")).toMatchObject({ address: ADDRESS });
  });

  it("laisse la commande vivre : lignes, déplacement, retrait ; l'auteur ne change pas", () => {
    const event = prepared();
    event.removeContact(LATER);
    const lines = [lineRequest()];
    event.setOrderLines("live", { expectedRevision: 0, lines, sources: lineSources() }, GESTURE);
    event.reschedule(period("2026-12-06"), LATER);
    expect(event.orderToSupply("live").snapshot).toMatchObject({
      fulfillment: ERASED,
      updatedAt: AT,
    });
    event.archiveOrder("live", GESTURE, []);
    expect(fulfillmentOf(event, "live")).toEqual(ERASED);
  });

  it("une adresse ressaisie remplace l'effacement, et s'efface à son tour au rejeu", () => {
    const event = prepared();
    event.removeContact(AT);
    event.reviseOrder("live", DELIVERY, GESTURE);
    expect(fulfillmentOf(event, "live")).toEqual({ method: "delivery", address: ADDRESS });
    event.removeContact(LATER);
    expect(fulfillmentOf(event, "live")).toEqual(ERASED);
  });
});
