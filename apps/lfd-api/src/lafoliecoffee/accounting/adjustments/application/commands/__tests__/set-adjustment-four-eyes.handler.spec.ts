import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { ReviewSafeguardsBothOffError } from "../../../domain/errors/review-safeguard-errors.js";
import { MemoryPointageHold } from "../../__tests__/pointage-doubles.js";
import { CountingSettingsLock, MemoryFourEyes } from "../../__tests__/review-settings-doubles.js";
import { SetAdjustmentFourEyesCommand } from "../set-adjustment-four-eyes.command.js";
import { SetAdjustmentFourEyesHandler } from "../set-adjustment-four-eyes.handler.js";
import { SetPointageHoldCommand } from "../set-pointage-hold.command.js";
import { SetPointageHoldHandler } from "../set-pointage-hold.handler.js";

/**
 * « Validation à quatre yeux » et « Le pointage retient la facture » : deux
 * réglages qui ne s'éteignent jamais ensemble, dans un ordre comme dans
 * l'autre, chacun lu sous le même verrou (`le-pointage-et-les-rattrapages.md`).
 */

/** Instants comparés entre eux seulement, jamais au mur. */
const NOW = new Date(1_900_000_000_000);
const BEFORE = new Date(NOW.getTime() - 86_400_000);
const STAFF = "fiche-compta";

function harness() {
  const fourEyes = new MemoryFourEyes();
  const hold = new MemoryPointageHold();
  const lock = new CountingSettingsLock();
  const events = new RecordingPublisher();
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const setFourEyes = new SetAdjustmentFourEyesHandler(
    fourEyes,
    fourEyes,
    hold,
    lock,
    clock,
    events,
    uow,
  );
  const setHold = new SetPointageHoldHandler(hold, hold, fourEyes, lock, clock, events, uow);
  return { fourEyes, hold, lock, events, setFourEyes, setHold };
}

describe("SetAdjustmentFourEyes — le réglage de la validation à deux", () => {
  it("éteindre, le pointage retenant la facture : écrit, journalisé, sous le verrou", async () => {
    const h = harness();
    h.hold.hold = { holds: true, enabledFrom: BEFORE };

    await h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(false, STAFF));

    expect(h.fourEyes.writes).toEqual([
      { enabled: false, changedAt: NOW, changedByStaffId: STAFF },
    ]);
    expect(h.lock.held).toBe(1);
    expect(h.events.traced[0]?.journalFact()).toMatchObject({
      type: "accounting_settings.four_eyes_set",
      payload: { from: null, to: false },
    });
  });

  it("ligne absente vaut allumée : rallumer n'écrit ni ne trace rien", async () => {
    const h = harness();

    await h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(true, STAFF));

    expect(h.fourEyes.writes).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("rallumer après l'avoir éteinte se trace de « éteinte » à « allumée »", async () => {
    const h = harness();
    h.fourEyes.setting = { enabled: false };

    await h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(true, STAFF));

    expect(h.fourEyes.setting).toEqual({ enabled: true });
    expect(h.events.traced[0]?.journalFact().payload).toMatchObject({ from: false, to: true });
  });
});

describe("Les deux réglages ne s'éteignent pas ensemble", () => {
  it("éteindre la validation à deux est refusé tant que le pointage ne retient pas la facture", async () => {
    const h = harness();
    h.hold.hold = { holds: false, enabledFrom: BEFORE };

    const refusal = h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(false, STAFF));

    await expect(refusal).rejects.toThrow(ReviewSafeguardsBothOffError);
    await expect(refusal).rejects.toThrow(
      "Le pointage ne retient pas la facture : sans validation à deux, une correction partirait en facture sans qu'une autre personne l'ait vue. Allumez d'abord le pointage.",
    );
    expect(h.fourEyes.writes).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("le pointage absent ne retient rien : éteindre la validation à deux est refusé aussi", async () => {
    const h = harness();

    await expect(
      h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(false, STAFF)),
    ).rejects.toThrow(ReviewSafeguardsBothOffError);
  });

  it("éteindre le pointage est refusé tant que la validation à deux est éteinte", async () => {
    const h = harness();
    h.hold.hold = { holds: true, enabledFrom: BEFORE };
    h.fourEyes.setting = { enabled: false };

    await expect(h.setHold.execute(new SetPointageHoldCommand(false, STAFF))).rejects.toThrow(
      ReviewSafeguardsBothOffError,
    );

    expect(h.hold.writes).toEqual([]);
    expect(h.lock.held).toBe(1);
  });

  it("dans l'ordre : éteindre la validation à deux, puis le pointage — le second est refusé", async () => {
    const h = harness();
    h.hold.hold = { holds: true, enabledFrom: BEFORE };

    await h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(false, STAFF));
    await expect(h.setHold.execute(new SetPointageHoldCommand(false, STAFF))).rejects.toThrow(
      ReviewSafeguardsBothOffError,
    );

    expect(h.hold.hold).toEqual({ holds: true, enabledFrom: BEFORE });
  });

  it("dans l'autre ordre : éteindre le pointage, puis la validation à deux — la seconde est refusée", async () => {
    const h = harness();
    h.hold.hold = { holds: true, enabledFrom: BEFORE };

    await h.setHold.execute(new SetPointageHoldCommand(false, STAFF));
    await expect(
      h.setFourEyes.execute(new SetAdjustmentFourEyesCommand(false, STAFF)),
    ).rejects.toThrow(ReviewSafeguardsBothOffError);

    expect(h.fourEyes.setting).toBeNull();
  });
});
