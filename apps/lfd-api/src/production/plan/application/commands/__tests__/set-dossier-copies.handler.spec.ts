import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  FixedStaffAuthorDirectory,
  authorsKnownAs,
} from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { InMemoryDossierCopySettings } from "../../__tests__/dossier-copy-settings-doubles.js";
import {
  type DossierCopyCounts,
  DossierCopySettings,
} from "../../../domain/entities/dossier-copy-settings.js";
import { InvalidDossierCopiesError } from "../../../domain/errors/dossier-copy-settings-errors.js";
import { SetDossierCopiesCommand } from "../set-dossier-copies.command.js";
import { SetDossierCopiesHandler } from "../set-dossier-copies.handler.js";

const DEFAULTS: DossierCopyCounts = DossierCopySettings.defaults().copies;
const THREE_NOTES: DossierCopyCounts = { ...DEFAULTS, deliveryNotes: 3 };

/** Réglages › Production › Exemplaires du dossier, ports doublés. */
function subject(posed: DossierCopySettings | null = null) {
  const clock = new FixedClock(new Date());
  const settings = new InMemoryDossierCopySettings(posed);
  const events = new RecordingPublisher();
  const handler = new SetDossierCopiesHandler(
    settings.reader(),
    settings,
    new FixedStaffAuthorDirectory(
      authorsKnownAs({ firstName: "Marie", lastName: "Dupont" }, "staff-1"),
    ),
    events,
    clock,
    new DirectUnitOfWork(),
  );
  return { clock, settings, events, handler };
}

describe("SetDossierCopiesHandler", () => {
  it("pose les nombres, fige l'auteur et journalise l'avant et l'après", async () => {
    const { handler, settings, events, clock } = subject();

    await handler.execute(new SetDossierCopiesCommand(THREE_NOTES, "staff-1"));

    expect(settings.writes).toEqual([
      {
        copies: THREE_NOTES,
        at: clock.now(),
        author: { staffUserId: "staff-1", name: "Marie Dupont" },
      },
    ]);
    expect(events.traced[0]?.journalFact()).toMatchObject({
      type: "production_dossier_copy_settings.updated",
      subjectId: "house",
      payload: { ...THREE_NOTES, previous: DEFAULTS },
    });
  });

  it("reposer les nombres en vigueur n'écrit ni ne journalise rien", async () => {
    const { handler, settings, events } = subject(DossierCopySettings.of(THREE_NOTES));

    await handler.execute(new SetDossierCopiesCommand(THREE_NOTES, "staff-1"));

    expect(settings.writes).toEqual([]);
    expect(events.traced).toEqual([]);
  });

  it("refuse un nombre hors de 1 à 5 sans rien écrire", async () => {
    const { handler, settings } = subject();

    for (const deliveryNotes of [0, 6, 1.5]) {
      await expect(
        handler.execute(new SetDossierCopiesCommand({ ...DEFAULTS, deliveryNotes }, "staff-1")),
      ).rejects.toBeInstanceOf(InvalidDossierCopiesError);
    }
    expect(settings.writes).toEqual([]);
  });

  it("un écran qui n'envoie pas le tableau des retraits garde son nombre en vigueur", async () => {
    const { handler, settings } = subject(DossierCopySettings.of({ ...DEFAULTS, pickupTable: 3 }));
    const { pickupTable: _absent, ...withoutTable } = THREE_NOTES;

    await handler.execute(new SetDossierCopiesCommand(withoutTable, "staff-1"));

    expect(settings.writes[0]?.copies).toEqual({ ...THREE_NOTES, pickupTable: 3 });
  });
});
