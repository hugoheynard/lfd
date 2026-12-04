import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedStopwatch } from "../../../../../../platform/metrics/__tests__/metrics-doubles.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  V1ConversionCalendarUnreachableError,
  V1ConversionClosedError,
  V1ConversionForbiddenWindowError,
  V1ConversionNoCleanDryRunError,
  V1ConversionRacedError,
  V1ConversionTooLargeError,
  V1ConversionUnprovenError,
} from "../../domain/v1-conversion-errors.js";
import { V1_CONVERSION_MAX_PIECES } from "../../domain/v1-conversion-run.js";
import { ApplyV1ConversionCommand } from "../commands/apply-v1-conversion.command.js";
import { ApplyV1ConversionHandler } from "../commands/apply-v1-conversion.handler.js";
import { OpenV1ConversionCommand } from "../commands/open-v1-conversion.command.js";
import { OpenV1ConversionHandler } from "../commands/open-v1-conversion.handler.js";
import { RunV1ConversionDryRunHandler } from "../commands/run-v1-conversion-dry-run.handler.js";
import {
  InMemoryV1ConversionRuns,
  provenPiece,
  RecordingConverter,
  ScriptedIssuanceCalendar,
  ScriptedProver,
  unprovenPiece,
} from "./v1-conversion-doubles.js";

/** Une scène : la ligne d'état, la preuve, l'écrivain, le calendrier, le journal. */
function scene() {
  const clock = new FixedClock(new Date(0));
  const uow = new DirectUnitOfWork();
  const intents = inMemoryIntents();
  const runs = new InMemoryV1ConversionRuns();
  const prover = new ScriptedProver([provenPiece("FA-1"), provenPiece("FA-2")]);
  const converter = new RecordingConverter();
  const calendar = new ScriptedIssuanceCalendar();
  const events = new RecordingPublisher();
  const opener = new OpenV1ConversionHandler(runs, events, clock, uow, intents);
  const dryRun = new RunV1ConversionDryRunHandler(prover, runs, new FixedStopwatch(7), clock, uow);
  const apply = new ApplyV1ConversionHandler(
    runs,
    prover,
    converter,
    calendar,
    events,
    clock,
    uow,
    intents,
  );
  let keys = 0;
  const key = (): string => `cle-${String((keys += 1))}`;
  return {
    runs,
    prover,
    converter,
    calendar,
    events,
    open: () => opener.execute(new OpenV1ConversionCommand("fiche-hugo", key())),
    dryRun: () => dryRun.execute(),
    convert: (intent = key()) => apply.execute(new ApplyV1ConversionCommand("fiche-hugo", intent)),
  };
}

describe("ouvrir la conversion", () => {
  it("ouvre, et inscrit le fait d'ouverture", async () => {
    const s = scene();

    await s.open();

    expect(s.runs.current()?.openedUntil).not.toBeNull();
    expect(s.events.factTypes()).toEqual(["invoice.v1_conversion_opened"]);
  });
});

describe("l'essai à sec", () => {
  it("garde le rapport, sa durée, et pose clean et pieces lui-même", async () => {
    const s = scene();

    await s.dryRun();

    expect(s.runs.current()?.dryRun).toMatchObject({ clean: true, pieces: 2, durationMs: 7 });
    expect(s.converter.converted).toEqual([]);
  });

  it("refuse au-delà du plafond, sans rien écrire", async () => {
    const s = scene();
    s.prover.pieces = Array.from({ length: V1_CONVERSION_MAX_PIECES + 1 }, (_, index) =>
      provenPiece(`FA-${String(index)}`),
    );

    await expect(s.dryRun()).rejects.toThrow(V1ConversionTooLargeError);
    expect(s.runs.saves).toBe(0);
  });
});

describe("la conversion — les refus, dans l'ordre", () => {
  it("fermée : 409 nommé", async () => {
    await expect(scene().convert()).rejects.toThrow(V1ConversionClosedError);
  });

  it("le commerce ne répond pas : refusée", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();
    s.calendar.answer = "down";

    await expect(s.convert()).rejects.toThrow(V1ConversionCalendarUnreachableError);
    expect(s.converter.converted).toEqual([]);
  });

  it("une émission en cours : refusée", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();
    s.calendar.answer = new Date(3_600_000);

    await expect(s.convert()).rejects.toThrow(V1ConversionForbiddenWindowError);
  });

  it("sans essai depuis l'ouverture : refusée", async () => {
    const s = scene();
    await s.dryRun();
    await s.open();

    await expect(s.convert()).rejects.toThrow(V1ConversionNoCleanDryRunError);
  });
});

describe("la conversion — tout ou rien", () => {
  it("convertit toutes les pièces et publie un fait par pièce", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();

    await s.convert();

    expect(s.converter.converted).toEqual(["FA-1", "FA-2"]);
    expect(s.events.factTypes()).toEqual([
      "invoice.v1_conversion_opened",
      "invoice.body_converted",
      "invoice.body_converted",
    ]);
  });

  it("une pièce devenue non prouvée : rien converti, et l'essai effacé", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();
    s.prover.pieces = [provenPiece("FA-1"), unprovenPiece("FA-2")];

    await expect(s.convert()).rejects.toThrow(V1ConversionUnprovenError);
    expect(s.converter.converted).toEqual([]);
    expect(s.runs.current()?.dryRun?.clean).toBe(false);
  });

  it("une pièce convertie entre-temps : la course annule tout, sans fait", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();
    s.converter.raceOn = "FA-2";

    await expect(s.convert()).rejects.toThrow(V1ConversionRacedError);
    expect(s.events.factTypes()).toEqual(["invoice.v1_conversion_opened"]);
  });

  it("rejouée avec la même clé, ne convertit pas deux fois", async () => {
    const s = scene();
    await s.open();
    await s.dryRun();

    await s.convert("cle-unique");
    await s.convert("cle-unique");

    expect(s.converter.converted).toEqual(["FA-1", "FA-2"]);
  });
});
