import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { LivePointageNotFoundError } from "../../../domain/errors/pointage-errors.js";
import type { PointageHoldSetEvent } from "../../../domain/events/pointage.events.js";
import {
  MemoryPointageHold,
  MemoryPointages,
  StepRowsLock,
  type Steps,
} from "../../__tests__/pointage-doubles.js";
import { CountingSettingsLock, MemoryFourEyes } from "../../__tests__/review-settings-doubles.js";
import { RetractPointageCommand } from "../retract-pointage.command.js";
import { RetractPointageHandler } from "../retract-pointage.handler.js";
import { SetPointageHoldCommand } from "../set-pointage-hold.command.js";
import { SetPointageHoldHandler } from "../set-pointage-hold.handler.js";

/** Instants comparés entre eux seulement, jamais au mur. */
const NOW = new Date(1_900_000_000_000);
const BEFORE = new Date(NOW.getTime() - 86_400_000);

describe("RetractPointage — dépointer un bon", () => {
  function harness() {
    const steps: Steps = { log: [] };
    const pointages = new MemoryPointages(steps);
    const events = new RecordingPublisher();
    const handler = new RetractPointageHandler(
      pointages,
      new StepRowsLock(steps),
      events,
      inMemoryIntents(),
      new FixedClock(NOW),
      new DirectUnitOfWork(),
    );
    return { steps, pointages, events, handler };
  }

  it("sous le verrou de la commande : le pointage se retire, par son auteur, avec son fait", async () => {
    const h = harness();
    const live = h.pointages.seed("o1", BEFORE);

    await h.handler.execute(new RetractPointageCommand("o1", "fiche-chef", "k1"));

    expect(h.steps.log).toEqual(["lock:rows:o1", "read:pointages:o1", "retract:o1"]);
    expect(live.retraction).toEqual({ at: NOW, byStaffId: "fiche-chef", cause: "staff" });
    expect(h.events.factTypes()).toEqual(["order_pointage.retracted"]);
  });

  it("sans pointage vivant : 404 nommé, rien n'est journalisé", async () => {
    const h = harness();

    await expect(
      h.handler.execute(new RetractPointageCommand("o1", "fiche-chef", "k1")),
    ).rejects.toThrow(LivePointageNotFoundError);
    expect(h.events.traced).toEqual([]);
  });
});

describe("SetPointageHold — le réglage qui retient la facture", () => {
  function harness() {
    const store = new MemoryPointageHold();
    const events = new RecordingPublisher();
    const handler = new SetPointageHoldHandler(
      store,
      store,
      new MemoryFourEyes(),
      new CountingSettingsLock(),
      new FixedClock(NOW),
      events,
      new DirectUnitOfWork(),
    );
    return { store, events, handler };
  }

  it("allumer repose la mise en service à l'instant du geste, journalisé", async () => {
    const h = harness();
    h.store.hold = { holds: false, enabledFrom: BEFORE };

    await h.handler.execute(new SetPointageHoldCommand(true, "fiche-compta"));

    expect(h.store.writes).toEqual([
      { holds: true, enabledFrom: NOW, updatedAt: NOW, updatedByStaffId: "fiche-compta" },
    ]);
    const fact = (h.events.traced[0] as PointageHoldSetEvent).journalFact();
    expect(fact.payload).toMatchObject({ from: false, to: true, enabledFrom: NOW.toISOString() });
  });

  it("éteindre garde la mise en service d'avant", async () => {
    const h = harness();
    h.store.hold = { holds: true, enabledFrom: BEFORE };

    await h.handler.execute(new SetPointageHoldCommand(false, "fiche-compta"));

    expect(h.store.hold).toEqual({ holds: false, enabledFrom: BEFORE });
  });

  it("le même état ne s'écrit ni ne se trace", async () => {
    const h = harness();
    h.store.hold = { holds: true, enabledFrom: BEFORE };

    await h.handler.execute(new SetPointageHoldCommand(true, "fiche-compta"));

    expect(h.store.writes).toEqual([]);
    expect(h.events.traced).toEqual([]);
  });

  it("ligne absente, allumé : la ligne se pose, de « rien » à « allumé »", async () => {
    const h = harness();

    await h.handler.execute(new SetPointageHoldCommand(true, "fiche-compta"));

    const fact = (h.events.traced[0] as PointageHoldSetEvent).journalFact();
    expect(fact.payload).toMatchObject({ from: null, to: true });
  });
});
