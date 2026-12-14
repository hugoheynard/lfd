import { IntentKeyReusedError } from "../../../../../../platform/intent/intent-errors.js";
import { intentSubject } from "../../../../../../platform/intent/intent-subject.js";
import {
  InMemoryGestureIntentLedger,
  inMemoryIntents,
} from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  DraftNotOpenError,
  DraftOfAnotherGestureError,
} from "../../../domain/errors/draft-errors.js";
import {
  ProposalAlreadyPendingError,
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../../domain/errors/proposal-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredSupplementExecutor } from "../../gestures/delivered-supplement.executor.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import {
  ScriptedSupplementDesk,
  SUPPLEMENT_SEEN,
} from "../../__tests__/delivered-supplement-desk-double.js";
import { openDraftState } from "../../__tests__/draft-doubles.js";
import { AUTHOR, NOW, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredSupplementCommand } from "../propose-delivered-supplement.command.js";
import {
  PROPOSE_DELIVERED_SUPPLEMENT_GESTURE,
  ProposeDeliveredSupplementHandler,
} from "../propose-delivered-supplement.handler.js";

/**
 * « Un article en plus » — proposer (`le-pointage-et-les-rattrapages.md`
 * et 36) : l'aperçu refait côté serveur par le guichet des commandes, `seen`
 * comparé, une proposition vivante par commande, aucun complément écrit.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

const LINES = [{ sku: "CRO", quantity: 2, saleUnit: "piece" as const }];
const SEEN = { ...SUPPLEMENT_SEEN, unitPrices: [...SUPPLEMENT_SEEN.unitPrices] };

function harness(ledger = new InMemoryGestureIntentLedger()) {
  const scene = proposalScene();
  const desk = new ScriptedSupplementDesk();
  const executors = new AdjustmentGestureExecutors([
    new ObservedCancellationExecutor(scene.closure),
    new DeliveredSupplementExecutor(desk),
  ]);
  const handler = new ProposeDeliveredSupplementHandler(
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
      seen: typeof SEEN;
      reasonCode: "surplus_not_declared" | "other";
      reason: string;
      draft: { readonly id: string; readonly revision: number };
      key: string;
    }> = {},
  ) => {
    key += 1;
    return handler
      .execute(
        new ProposeDeliveredSupplementCommand(
          "ord_1",
          AUTHOR,
          overrides.key ?? `intent-${String(key)}`,
          LINES,
          overrides.reasonCode ?? "surplus_not_declared",
          overrides.reason ?? "deux de plus",
          overrides.seen ?? SEEN,
          overrides.draft ?? null,
        ),
      )
      .then((outcome) => outcome.id);
  };
  return { ...scene, desk, handler, propose };
}

describe("ProposeDeliveredSupplementHandler — proposer", () => {
  it("écrit une proposition en attente, sans écrire de complément, et le dit au journal", async () => {
    const h = harness();

    const id = await h.propose();

    expect(h.desk.requests).toEqual([]);
    expect(h.desk.previews).toEqual([{ orderId: "ord_1", lines: LINES }]);
    expect(h.proposals.rows.get(id)).toMatchObject({
      orderId: "ord_1",
      orderReference: "ORD-ord_1",
      status: "pending",
      reasonCode: "surplus_not_declared",
      reasonText: "deux de plus",
      proposedByStaffId: AUTHOR,
      proposedAt: NOW,
      act: {
        gesture: "supplement",
        payload: { lines: LINES },
        seen: SEEN,
      },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.proposed"]);
  });

  it("dit le refus du guichet tel quel, sans rien écrire", async () => {
    const h = harness();
    h.desk.answer = {
      kind: "refused",
      code: "orders.supplement.engaged",
      message: "La commande ORD-ord_1 est déjà facturée.",
    };

    await expect(h.propose()).rejects.toThrow(ProposalPreviewRefusedError);
    expect(h.proposals.rows.size).toBe(0);
    expect(h.events.traced).toEqual([]);
  });

  it("refuse un `seen` qui n'est plus celui de l'aperçu", async () => {
    const h = harness();

    await expect(h.propose({ seen: { ...SEEN, totalCents: 360 } })).rejects.toThrow(
      ProposalSeenChangedError,
    );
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

describe("ProposeDeliveredSupplementHandler — le brouillon d'où vient la saisie", () => {
  it("🔴 proposé sur la dernière révision : le brouillon passe « proposé » avec la proposition", async () => {
    const h = harness();
    h.drafts.put(openDraftState("supplement"));

    const id = await h.propose({ draft: { id: "draft_1", revision: 2 } });

    expect(h.drafts.rows.get("draft_1")).toMatchObject({
      status: "proposed",
      proposalId: id,
      updatedByStaffId: AUTHOR,
    });
  });

  it("🔴 le brouillon d'un autre geste refuse, et reste ouvert", async () => {
    const h = harness();
    h.drafts.put(openDraftState("substitution"));

    const refused: unknown = await h
      .propose({ draft: { id: "draft_1", revision: 2 } })
      .catch((error: unknown) => error);

    expect(refused).toBeInstanceOf(DraftOfAnotherGestureError);
    expect(refused).toHaveProperty(
      "message",
      "Ce brouillon est celui d'un autre geste : rouvrez la fenêtre du geste.",
    );
    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });

  it("un brouillon d'une autre commande, ou introuvable, refuse", async () => {
    const h = harness();
    h.drafts.put(openDraftState("supplement", 2, "ord_2"));

    await expect(h.propose({ draft: { id: "draft_1", revision: 2 } })).rejects.toThrow(
      DraftNotOpenError,
    );
    await expect(harness().propose({ draft: { id: "inconnu", revision: 1 } })).rejects.toThrow(
      DraftNotOpenError,
    );
  });

  it("🔴 sans brouillon, l'empreinte est celle d'avant lui : une intention déjà scellée se rejoue", async () => {
    const ledger = new InMemoryGestureIntentLedger();
    const sealed = {
      actorId: AUTHOR,
      key: "intent-avant",
      gesture: PROPOSE_DELIVERED_SUPPLEMENT_GESTURE,
      subject: intentSubject("ord_1", LINES, "surplus_not_declared", "deux de plus", SEEN),
    };
    await ledger.claim(sealed, NOW);
    await ledger.resolve(sealed, { id: "prop_avant" });
    const h = harness(ledger);
    h.drafts.put(openDraftState("supplement"));

    expect(await h.propose({ key: "intent-avant" })).toBe("prop_avant");
    expect(h.proposals.rows.size).toBe(0);
    await expect(
      h.propose({ key: "intent-avant", draft: { id: "draft_1", revision: 2 } }),
    ).rejects.toThrow(IntentKeyReusedError);
  });
});
