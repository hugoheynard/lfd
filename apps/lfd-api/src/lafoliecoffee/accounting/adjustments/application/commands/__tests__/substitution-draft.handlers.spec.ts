import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  DraftChangedConcurrentlyError,
  DraftOnEngagedOrderError,
  DraftWithoutHandedOverNoteError,
} from "../../../domain/errors/draft-errors.js";
import {
  ListedEngagements,
  ListedNoteVersions,
  MemoryDrafts,
} from "../../__tests__/draft-doubles.js";
import { AbandonSubstitutionDraftCommand } from "../abandon-substitution-draft.command.js";
import { AbandonSubstitutionDraftHandler } from "../abandon-substitution-draft.handler.js";
import { SaveSubstitutionDraftCommand } from "../save-substitution-draft.command.js";
import { SaveSubstitutionDraftHandler } from "../save-substitution-draft.handler.js";

/**
 * Enregistrer et abandonner le brouillon d'« Un article remplacé »
 * (`plan-prix-du-remplacement.md`, § 6.4 et § 6.9, point 5).
 */

const NOW = new Date(1_900_000_000_000);
const FIRST = { lines: [{ replaced: { sku: "CRO" } }] };
const SECOND = {
  lines: [{ replaced: { sku: "CRO", quantity: 2 } }],
  pricing: "as_ordered" as const,
};

function harness() {
  const drafts = new MemoryDrafts();
  const notes = new ListedNoteVersions();
  notes.versions.set("ord_1", 2);
  const engagements = new ListedEngagements();
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const saver = new SaveSubstitutionDraftHandler(
    drafts,
    notes,
    engagements,
    new FixedIdGenerator("draft"),
    clock,
    uow,
  );
  const abandoner = new AbandonSubstitutionDraftHandler(drafts, clock, uow);
  return {
    drafts,
    notes,
    engagements,
    save: (revision: number, payload: object, by = "fiche-a") =>
      saver.execute(new SaveSubstitutionDraftCommand("ord_1", by, revision, payload)),
    abandon: () => abandoner.execute(new AbandonSubstitutionDraftCommand("ord_1", "fiche-a")),
    only: () => [...drafts.rows.values()],
  };
}

describe("SaveSubstitutionDraftHandler — enregistrer", () => {
  it("🔴 rien de lu, aucun brouillon : l'ouvre à la révision 1 sur la version du bon", async () => {
    const h = harness();

    const saved = await h.save(0, FIRST);

    expect(saved.revision).toBe(1);
    expect(h.only()).toEqual([
      expect.objectContaining({
        id: saved.id,
        orderId: "ord_1",
        gesture: "substitution",
        payload: FIRST,
        noteContentVersion: 2,
        revision: 1,
        status: "open",
        updatedByStaffId: "fiche-a",
        updatedAt: NOW,
      }),
    ]);
  });

  it("🔴 une saisie différente sur la dernière révision : révision 2, même brouillon", async () => {
    const h = harness();
    const first = await h.save(0, FIRST);

    const second = await h.save(1, SECOND, "fiche-b");

    expect(second).toEqual({ id: first.id, revision: 2 });
    expect(h.only()).toEqual([
      expect.objectContaining({ payload: SECOND, revision: 2, updatedByStaffId: "fiche-b" }),
    ]);
  });

  it("🔴 un rejeu égal est accepté sans écrire, et rend la révision", async () => {
    const h = harness();
    const first = await h.save(0, FIRST);
    const writes = h.drafts.writes;

    expect(await h.save(0, FIRST)).toEqual({ id: first.id, revision: 1 });
    expect(h.drafts.writes).toBe(writes);
  });

  it("🔴 deux postes : la saisie différente sur une révision dépassée est refusée", async () => {
    const h = harness();
    await h.save(0, FIRST);
    await h.save(1, SECOND, "fiche-b");

    await expect(h.save(1, { lines: [] })).rejects.toThrow(DraftChangedConcurrentlyError);
    expect(h.only()[0]?.payload).toEqual(SECOND);
  });

  it("une révision lue sur un brouillon qui n'est plus ouvert : refusée", async () => {
    const h = harness();
    await h.save(0, FIRST);
    await h.abandon();

    await expect(h.save(1, SECOND)).rejects.toThrow(DraftChangedConcurrentlyError);
  });

  it("une commande sans bon remis : refusée, rien n'est ouvert", async () => {
    const h = harness();
    h.notes.versions.clear();

    await expect(h.save(0, FIRST)).rejects.toThrow(DraftWithoutHandedOverNoteError);
    expect(h.only()).toEqual([]);
  });

  it("une commande engagée : refusée", async () => {
    const h = harness();
    h.engagements.engaged.add("ord_1");

    await expect(h.save(0, FIRST)).rejects.toThrow(DraftOnEngagedOrderError);
  });
});

describe("AbandonSubstitutionDraftHandler — abandonner", () => {
  it("🔴 passe le brouillon ouvert en abandonné ; deux fois ne fait rien de plus", async () => {
    const h = harness();
    await h.save(0, FIRST);

    await h.abandon();
    const writes = h.drafts.writes;
    await h.abandon();

    expect(h.only()).toEqual([expect.objectContaining({ status: "abandoned" })]);
    expect(h.drafts.writes).toBe(writes);
  });

  it("abandonné, un nouvel enregistrement rouvre un brouillon neuf", async () => {
    const h = harness();
    await h.save(0, FIRST);
    await h.abandon();

    const reopened = await h.save(0, SECOND);

    expect(reopened.revision).toBe(1);
    expect(h.only().map((row) => row.status)).toEqual(["abandoned", "open"]);
  });
});
