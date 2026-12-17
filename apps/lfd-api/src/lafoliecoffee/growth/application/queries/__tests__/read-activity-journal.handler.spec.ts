import type { ActivityPageView, ActivityQuery } from "@lfd/backoffice-contracts";

import { StaffAuthorReferences } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { ActivityJournalReader } from "../../../domain/ports/activity-journal.reader.js";
import type { CompanyWall, JournalBounds } from "../../../domain/company-wall.js";
import { CompanyWalls } from "../../../domain/ports/company-walls.js";
import { ReadActivityJournalHandler } from "../read-activity-journal.handler.js";
import { ReadActivityJournalQuery } from "../read-activity-journal.query.js";

/** Le journal qui note ce qu'on lui a demandé. */
class RecordingJournalReader extends ActivityJournalReader {
  readonly calls: {
    query: ActivityQuery;
    actorIds: readonly string[] | null;
    bounds: JournalBounds;
  }[] = [];

  page(
    query: ActivityQuery,
    actorIds: readonly string[] | null,
    bounds: JournalBounds,
  ): Promise<ActivityPageView> {
    this.calls.push({ query, actorIds, bounds });
    return Promise.resolve({ events: [], nextBefore: null, total: 0, page: 1, asOf: null });
  }
}

/** Un annuaire où `auth0|ancien`, `auth0|actuel` et `staff_1` sont une même personne. */
class ScriptedReferences extends StaffAuthorReferences {
  readonly asked: string[] = [];

  referencesOf(reference: string): Promise<readonly string[]> {
    this.asked.push(reference);
    return Promise.resolve([reference, "staff_1", "auth0|actuel", "auth0|ancien"]);
  }
}

/** Marie gère Les Arcs ; personne d'autre ne gère rien. */
class ScriptedWalls extends CompanyWalls {
  of(staffUserId: string): Promise<CompanyWall> {
    return Promise.resolve({ visibleCompanyIds: staffUserId === "marie" ? ["arcs"] : [] });
  }
}

const walls = new ScriptedWalls();

describe("ReadActivityJournalHandler", () => {
  it("borne la lecture aux sociétés de la personne qui lit, pas de l'acteur filtré", async () => {
    const journal = new RecordingJournalReader();
    const handler = new ReadActivityJournalHandler(journal, new ScriptedReferences(), walls);

    await handler.execute(new ReadActivityJournalQuery({ limit: 20, actorId: "marie" }, "paul"));
    await handler.execute(new ReadActivityJournalQuery({ limit: 20 }, "marie"));

    expect(journal.calls.map((call) => call.bounds)).toEqual([
      { visibleCompanyIds: [] },
      { visibleCompanyIds: ["arcs"] },
    ]);
  });

  it("élargit le filtre par acteur à toutes les références de la personne", async () => {
    const journal = new RecordingJournalReader();
    const references = new ScriptedReferences();
    const handler = new ReadActivityJournalHandler(journal, references, walls);

    await handler.execute(new ReadActivityJournalQuery({ limit: 20, actorId: "staff_1" }, "paul"));

    expect(references.asked).toEqual(["staff_1"]);
    expect(journal.calls[0]?.actorIds).toEqual([
      "staff_1",
      "staff_1",
      "auth0|actuel",
      "auth0|ancien",
    ]);
  });

  it("ne consulte pas l'annuaire sans filtre par acteur", async () => {
    const journal = new RecordingJournalReader();
    const references = new ScriptedReferences();

    await new ReadActivityJournalHandler(journal, references, walls).execute(
      new ReadActivityJournalQuery({ limit: 20 }, "paul"),
    );

    expect(references.asked).toEqual([]);
    expect(journal.calls[0]?.actorIds).toBeNull();
  });
});
