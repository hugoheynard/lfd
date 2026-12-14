import type { SubstitutionPricing, SubstitutionSeenView } from "@lfd/contracts";

import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  ProposalAlreadyPendingError,
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../../domain/errors/proposal-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import { SubstitutionExecutor } from "../../gestures/substitution.executor.js";
import { AUTHOR, NOW, proposalScene } from "../../__tests__/proposal-doubles.js";
import {
  ScriptedSubstitutionDesk,
  SUBSTITUTION_SEEN,
} from "../../__tests__/substitution-desk-double.js";
import { ProposeSubstitutionCommand } from "../propose-substitution.command.js";
import { ProposeSubstitutionHandler } from "../propose-substitution.handler.js";
import {
  DraftChangedConcurrentlyError,
  DraftNotOpenError,
  DraftOfAnotherGestureError,
} from "../../../domain/errors/draft-errors.js";
import type { AdjustmentDraftState } from "../../../domain/entities/adjustment-draft.js";

/**
 * « Un article remplacé » — proposer (`le-pointage-et-les-rattrapages.md`,
 * partie 7) : l'aperçu refait côté serveur par le guichet des bons de
 * livraison, `seen` comparé, une proposition vivante par commande, rien
 * d'écrit sur la commande.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

const LINE = {
  replaced: { sku: "CRO", quantity: 2 },
  replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" as const },
};

/** Une deuxième ligne, au même taux. */
const SECOND = {
  replaced: { sku: "RAI", quantity: 4 },
  replacement: { sku: "CHO", quantity: 4, saleUnit: "piece" as const },
};

const ARTICLES = { lines: [LINE] };

function harness() {
  const scene = proposalScene();
  const desk = new ScriptedSubstitutionDesk();
  const executors = new AdjustmentGestureExecutors([
    new ObservedCancellationExecutor(scene.closure),
    new SubstitutionExecutor(desk),
  ]);
  const handler = new ProposeSubstitutionHandler(
    executors,
    scene.proposals,
    new Numbers(),
    scene.proposalBell,
    scene.outcomesFor(executors),
    scene.proposalDrafts,
    scene.events,
    scene.intents,
    scene.ids,
    scene.clock,
    scene.uow,
  );
  let key = 0;
  const propose = (
    overrides: Partial<{
      articles: { readonly lines: readonly (typeof LINE)[] };
      seen: SubstitutionSeenView;
      pricing: SubstitutionPricing;
      reasonCode: "substitution_not_declared" | "other";
      reason: string;
      draft: { readonly id: string; readonly revision: number };
    }> = {},
  ) => {
    key += 1;
    return handler
      .execute(
        new ProposeSubstitutionCommand(
          "ord_1",
          AUTHOR,
          `intent-${String(key)}`,
          { lines: [...(overrides.articles ?? ARTICLES).lines] },
          overrides.pricing ?? "as_ordered",
          overrides.reasonCode ?? "substitution_not_declared",
          overrides.reason ?? "plus de croissants",
          overrides.seen ?? SUBSTITUTION_SEEN,
          overrides.draft ?? null,
        ),
      )
      .then((outcome) => outcome.id);
  };
  return { ...scene, desk, handler, propose };
}

describe("ProposeSubstitutionHandler — proposer", () => {
  it("🔴 écrit une proposition en attente, sans rien remplacer, et le dit au journal", async () => {
    const h = harness();

    const id = await h.propose();

    expect(h.desk.requests).toEqual([]);
    expect(h.desk.previews).toEqual([
      { orderId: "ord_1", articles: ARTICLES, pricing: "as_ordered" },
    ]);
    expect(h.proposals.rows.get(id)).toMatchObject({
      orderId: "ord_1",
      status: "pending",
      reasonCode: "substitution_not_declared",
      reasonText: "plus de croissants",
      proposedByStaffId: AUTHOR,
      proposedAt: NOW,
      act: {
        gesture: "substitution",
        payload: { ...ARTICLES, pricing: "as_ordered" },
        seen: SUBSTITUTION_SEEN,
      },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.proposed"]);
  });

  it("🔴 deux lignes : le guichet les juge ensemble, la proposition les range toutes", async () => {
    const h = harness();

    const id = await h.propose({ articles: { lines: [LINE, SECOND] } });

    expect(h.desk.previews).toEqual([
      { orderId: "ord_1", articles: { lines: [LINE, SECOND] }, pricing: "as_ordered" },
    ]);
    expect(h.proposals.rows.get(id)?.act.payload).toEqual({
      lines: [LINE, SECOND],
      pricing: "as_ordered",
    });
  });

  it("dit le refus du guichet tel quel, sans rien écrire", async () => {
    const h = harness();
    h.desk.answer = {
      kind: "refused",
      code: "delivery_notes.substitution.vat_rate_differs",
      message: "Pas le même taux.",
    };

    await expect(h.propose()).rejects.toThrow(ProposalPreviewRefusedError);
    expect(h.proposals.rows.size).toBe(0);
  });

  it("refuse un `seen` qui n'est plus celui de l'aperçu : le plafond compte", async () => {
    const h = harness();

    await expect(h.propose({ seen: { ...SUBSTITUTION_SEEN, ceilingCents: 199 } })).rejects.toThrow(
      ProposalSeenChangedError,
    );
    expect(h.proposals.rows.size).toBe(0);
  });

  it("refuse un `seen` vu à un autre prix que celui proposé", async () => {
    const h = harness();

    await expect(
      h.propose({ pricing: "replacement", seen: { ...SUBSTITUTION_SEEN, pricing: "replacement" } }),
    ).rejects.toThrow(ProposalSeenChangedError);
    expect(h.desk.previews).toEqual([
      { orderId: "ord_1", articles: ARTICLES, pricing: "replacement" },
    ]);
    expect(h.proposals.rows.size).toBe(0);
  });

  it("refuse « Autre » sans explication, avant l'aperçu", async () => {
    const h = harness();

    await expect(h.propose({ reasonCode: "other", reason: " " })).rejects.toThrow(
      AdjustmentReasonInvalidError,
    );
    expect(h.desk.previews).toEqual([]);
  });

  it("une seule proposition vivante par commande", async () => {
    const h = harness();
    await h.propose();

    await expect(h.propose()).rejects.toThrow(ProposalAlreadyPendingError);
  });
});

/** Un brouillon ouvert de la commande, à la révision `revision`. */
function openDraft(orderId = "ord_1", revision = 2): AdjustmentDraftState {
  return {
    id: "draft_1",
    orderId,
    gesture: "substitution",
    payload: {},
    noteContentVersion: 1,
    revision,
    updatedByStaffId: AUTHOR,
    updatedAt: NOW,
    status: "open",
    proposalId: null,
  };
}

describe("ProposeSubstitutionHandler — le brouillon d'où vient la saisie (§ 6.9, point 7)", () => {
  it("🔴 proposé sur la dernière révision : le brouillon passe « proposé » avec la proposition", async () => {
    const h = harness();
    h.drafts.put(openDraft());

    const id = await h.propose({ draft: { id: "draft_1", revision: 2 } });

    expect(h.drafts.rows.get("draft_1")).toMatchObject({
      status: "proposed",
      proposalId: id,
      updatedByStaffId: AUTHOR,
    });
  });

  it("🔴 une révision dépassée refuse la proposition", async () => {
    const h = harness();
    h.drafts.put(openDraft("ord_1", 3));

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftChangedConcurrentlyError,
    );
    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });

  it("un brouillon d'une autre commande, ou introuvable, refuse", async () => {
    const h = harness();
    h.drafts.put(openDraft("ord_2"));

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftNotOpenError,
    );
    await expect(harness().propose({ draft: { id: "inconnu", revision: 1 } })).rejects.toThrow(
      DraftNotOpenError,
    );
  });

  it("🔴 le brouillon d'un autre geste refuse, et reste ouvert", async () => {
    const h = harness();
    h.drafts.put({ ...openDraft(), gesture: "delivered_correction" });

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftOfAnotherGestureError,
    );
    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });

  it("sans brouillon, aucun n'est touché", async () => {
    const h = harness();
    h.drafts.put(openDraft());

    await h.propose();

    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });
});
