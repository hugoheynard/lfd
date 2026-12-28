import { EventArchivedError } from "../../errors/event-errors.js";
import { agreedTerms } from "../../value-objects/__tests__/order-terms-fixtures.js";
import { EventName } from "../../value-objects/event-name.js";
import { EventPurpose } from "../../value-objects/event-purpose.js";
import { Event } from "../event.js";
import { AT, declaredEvent, LATER } from "./event-fixtures.js";

/** L'événement relu de la base, ses termes déjà posés. */
function reloaded(): Event {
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
    contact: null,
    orders: [],
    purpose: EventPurpose.unknown,
    organizerId: null,
  });
}

describe("Event.setOrderTerms", () => {
  it("un événement neuf n'a pas de termes", () => {
    expect(declaredEvent().orderTerms).toBeNull();
  });

  it("pose les termes, leur auteur et l'instant", () => {
    const event = declaredEvent();
    const terms = agreedTerms();
    event.setOrderTerms(terms, "staff_2", LATER);
    expect(event.orderTerms).toEqual({ terms, updatedBy: "staff_2", updatedAt: LATER });
    expect(event.updatedAt).toBe(LATER);
  });

  it("remplace l'ensemble", () => {
    const event = reloaded();
    const next = agreedTerms({ settlement: "link" });
    event.setOrderTerms(next, "staff_2", LATER);
    expect(event.orderTerms?.terms).toBe(next);
    expect(event.newOrderTerms?.terms).toBe(next);
  });

  it("un renommage ne donne pas à réécrire les termes relus", () => {
    const event = reloaded();
    event.rename(EventName.of("Mariage"), LATER);
    expect(event.orderTerms).not.toBeNull();
    expect(event.newOrderTerms).toBeNull();
  });

  it("refuse sur un événement archivé, sans toucher aux termes", () => {
    const event = declaredEvent();
    event.archive(AT);
    expect(() => event.setOrderTerms(agreedTerms(), "staff_1", LATER)).toThrow(EventArchivedError);
    expect(event.orderTerms).toBeNull();
  });
});
