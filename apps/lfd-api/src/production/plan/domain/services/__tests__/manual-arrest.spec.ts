import { localToInstant } from "@lfd/contracts";

import type { AttemptTrace, PendingDayState } from "../auto-close-round.js";
import {
  awaitsManualArrest,
  manualCloseStep,
  type ManualCloseStep,
  planFallbackAt,
} from "../manual-arrest.js";

/** Les dates sont le SUJET : comparées entre elles, jamais à l'horloge. */
const EVE = "2026-10-06";
const DAY = "2026-10-07";

function paris(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`heure locale inexistante : ${day} ${time}`);
  }
  return instant;
}

const CLOSES_AT = paris(EVE, "23:00");

describe("planFallbackAt — l'instant du secours", () => {
  it("la veille ou le jour même, à l'heure posée", () => {
    expect(planFallbackAt({ daysBefore: 1, time: "23:45" }, DAY, CLOSES_AT)).toEqual(
      paris(EVE, "23:45"),
    );
    expect(planFallbackAt({ daysBefore: 0, time: "04:00" }, DAY, CLOSES_AT)).toEqual(
      paris(DAY, "04:00"),
    );
  });

  it("l'heure limite repoussée au-delà du secours le repousse à elle, jamais d'un jour", () => {
    expect(planFallbackAt({ daysBefore: 1, time: "22:00" }, DAY, CLOSES_AT)).toEqual(CLOSES_AT);
    const afterMidnight = paris(DAY, "00:30");
    expect(planFallbackAt({ daysBefore: 1, time: "23:59" }, DAY, afterMidnight)).toEqual(
      afterMidnight,
    );
  });

  it("sans heure d'arrêt, pas de secours", () => {
    expect(planFallbackAt({ daysBefore: 0, time: "04:00" }, DAY, null)).toBeNull();
  });

  it("l'heure sautée au passage à l'heure d'été se lit une heure plus tard", () => {
    const closesAt = paris("2027-03-27", "23:00");
    expect(localToInstant("2027-03-28", "02:30")).toBeNull();
    expect(planFallbackAt({ daysBefore: 0, time: "02:30" }, "2027-03-28", closesAt)).toEqual(
      paris("2027-03-28", "03:30"),
    );
  });
});

const FALLBACK_AT = paris(DAY, "04:00");
const OPEN: PendingDayState = {
  isClosedDay: false,
  isPlanClosed: false,
  attempt: null,
  reopenedAt: null,
};
const EMPTY_EVENING: AttemptTrace = { outcome: "empty", attemptedAt: paris(EVE, "23:02") };

describe("awaitsManualArrest — le plan attend-il une personne ?", () => {
  it.each<[string, Date, Partial<PendingDayState>, boolean]>([
    ["avant l'heure", paris(EVE, "22:59"), {}, false],
    ["à l'heure pile", CLOSES_AT, {}, true],
    ["minuit passé, avant le secours", paris(DAY, "03:59"), {}, true],
    ["au secours", FALLBACK_AT, {}, false],
    ["plan arrêté", paris(DAY, "01:00"), { isPlanClosed: true }, false],
    ["jour fermé", paris(DAY, "01:00"), { isClosedDay: true }, false],
  ])("%s → %s", (_case, now, over, expected) => {
    const facts = { ...OPEN, ...over, closesAt: CLOSES_AT, fallbackAt: FALLBACK_AT };
    expect(awaitsManualArrest(facts, now)).toBe(expected);
  });

  it("jamais sans heure limite", () => {
    expect(awaitsManualArrest({ ...OPEN, closesAt: null, fallbackAt: null }, FALLBACK_AT)).toBe(
      false,
    );
  });
});

describe("manualCloseStep — le pas du tour en manuel", () => {
  const night = paris(DAY, "01:00");
  const after = paris(DAY, "04:02");
  it.each<[string, Date, Partial<PendingDayState>, ManualCloseStep]>([
    ["avant l'heure", paris(EVE, "22:00"), {}, "nothing"],
    ["l'heure passée", night, {}, "alert_awaiting"],
    ["l'heure passée, rouvert", night, { reopenedAt: night }, "alert_awaiting"],
    ["l'heure passée, vide avant la bascule", night, { attempt: EMPTY_EVENING }, "alert_awaiting"],
    [
      "l'heure passée, échoué avant la bascule : déjà alerté",
      night,
      { attempt: { outcome: "failed", attemptedAt: paris(EVE, "23:02") } },
      "nothing",
    ],
    ["arrêté", night, { isPlanClosed: true }, "nothing"],
    ["jour fermé, heure passée", night, { isClosedDay: true }, "nothing"],
    ["jour fermé, secours passé", after, { isClosedDay: true }, "nothing"],
    ["le secours a sonné", after, {}, "attempt_fallback"],
    [
      "le secours reprend une tentative vide",
      after,
      { attempt: EMPTY_EVENING },
      "attempt_fallback",
    ],
    [
      "le secours lui-même resté vide ne se retente pas",
      paris(DAY, "04:07"),
      { attempt: { outcome: "empty", attemptedAt: after } },
      "nothing",
    ],
    [
      "le secours ne reprend pas un échec",
      after,
      { attempt: { outcome: "failed", attemptedAt: paris(EVE, "23:02") } },
      "nothing",
    ],
    [
      "une tentative morte se dit",
      after,
      { attempt: { outcome: "pending", attemptedAt: paris(EVE, "23:02") } },
      "alert_stalled",
    ],
    ["rouvert, le secours a sonné", after, { reopenedAt: night }, "alert_reopened"],
    [
      "rouvert après une tentative vide : jamais repris",
      after,
      { reopenedAt: night, attempt: EMPTY_EVENING },
      "alert_reopened",
    ],
  ])("%s", (_case, now, over, expected) => {
    expect(manualCloseStep(CLOSES_AT, FALLBACK_AT, now, { ...OPEN, ...over })).toBe(expected);
  });
});
