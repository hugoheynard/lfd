import type { DeliveredReviewInputPayload, DeliveredReviewSeenView } from "@lfd/contracts";

import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  ProposalAlreadyPendingError,
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../../domain/errors/proposal-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredReviewExecutor } from "../../gestures/delivered-review.executor.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import {
  REVIEW_SEEN,
  ScriptedDeliveredReviewDesk,
} from "../../__tests__/delivered-review-desk-double.js";
import { openDraftState } from "../../__tests__/draft-doubles.js";
import { AUTHOR, proposalScene } from "../../__tests__/proposal-doubles.js";
import { DraftChangedConcurrentlyError } from "../../../domain/errors/draft-errors.js";
import { ProposeDeliveredReviewCommand } from "../propose-delivered-review.command.js";
import { ProposeDeliveredReviewHandler } from "../propose-delivered-review.handler.js";

/**
 * « Revoir le bon remis » — proposer ou appliquer (`plan-revoir-le-bon-remis.md`,
 * §§ 2.6 à 2.8) : l'aperçu refait par le guichet des bons de livraison,
 * `seen` comparé, une proposition vivante par commande ; le motif commun et
 * les motifs propres jugés ; appliquée, la trace et le journal gardent les
 * motifs propres.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

/** 8 croissants partis, 2 remplacés par 2 pains (motif propre), 1 brioche en plus. */
const REVIEW: DeliveredReviewInputPayload = {
  corrections: [{ sku: "CRO", delivered: 8, reason: null }],
  replacements: [
    {
      replacedSku: "CRO",
      replacedQuantity: 2,
      replacementSku: "PAI",
      replacementQuantity: 2,
      replacementSaleUnit: "piece",
      originalKept: false,
      pricing: null,
      reason: { code: "substitution_not_declared", text: "plus de croissants" },
    },
  ],
  extras: [{ sku: "BRI", quantity: 1, saleUnit: "piece", reason: null }],
  replacementPricing: "replacement",
};

function harness(fourEyes = true) {
  const scene = proposalScene();
  if (!fourEyes) {
    scene.fourEyes.setting = { enabled: false };
  }
  const desk = new ScriptedDeliveredReviewDesk();
  const executors = new AdjustmentGestureExecutors([
    new ObservedCancellationExecutor(scene.closure),
    new DeliveredReviewExecutor(desk),
  ]);
  const handler = new ProposeDeliveredReviewHandler(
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
      review: DeliveredReviewInputPayload;
      seen: DeliveredReviewSeenView;
      reasonCode: "shortfall_not_declared" | "other";
      reason: string;
      takenOverDrafts: readonly { id: string; revision: number }[];
    }> = {},
  ) => {
    key += 1;
    return handler.execute(
      new ProposeDeliveredReviewCommand(
        "ord_1",
        AUTHOR,
        `intent-${String(key)}`,
        overrides.review ?? REVIEW,
        overrides.reasonCode ?? "shortfall_not_declared",
        overrides.reason ?? "",
        overrides.seen ?? REVIEW_SEEN,
        null,
        overrides.takenOverDrafts ?? [],
      ),
    );
  };
  return { ...scene, desk, propose };
}

describe("ProposeDeliveredReviewHandler — proposer", () => {
  it("🔴 validation à quatre yeux allumée : UNE proposition en attente, rien d'écrit sur la commande", async () => {
    const h = harness();

    const outcome = await h.propose();

    expect(outcome.applied).toBe(false);
    expect(h.desk.requests).toEqual([]);
    expect(h.desk.previews[0]?.review).toEqual({
      corrections: [{ sku: "CRO", delivered: 8 }],
      replacements: [
        {
          replaced: { sku: "CRO", quantity: 2 },
          originalKept: false,
          pricing: null,
          replacement: { sku: "PAI", quantity: 2, saleUnit: "piece" },
        },
      ],
      extras: [{ sku: "BRI", quantity: 1, saleUnit: "piece" }],
      replacementPricing: "replacement",
    });
    expect(h.proposals.rows.get(outcome.id)).toMatchObject({
      status: "pending",
      reasonCode: "shortfall_not_declared",
      act: { gesture: "delivered_review", payload: REVIEW, seen: REVIEW_SEEN },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.proposed"]);
  });

  it("🔴 éteinte : appliquée par son auteur ; la trace et le journal gardent le motif propre de la ligne", async () => {
    const h = harness(false);

    const outcome = await h.propose();

    expect(outcome.applied).toBe(true);
    expect(h.desk.requests[0]).toMatchObject({
      reasonCode: "shortfall_not_declared",
      reason: "Manque non déclaré au départ",
    });
    const lineReasons = [
      {
        part: "replacement",
        sku: "CRO",
        reasonCode: "substitution_not_declared",
        reason: "Article remplacé non saisi — plus de croissants",
      },
    ];
    expect(h.ledger.recorded[0]?.lineReasons).toEqual(lineReasons);
    expect(h.ledger.recorded[0]?.gesture).toBe("delivered_review");
    const approved = h.events.traced
      .map((event) => event.journalFact())
      .find((fact) => fact.type === "accounting_adjustment_proposal.approved");
    expect(approved?.payload).toMatchObject({ lineReasons });
  });

  it("sans motif propre, le fait de la validation n'a pas de `lineReasons`", async () => {
    const h = harness(false);
    const plain = {
      ...REVIEW,
      replacements: REVIEW.replacements.map((line) => ({ ...line, reason: null })),
    };

    await h.propose({ review: plain });

    expect(h.ledger.recorded[0]?.lineReasons).toEqual([]);
    const approved = h.events.traced
      .map((event) => event.journalFact())
      .find((fact) => fact.type === "accounting_adjustment_proposal.approved");
    expect(approved?.payload).not.toHaveProperty("lineReasons");
  });

  it("🔴 un article d'origine laissé au client : le guichet le reçoit, et le fait de la validation le nomme", async () => {
    const h = harness(false);
    const kept = {
      ...REVIEW,
      replacements: REVIEW.replacements.map((line) => ({ ...line, originalKept: true })),
    };

    await h.propose({ review: kept });

    expect(h.desk.requests[0]?.review.replacements[0]?.originalKept).toBe(true);
    const approved = h.events.traced
      .map((event) => event.journalFact())
      .find((fact) => fact.type === "accounting_adjustment_proposal.approved");
    expect(approved?.payload).toMatchObject({
      keptOriginals: [
        { replacedSku: "CRO", replacedQuantity: 2, replacementSku: "PAI", replacementQuantity: 2 },
      ],
    });
  });

  it("🔴 un repris sans quantité remplacée : le guichet la reçoit à déduire, la proposition la range `null`", async () => {
    const h = harness();
    const said = {
      ...REVIEW,
      replacements: REVIEW.replacements.map((line) => ({ ...line, replacedQuantity: null })),
    };

    const outcome = await h.propose({ review: said });

    expect(h.desk.previews[0]?.review.replacements[0]?.replaced).toEqual({
      sku: "CRO",
      quantity: null,
    });
    expect(h.proposals.rows.get(outcome.id)).toMatchObject({
      act: { payload: { replacements: [{ replacedSku: "CRO", replacedQuantity: null }] } },
    });
  });

  it("un article d'origine repris : le fait de la validation n'a pas de `keptOriginals`", async () => {
    const h = harness(false);

    await h.propose();

    const approved = h.events.traced
      .map((event) => event.journalFact())
      .find((fact) => fact.type === "accounting_adjustment_proposal.approved");
    expect(approved?.payload).not.toHaveProperty("keptOriginals");
  });

  it("un motif propre « Autre » sans texte est refusé avant l'aperçu, en nommant la ligne", async () => {
    const h = harness();
    const other = {
      ...REVIEW,
      extras: [
        {
          sku: "BRI",
          quantity: 1,
          saleUnit: "piece" as const,
          reason: { code: "other" as const, text: " " },
        },
      ],
    };

    await expect(h.propose({ review: other })).rejects.toThrow(/l'article en plus BRI/);
    expect(h.desk.previews).toEqual([]);
  });

  it("le motif commun « Autre » sans texte est refusé", async () => {
    const h = harness();
    await expect(h.propose({ reasonCode: "other" })).rejects.toBeInstanceOf(
      AdjustmentReasonInvalidError,
    );
  });

  it("le refus de l'aperçu est dit tel quel", async () => {
    const h = harness();
    h.desk.answer = {
      kind: "refused",
      code: "delivery_notes.original_price_locked",
      message: "verrouillé",
    };
    await expect(h.propose()).rejects.toBeInstanceOf(ProposalPreviewRefusedError);
  });

  it("un `seen` qui n'est plus celui de l'aperçu refuse", async () => {
    const h = harness();
    await expect(h.propose({ seen: { ...REVIEW_SEEN, ceilingCents: 5 } })).rejects.toBeInstanceOf(
      ProposalSeenChangedError,
    );
  });

  it("une seule proposition vivante par commande", async () => {
    const h = harness();
    await h.propose();
    await expect(h.propose()).rejects.toBeInstanceOf(ProposalAlreadyPendingError);
  });
});

describe("ProposeDeliveredReviewHandler — les anciens brouillons repris", () => {
  it("🔴 proposée, la revue clôt les brouillons qu'elle a repris", async () => {
    const h = harness();
    h.drafts.put({ ...openDraftState("delivered_correction", 2), id: "old_1" });
    h.drafts.put({ ...openDraftState("substitution", 4), id: "old_2" });

    await h.propose({
      takenOverDrafts: [
        { id: "old_1", revision: 2 },
        { id: "old_2", revision: 4 },
      ],
    });

    expect(h.drafts.rows.get("old_1")?.status).toBe("abandoned");
    expect(h.drafts.rows.get("old_2")?.status).toBe("abandoned");
  });

  it("🔴 un brouillon repris modifié depuis par un collègue refuse la revue, sans rien écrire", async () => {
    const h = harness();
    h.drafts.put({ ...openDraftState("supplement", 3), id: "old_1" });

    await expect(h.propose({ takenOverDrafts: [{ id: "old_1", revision: 2 }] })).rejects.toThrow(
      DraftChangedConcurrentlyError,
    );
    expect(h.drafts.rows.get("old_1")?.status).toBe("open");
  });
});
