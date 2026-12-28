import { InvalidEventSlugError } from "../../errors/event-errors.js";
import { eventNumber } from "../event-number.js";
import { eventSlug, proposedSlugs } from "../event-slug.js";

const NUMBER = "EV-2026-0042";

describe("l'adresse d'un événement", () => {
  it.each([
    ["Soirée Années 80 !", null, "soiree-annees-80", "soiree-annees-80-ev-2026-0042"],
    ["L'Été", "2026-07-14", "l-ete-2026-07-14", "l-ete-ev-2026-0042"],
    ["🎉🎉", "2026-07-14", "ev-2026-0042", "ev-2026-0042"],
  ])("propose, pour « %s »", (title, day, wished, unique) => {
    expect(proposedSlugs(title, NUMBER, day)).toEqual([wished, unique]);
  });

  it("propose toujours une adresse valide, même coupée au milieu d'un mot", () => {
    for (const slug of proposedSlugs(
      `${"a".repeat(59)} b ${"c".repeat(90)}`,
      NUMBER,
      "2026-07-14",
    )) {
      expect(eventSlug(slug)).toBe(slug);
    }
  });

  it.each(["", "Été", "a b", "-a", "a-", "A", "a".repeat(81)])("refuse « %s »", (raw) => {
    expect(() => eventSlug(raw)).toThrow(InvalidEventSlugError);
  });
});

it("le numéro garde quatre chiffres au moins, et déborde sans se couper", () => {
  expect(eventNumber(2026, 42)).toBe(NUMBER);
  expect(eventNumber(2026, 12345)).toBe("EV-2026-12345");
});
