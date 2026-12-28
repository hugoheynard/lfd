import { EventArchivedError } from "../../errors/event-errors.js";
import { EventOrganizerArchivedError } from "../../errors/event-organizer-errors.js";
import { EventOrganizer } from "../event-organizer.js";
import { AT, declaredEvent, LATER } from "./event-fixtures.js";

const HOTEL = { id: "hotel", name: "Hôtel", isArchived: false };

describe("l'organisateur", () => {
  it("se choisit et se retire ; le rejeu ne change rien", () => {
    const event = declaredEvent();
    event.setOrganizer(null, LATER);
    expect([event.organizer.isChanged, event.updatedAt]).toEqual([false, AT]);
    event.setOrganizer(HOTEL, LATER);
    expect([event.organizer.id, event.organizer.isChanged]).toEqual(["hotel", true]);
    expect(event.updatedAt).toBe(LATER);
    event.setOrganizer(null, LATER);
    expect(event.organizer.id).toBeNull();
  });

  it("🔴 archivé, il ne se choisit plus, mais reste s'il l'était déjà", () => {
    const archived = { ...HOTEL, isArchived: true };
    expect(() => new EventOrganizer(null).choose(archived)).toThrow(EventOrganizerArchivedError);
    const organizer = new EventOrganizer("hotel");
    expect(organizer.choose(archived)).toBe(false);
    expect([organizer.id, organizer.isChanged]).toEqual(["hotel", false]);
  });

  it("ne change plus sur un événement archivé", () => {
    const event = declaredEvent();
    event.archive(AT);
    expect(() => {
      event.setOrganizer(HOTEL, LATER);
    }).toThrow(EventArchivedError);
  });
});
