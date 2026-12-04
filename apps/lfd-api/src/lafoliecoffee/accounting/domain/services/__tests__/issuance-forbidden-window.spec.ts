import { localToInstant } from "@lfd/contracts";

import { ModeDatesTimeline } from "../mode-dates-timeline.js";
import { InvoicingCalendar } from "../invoicing-calendar.js";
import { issuanceForbiddenUntil } from "../issuance-forbidden-window.js";

/**
 * La fenêtre des émissions, en dates qui ne sont comparées qu'entre elles :
 * l'instant est donné, aucune horloge n'est lue.
 */
function paris(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`${day} ${time} n'existe pas à Paris`);
  }
  return instant;
}

const MONTHLY = InvoicingCalendar.following(ModeDatesTimeline.defaultOf("monthly"));

describe("issuanceForbiddenUntil — de 20 h la veille à 13 h 45 le jour de la clôture", () => {
  it("permet l'après-midi de la veille, avant 20 h", () => {
    expect(issuanceForbiddenUntil(paris("2027-01-31", "19:59"), [MONTHLY])).toBeNull();
  });

  it("interdit dès 20 h la veille, jusqu'à 13 h 45 le jour de la clôture", () => {
    const until = paris("2027-02-01", "13:45");

    expect(issuanceForbiddenUntil(paris("2027-01-31", "20:00"), [MONTHLY])).toEqual(until);
    expect(issuanceForbiddenUntil(paris("2027-02-01", "00:00"), [MONTHLY])).toEqual(until);
    expect(issuanceForbiddenUntil(paris("2027-02-01", "13:44"), [MONTHLY])).toEqual(until);
  });

  it("rouvre à 13 h 45 le jour de la clôture", () => {
    expect(issuanceForbiddenUntil(paris("2027-02-01", "13:45"), [MONTHLY])).toBeNull();
  });

  it("tient l'heure de Paris au passage à l'heure d'été", () => {
    expect(issuanceForbiddenUntil(paris("2027-03-31", "21:00"), [MONTHLY])).toEqual(
      paris("2027-04-01", "13:45"),
    );
  });

  it("une émission de n'importe quelle entité suffit à interdire", () => {
    expect(issuanceForbiddenUntil(paris("2027-01-31", "22:00"), [MONTHLY, MONTHLY])).toEqual(
      paris("2027-02-01", "13:45"),
    );
  });
});
