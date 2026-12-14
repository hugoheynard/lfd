import { IntentKeyReusedError } from "../../../../../../platform/intent/intent-errors.js";
import { intentSubject } from "../../../../../../platform/intent/intent-subject.js";
import {
  InMemoryGestureIntentLedger,
  inMemoryIntents,
} from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  DraftChangedConcurrentlyError,
  DraftOfAnotherGestureError,
} from "../../../domain/errors/draft-errors.js";
import {
  ProposalAlreadyPendingError,
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../../domain/errors/proposal-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredCorrectionExecutor } from "../../gestures/delivered-correction.executor.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import {
  DELIVERED_SEEN,
  ScriptedDeliveredDesk,
} from "../../__tests__/delivered-correction-desk-double.js";
import { openDraftState } from "../../__tests__/draft-doubles.js";
import { AUTHOR, NOW, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredCorrectionCommand } from "../propose-delivered-correction.command.js";
import {
  PROPOSE_DELIVERED_CORRECTION_GESTURE,
  ProposeDeliveredCorrectionHandler,
} from "../propose-delivered-correction.handler.js";

/**
 * « Corriger le livré » — proposer (`le-pointage-et-les-rattrapages.md`
 * et 34) : l'aperçu refait côté serveur par le guichet des bons, `seen`
 * comparé, une proposition vivante par commande, rien de corrigé.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

const DEPARTING = [{ sku: "CRO", quantity: 6 }];

function harness(ledger = new InMemoryGestureIntentLedger()) {
  const scene = proposalScene();
  const desk = new ScriptedDeliveredDesk();
  const executors = new AdjustmentGestureExecutors([
    new ObservedCancellationExecutor(scene.closure),
    new DeliveredCorrectionExecutor(desk),
  ]);
  const handler = new ProposeDeliveredCorrectionHandler(
    executors,
    scene.proposals,
    new Numbers(),
    scene.proposalBell,
    scene.outcomesFor(executors),
    scene.proposalDrafts,
    scene.events,
    inMemoryIntents(ledger),
    scene.ids,
    scene.clock,
    scene.uow,
  );
  let key = 0;
  const propose = (
    overrides: Partial<{
      seen: { billableBeforeCents: number; billableAfterCents: number };
      reasonCode: "shortfall_not_declared" | "other";
      reason: string;
      departing: readonly { sku: string; quantity: number }[];
      draft: { readonly id: string; readonly revision: number };
      key: string;
    }> = {},
  ) => {
    key += 1;
    return handler
      .execute(
        new ProposeDeliveredCorrectionCommand(
          "ord_1",
          AUTHOR,
          overrides.key ?? `intent-${String(key)}`,
          overrides.departing ?? DEPARTING,
          overrides.reasonCode ?? "shortfall_not_declared",
          overrides.reason ?? "deux écrasés",
          overrides.seen ?? { ...DELIVERED_SEEN },
          overrides.draft ?? null,
        ),
      )
      .then((outcome) => outcome.id);
  };
  return { ...scene, desk, handler, propose };
}

describe("ProposeDeliveredCorrectionHandler — proposer", () => {
  it("écrit une proposition en attente, sans rien corriger, et le dit au journal", async () => {
    const h = harness();

    const id = await h.propose();

    expect(h.desk.requests).toEqual([]);
    expect(h.desk.previews).toEqual([{ orderId: "ord_1", departing: DEPARTING }]);
    expect(h.proposals.rows.get(id)).toMatchObject({
      orderId: "ord_1",
      orderReference: "ORD-ord_1",
      status: "pending",
      reasonCode: "shortfall_not_declared",
      reasonText: "deux écrasés",
      proposedByStaffId: AUTHOR,
      proposedAt: NOW,
      act: {
        gesture: "delivered_correction",
        payload: { departing: DEPARTING },
        seen: DELIVERED_SEEN,
      },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.proposed"]);
  });

  it("dit le refus du guichet tel quel, sans rien écrire", async () => {
    const h = harness();
    h.desk.answer = {
      kind: "refused",
      code: "delivery_notes.correction.engaged",
      message: "La commande ORD-ord_1 est déjà facturée.",
    };

    await expect(h.propose()).rejects.toThrow(ProposalPreviewRefusedError);
    expect(h.proposals.rows.size).toBe(0);
    expect(h.events.traced).toEqual([]);
  });

  it("refuse un `seen` qui n'est plus celui de l'aperçu", async () => {
    const h = harness();

    await expect(
      h.propose({ seen: { ...DELIVERED_SEEN, billableAfterCents: 1_600 } }),
    ).rejects.toThrow(ProposalSeenChangedError);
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

describe("ProposeDeliveredCorrectionHandler — le brouillon d'où vient la saisie", () => {
  it("🔴 proposé sur la dernière révision : le brouillon passe « proposé » avec la proposition", async () => {
    const h = harness();
    h.drafts.put(openDraftState("delivered_correction"));

    const id = await h.propose({ draft: { id: "draft_1", revision: 2 } });

    expect(h.drafts.rows.get("draft_1")).toMatchObject({ status: "proposed", proposalId: id });
  });

  it("🔴 le brouillon d'un autre geste refuse, et reste ouvert", async () => {
    const h = harness();
    h.drafts.put(openDraftState("supplement"));

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftOfAnotherGestureError,
    );
    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });

  it("une révision dépassée refuse", async () => {
    const h = harness();
    h.drafts.put(openDraftState("delivered_correction", 3));

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftChangedConcurrentlyError,
    );
  });

  it("🔴 sans brouillon, l'empreinte est celle d'avant lui : une intention déjà scellée se rejoue", async () => {
    const ledger = new InMemoryGestureIntentLedger();
    const sealed = {
      actorId: AUTHOR,
      key: "intent-avant",
      gesture: PROPOSE_DELIVERED_CORRECTION_GESTURE,
      subject: intentSubject("ord_1", DEPARTING, "shortfall_not_declared", "deux écrasés", {
        ...DELIVERED_SEEN,
      }),
    };
    await ledger.claim(sealed, NOW);
    await ledger.resolve(sealed, { id: "prop_avant" });
    const h = harness(ledger);
    h.drafts.put(openDraftState("delivered_correction"));

    expect(await h.propose({ key: "intent-avant" })).toBe("prop_avant");
    expect(h.proposals.rows.size).toBe(0);
    await expect(
      h.propose({ key: "intent-avant", draft: { id: "draft_1", revision: 2 } }),
    ).rejects.toThrow(IntentKeyReusedError);
  });
});
