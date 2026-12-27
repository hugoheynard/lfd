import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  FixedStaffAuthorDirectory,
  authorsKnownAs,
} from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { CutoffRules } from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";
import type { PlanArrestChoice } from "../../../domain/entities/plan-arrest-setting.js";
import { ManualArrestWithoutCutoffError } from "../../../domain/errors/plan-arrest-setting-errors.js";
import {
  ArrestSetting,
  RecordingArrestSettings,
} from "../../__tests__/plan-arrest-setting-doubles.js";
import { stopRulesOf } from "../../__tests__/settings-doubles.js";
import { SetPlanArrestCommand } from "../set-plan-arrest.command.js";
import { SetPlanArrestHandler } from "../set-plan-arrest.handler.js";

const FALLBACK = { daysBefore: 0, time: "04:00" } as const;
const MANUAL: PlanArrestChoice = { mode: "manual", fallback: FALLBACK };

function subject(setting = new ArrestSetting(), cutoffPosed = true) {
  const clock = new FixedClock(new Date());
  const settings = new RecordingArrestSettings(setting);
  const events = new RecordingPublisher();
  const rules = cutoffPosed ? [{ daysBefore: 1, time: "23:00", graceMinutes: 0 }] : [];
  const handler = new SetPlanArrestHandler(
    setting,
    settings,
    stopRulesOf(new CutoffRules(rules)),
    new FixedStaffAuthorDirectory(
      authorsKnownAs({ firstName: "Marie", lastName: "Dupont" }, "staff-1"),
    ),
    events,
    clock,
    new DirectUnitOfWork(),
  );
  return { clock, settings, events, handler };
}

describe("SetPlanArrestHandler", () => {
  it("pose le mode manuel, fige l'auteur et journalise l'avant et l'après", async () => {
    const { handler, settings, events, clock } = subject();

    await handler.execute(new SetPlanArrestCommand(MANUAL, "staff-1"));

    expect(settings.writes).toEqual([
      { choice: MANUAL, at: clock.now(), author: { staffUserId: "staff-1", name: "Marie Dupont" } },
    ]);
    expect(events.traced[0]?.journalFact()).toMatchObject({
      type: "production_plan_arrest_setting.updated",
      subjectId: "house",
      payload: { arrest: MANUAL, previous: { mode: "automatic" } },
    });
  });

  it("reposer le réglage en vigueur n'écrit ni ne journalise rien", async () => {
    const { handler, settings, events } = subject(ArrestSetting.manual(FALLBACK));

    await handler.execute(new SetPlanArrestCommand(MANUAL, "staff-1"));

    expect(settings.writes).toEqual([]);
    expect(events.traced).toEqual([]);
  });

  it("repasser en automatique oublie le secours, même sans heure limite", async () => {
    const { handler, settings } = subject(ArrestSetting.manual(FALLBACK), false);

    await handler.execute(new SetPlanArrestCommand({ mode: "automatic" }, "staff-1"));

    expect(settings.writes.map((write) => write.choice)).toEqual([{ mode: "automatic" }]);
  });

  it("refuse le mode manuel sans heure limite générale, sans rien écrire", async () => {
    const { handler, settings } = subject(new ArrestSetting(), false);

    await expect(handler.execute(new SetPlanArrestCommand(MANUAL, "staff-1"))).rejects.toThrow(
      ManualArrestWithoutCutoffError,
    );
    expect(settings.writes).toEqual([]);
  });
});
