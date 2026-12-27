import { localToInstant } from "@lfd/contracts";

import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CutoffRules } from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";
import { FixedStatus } from "../../../../day/application/__tests__/day-status-doubles.js";
import { ArrestSetting } from "../../__tests__/plan-arrest-setting-doubles.js";
import { ClosedDaysTable, SettingsReader, stopRulesOf } from "../../__tests__/settings-doubles.js";
import { ManualPlanAwaitingArrestReader } from "../manual-plan-awaiting-arrest.reader.js";

/** Les dates sont comparées à une horloge fixée. */
const EVE = "2026-10-06";
const DAY = "2026-10-07";

function paris(day: string, time: string): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new TypeError(`heure locale inexistante : ${day} ${time}`);
  }
  return instant;
}

function reader(now: Date, over: { arrest?: ArrestSetting; closed?: boolean } = {}) {
  const trace: string[] = [];
  const closedDays = new ClosedDaysTable();
  const awaiting = new ManualPlanAwaitingArrestReader(
    over.arrest ?? ArrestSetting.manual({ daysBefore: 0, time: "04:00" }),
    stopRulesOf(new CutoffRules([{ daysBefore: 1, time: "21:00", graceMinutes: 0 }])),
    new SettingsReader(closedDays),
    new FixedStatus(over.closed ?? false, trace),
    new FixedClock(now),
  );
  return { awaiting, closedDays, trace };
}

describe("ce plan attend-il un arrêt à la main ?", () => {
  it.each([
    // Avant l'heure, personne ne pose la question ; pendant le rattrapage, si.
    ["avant l'heure d'arrêt", paris(EVE, "20:59"), true],
    ["après l'heure", paris(EVE, "21:00"), true],
    ["minuit passé", paris(DAY, "02:00"), true],
    ["le secours a sonné", paris(DAY, "04:00"), false],
    ["l'après-midi", paris(DAY, "15:00"), false],
  ])("%s → %s", async (_case, now, expected) => {
    expect(await reader(now).awaiting.awaitsManualArrest(DAY)).toBe(expected);
  });

  it("non sans heure limite : il n'y a pas de secours", async () => {
    const awaiting = new ManualPlanAwaitingArrestReader(
      ArrestSetting.manual({ daysBefore: 0, time: "04:00" }),
      stopRulesOf(new CutoffRules([])),
      new SettingsReader(new ClosedDaysTable()),
      new FixedStatus(false, []),
      new FixedClock(paris(EVE, "22:00")),
    );
    expect(await awaiting.awaitsManualArrest(DAY)).toBe(false);
  });

  it("non quand le plan est arrêté, ou un jour fermé", async () => {
    const night = paris(DAY, "02:00");
    const shut = reader(night);
    shut.closedDays.days.set(DAY, "s-1");

    expect(await reader(night, { closed: true }).awaiting.awaitsManualArrest(DAY)).toBe(false);
    expect(await shut.awaiting.awaitsManualArrest(DAY)).toBe(false);
  });

  it("jamais en automatique, sans rien lire d'autre que le mode", async () => {
    const { awaiting, trace } = reader(paris(DAY, "02:00"), { arrest: new ArrestSetting() });

    expect(await awaiting.awaitsManualArrest(DAY)).toBe(false);
    expect(trace).toEqual([]);
  });
});
