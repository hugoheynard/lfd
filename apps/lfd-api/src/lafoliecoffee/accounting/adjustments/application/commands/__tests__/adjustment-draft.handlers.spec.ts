import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import type { AdjustmentDraftGesture } from "../../../domain/entities/adjustment-draft.js";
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
import type { AdjustmentDraftPayloads } from "../../drafts/adjustment-draft-form.js";
import { AdjustmentDraftForms } from "../../drafts/adjustment-draft-forms.js";
import { DeliveredCorrectionDraftForm } from "../../drafts/delivered-correction-draft.form.js";
import { SubstitutionDraftForm } from "../../drafts/substitution-draft.form.js";
import { SupplementDraftForm } from "../../drafts/supplement-draft.form.js";
import { DeliveredReviewDraftForm } from "../../drafts/delivered-review-draft.form.js";
import { AbandonAdjustmentDraftCommand } from "../abandon-adjustment-draft.command.js";
import { AbandonAdjustmentDraftHandler } from "../abandon-adjustment-draft.handler.js";
import { SaveAdjustmentDraftCommand } from "../save-adjustment-draft.command.js";
import { SaveAdjustmentDraftHandler } from "../save-adjustment-draft.handler.js";

/**
 * Enregistrer et abandonner le brouillon d'un geste à articles, par les
 * commandes communes, pour les trois formes : le remplacement, le livré
 * corrigé, le complément.
 */

const NOW = new Date(1_900_000_000_000);

/** Deux saisies différentes d'un même geste. */
interface Inputs<G extends AdjustmentDraftGesture> {
  readonly first: AdjustmentDraftPayloads[G];
  readonly second: AdjustmentDraftPayloads[G];
}

const SUBSTITUTION: Inputs<"substitution"> = {
  first: { lines: [{ replaced: { sku: "CRO" } }] },
  second: { lines: [{ replaced: { sku: "CRO", quantity: 2 } }], pricing: "as_ordered" },
};
const CORRECTION: Inputs<"delivered_correction"> = {
  first: { changes: [{ sku: "CRO", quantity: 3 }] },
  second: { changes: [{ sku: "CRO", quantity: null }], reasonCode: "shortfall_not_declared" },
};
const SUPPLEMENT: Inputs<"supplement"> = {
  first: { lines: [{ sku: "CRO" }] },
  second: { lines: [{ sku: "CRO", quantity: 2 }, {}], reasonCode: "surplus_not_declared" },
};

function harness() {
  const drafts = new MemoryDrafts();
  const notes = new ListedNoteVersions();
  notes.versions.set("ord_1", 2);
  const engagements = new ListedEngagements();
  const clock = new FixedClock(NOW);
  const uow = new DirectUnitOfWork();
  const forms = new AdjustmentDraftForms([
    new SubstitutionDraftForm(),
    new DeliveredCorrectionDraftForm(),
    new SupplementDraftForm(),
    new DeliveredReviewDraftForm(),
  ]);
  const saver = new SaveAdjustmentDraftHandler(
    drafts,
    forms,
    notes,
    engagements,
    new FixedIdGenerator("draft"),
    clock,
    uow,
  );
  const abandoner = new AbandonAdjustmentDraftHandler(drafts, clock, uow);
  return {
    drafts,
    notes,
    engagements,
    save: <G extends AdjustmentDraftGesture>(
      gesture: G,
      revision: number,
      payload: AdjustmentDraftPayloads[G],
      by = "fiche-a",
    ) => saver.execute(new SaveAdjustmentDraftCommand(gesture, "ord_1", by, revision, payload)),
    abandon: (gesture: AdjustmentDraftGesture) =>
      abandoner.execute(new AbandonAdjustmentDraftCommand(gesture, "ord_1", "fiche-a")),
    only: () => [...drafts.rows.values()],
  };
}

type Harness = ReturnType<typeof harness>;

/** Les mêmes règles pour chaque geste : seule la saisie change. */
function describeGesture<G extends AdjustmentDraftGesture>(gesture: G, inputs: Inputs<G>): void {
  const { first, second } = inputs;
  const save = (h: Harness, revision: number, payload: AdjustmentDraftPayloads[G], by?: string) =>
    h.save(gesture, revision, payload, by);

  describe(`SaveAdjustmentDraftHandler — ${gesture}`, () => {
    it("🔴 rien de lu, aucun brouillon : l'ouvre à la révision 1, au geste, sur la version du bon", async () => {
      const h = harness();

      const saved = await save(h, 0, first);

      expect(saved.revision).toBe(1);
      expect(h.only()).toEqual([
        expect.objectContaining({
          id: saved.id,
          orderId: "ord_1",
          gesture,
          payload: first,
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
      const opened = await save(h, 0, first);

      const revised = await save(h, 1, second, "fiche-b");

      expect(revised).toEqual({ id: opened.id, revision: 2 });
      expect(h.only()).toEqual([
        expect.objectContaining({ payload: second, revision: 2, updatedByStaffId: "fiche-b" }),
      ]);
    });

    it("🔴 un rejeu égal est accepté sans écrire, et rend la révision", async () => {
      const h = harness();
      const opened = await save(h, 0, first);
      const writes = h.drafts.writes;

      expect(await save(h, 0, first)).toEqual({ id: opened.id, revision: 1 });
      expect(h.drafts.writes).toBe(writes);
    });

    it("🔴 deux postes : la saisie différente sur une révision dépassée est refusée", async () => {
      const h = harness();
      await save(h, 0, first);
      await save(h, 1, second, "fiche-b");

      await expect(save(h, 1, first)).rejects.toThrow(DraftChangedConcurrentlyError);
      expect(h.only()[0]?.payload).toEqual(second);
    });

    it("une révision lue sur un brouillon qui n'est plus ouvert : refusée", async () => {
      const h = harness();
      await save(h, 0, first);
      await h.abandon(gesture);

      await expect(save(h, 1, second)).rejects.toThrow(DraftChangedConcurrentlyError);
    });

    it("une commande sans bon remis : refusée, rien n'est ouvert", async () => {
      const h = harness();
      h.notes.versions.clear();

      await expect(save(h, 0, first)).rejects.toThrow(DraftWithoutHandedOverNoteError);
      expect(h.only()).toEqual([]);
    });

    it("une commande engagée : refusée, rien n'est ouvert", async () => {
      const h = harness();
      h.engagements.engaged.add("ord_1");

      await expect(save(h, 0, first)).rejects.toThrow(DraftOnEngagedOrderError);
      expect(h.only()).toEqual([]);
    });
  });

  describe(`AbandonAdjustmentDraftHandler — ${gesture}`, () => {
    it("🔴 passe le brouillon ouvert en abandonné ; deux fois ne fait rien de plus", async () => {
      const h = harness();
      await save(h, 0, first);

      await h.abandon(gesture);
      const writes = h.drafts.writes;
      await h.abandon(gesture);

      expect(h.only()).toEqual([expect.objectContaining({ status: "abandoned" })]);
      expect(h.drafts.writes).toBe(writes);
    });

    it("abandonné, un nouvel enregistrement rouvre un brouillon neuf", async () => {
      const h = harness();
      await save(h, 0, first);
      await h.abandon(gesture);

      const reopened = await save(h, 0, second);

      expect(reopened.revision).toBe(1);
      expect(h.only().map((row) => row.status)).toEqual(["abandoned", "open"]);
    });
  });
}

describeGesture("substitution", SUBSTITUTION);
describeGesture("delivered_correction", CORRECTION);
describeGesture("supplement", SUPPLEMENT);

describe("un brouillon par commande ET par geste", () => {
  it("🔴 les trois gestes ouvrent chacun le leur, chacun à la révision 1", async () => {
    const h = harness();

    await h.save("substitution", 0, SUBSTITUTION.first);
    await h.save("delivered_correction", 0, CORRECTION.first);
    await h.save("supplement", 0, SUPPLEMENT.first);

    expect(
      h.only().map(({ gesture, revision, status }) => ({ gesture, revision, status })),
    ).toEqual([
      { gesture: "substitution", revision: 1, status: "open" },
      { gesture: "delivered_correction", revision: 1, status: "open" },
      { gesture: "supplement", revision: 1, status: "open" },
    ]);
  });

  it("🔴 abandonner un geste laisse les brouillons des autres ouverts", async () => {
    const h = harness();
    await h.save("substitution", 0, SUBSTITUTION.first);
    await h.save("supplement", 0, SUPPLEMENT.first);

    await h.abandon("supplement");

    expect(h.only().map(({ gesture, status }) => [gesture, status])).toEqual([
      ["substitution", "open"],
      ["supplement", "abandoned"],
    ]);
  });

  it("le champ vidé de la correction reste `null` dans le document rangé", async () => {
    const h = harness();

    await h.save("delivered_correction", 0, { changes: [{ sku: "CRO", quantity: null }] });

    expect(h.only()[0]?.payload).toEqual({ changes: [{ sku: "CRO", quantity: null }] });
  });
});
