import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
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
import { AUTHOR, NOW, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredSupplementCommand } from "../propose-delivered-supplement.command.js";
import { ProposeDeliveredSupplementHandler } from "../propose-delivered-supplement.handler.js";

/**
 * « Un article en plus » — proposer (`plan-pointage-avant-facture.md`, §§ 35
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

function harness() {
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
    scene.events,
    scene.intents,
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
    }> = {},
  ) => {
    key += 1;
    return handler.execute(
      new ProposeDeliveredSupplementCommand(
        "ord_1",
        AUTHOR,
        `intent-${String(key)}`,
        LINES,
        overrides.reasonCode ?? "surplus_not_declared",
        overrides.reason ?? "deux de plus",
        overrides.seen ?? SEEN,
      ),
    );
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
