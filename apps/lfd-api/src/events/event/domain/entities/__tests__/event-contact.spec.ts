import {
  EventContactForInternalError,
  EventInternalWithContactError,
  EventQuoteForContactError,
} from "../../errors/event-contact-errors.js";
import { EventArchivedError } from "../../errors/event-errors.js";
import { EventCustomerMissingError } from "../../errors/event-order-errors.js";
import { EventQuoteLinkedError } from "../../errors/event-purpose-errors.js";
import { ADDRESS, agreedTerms } from "../../value-objects/__tests__/order-terms-fixtures.js";
import { EventContact } from "../../value-objects/event-contact.js";
import { EventPurpose } from "../../value-objects/event-purpose.js";
import { Event } from "../event.js";
import { AT, day, declaredEvent, LATER } from "./event-fixtures.js";

const CONTACT = EventContact.of({ name: "Mme Roy", phone: null, email: null });
const QUOTE = { id: "q_1", number: "DV-1", companyId: "c_1" };
const ORDER = {
  name: "Buffet",
  day: day("2026-12-05"),
  time: null,
  fulfillment: { method: "delivery", address: ADDRESS },
} as const;

/** Relu avec les deux : une version antérieure de l'API a posé des termes à côté du contact. */
function reloadedWithBoth(): Event {
  const source = declaredEvent();
  return Event.rehydrate({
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
    contact: { contact: CONTACT, updatedBy: "staff_1", updatedAt: AT },
    orders: [],
    purpose: EventPurpose.unknown,
    organizerId: null,
  });
}

describe("Event, le client sans compte", () => {
  it("se note avec son auteur, et suffit pour ajouter une commande", () => {
    const event = declaredEvent();
    expect(() => event.addOrder("o1", ORDER, { by: "staff_1", at: AT })).toThrow(
      EventCustomerMissingError,
    );
    event.setContact(CONTACT, "staff_2", LATER);
    event.addOrder("o1", ORDER, { by: "staff_1", at: LATER });
    expect(event.newContact).toEqual({ contact: CONTACT, updatedBy: "staff_2", updatedAt: LATER });
    expect(event.hasDroppedOrderTerms).toBe(false);
    expect(event.activeOrders).toHaveLength(1);
  });

  it("🔴 poser l'un retire l'autre, dans les deux sens", () => {
    const event = declaredEvent();
    event.setOrderTerms(agreedTerms(), "staff_1", AT);
    event.setContact(CONTACT, "staff_1", LATER);
    expect([event.orderTerms, event.hasDroppedOrderTerms]).toEqual([null, true]);
    event.setOrderTerms(agreedTerms(), "staff_1", LATER);
    expect([event.contact, event.hasDroppedContact]).toEqual([null, true]);
  });

  it("se retire en gardant les commandes ; le rejeu ne change rien", () => {
    const event = declaredEvent();
    event.removeContact(LATER);
    expect([event.hasDroppedContact, event.updatedAt]).toEqual([false, AT]);
    event.setContact(CONTACT, "staff_1", AT);
    event.addOrder("o1", ORDER, { by: "staff_1", at: AT });
    event.removeContact(LATER);
    expect(event.hasDroppedContact).toBe(true);
    expect(event.activeOrders).toHaveLength(1);
  });

  it("refuse avec un devis rattaché, sur un interne, et sur un archivé", () => {
    const quoted = declaredEvent();
    quoted.setOrderTerms(agreedTerms(), "staff_1", AT);
    quoted.linkQuote(QUOTE, AT);
    expect(() => quoted.setContact(CONTACT, "staff_1", LATER)).toThrow(EventQuoteLinkedError);
    expect(quoted.orderTerms).not.toBeNull();

    const internal = declaredEvent();
    internal.setKind("internal", AT);
    expect(() => internal.setContact(CONTACT, "staff_1", LATER)).toThrow(
      EventContactForInternalError,
    );

    const archived = declaredEvent();
    archived.archive(AT);
    expect(() => archived.setContact(CONTACT, "staff_1", LATER)).toThrow(EventArchivedError);
  });

  it("avec un contact, ni interne ni devis", () => {
    const event = declaredEvent();
    event.setContact(CONTACT, "staff_1", AT);
    expect(() => event.setKind("internal", LATER)).toThrow(EventInternalWithContactError);
    expect(() => event.linkQuote(QUOTE, LATER)).toThrow(EventQuoteForContactError);
    expect(event.isPurposeChanged).toBe(false);
    event.setKind("customer", LATER);
    expect(event.purpose.kind).toBe("customer");
  });

  it("s'efface même d'un événement archivé : une donnée personnelle doit pouvoir partir", () => {
    const event = declaredEvent();
    event.setContact(CONTACT, "staff_1", AT);
    event.archive(AT);
    event.removeContact(LATER);
    expect(event.hasDroppedContact).toBe(true);
  });

  it("relu avec les deux, il les garde et n'écrit rien ; le prochain geste tranche", () => {
    const untouched = reloadedWithBoth();
    expect([untouched.orderTerms, untouched.contact]).not.toContain(null);
    expect([untouched.newOrderTerms, untouched.newContact]).toEqual([null, null]);

    const kept = reloadedWithBoth();
    kept.setOrderTerms(agreedTerms(), "staff_1", LATER);
    expect(kept.hasDroppedContact).toBe(true);
    const noted = reloadedWithBoth();
    noted.setContact(CONTACT, "staff_1", LATER);
    expect(noted.hasDroppedOrderTerms).toBe(true);
    const removed = reloadedWithBoth();
    removed.removeContact(LATER);
    expect([removed.hasDroppedContact, removed.hasDroppedOrderTerms]).toEqual([true, false]);
  });
});
