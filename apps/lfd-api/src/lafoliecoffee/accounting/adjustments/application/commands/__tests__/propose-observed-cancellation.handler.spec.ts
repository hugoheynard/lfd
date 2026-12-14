import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  ProposalAlreadyPendingError,
  ProposalPreviewRefusedError,
  ProposalSeenChangedError,
} from "../../../domain/errors/proposal-errors.js";
import { AUTHOR, NOW, SEEN, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeObservedCancellationCommand } from "../propose-observed-cancellation.command.js";
import { ProposeObservedCancellationHandler } from "../propose-observed-cancellation.handler.js";

/**
 * « Constater l'annulation » — proposer (`le-pointage-et-les-rattrapages.md`) : l'aperçu refait côté serveur, `seen` comparé, une proposition
 * vivante par commande, la cloche de la validation après la transaction.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

function harness() {
  const scene = proposalScene();
  const handler = new ProposeObservedCancellationHandler(
    scene.executors,
    scene.proposals,
    new Numbers(),
    scene.proposalBell,
    scene.outcomesFor(),
    scene.events,
    scene.intents,
    scene.ids,
    scene.clock,
    scene.uow,
  );
  let key = 0;
  const propose = (
    overrides: Partial<{
      seen: typeof SEEN | { regime: "account"; totalCents: number; capturedCents: number };
      reason: string;
      cause: "customer_absent" | "duplicate";
    }> = {},
  ) => {
    key += 1;
    return handler
      .execute(
        new ProposeObservedCancellationCommand(
          "ord_1",
          AUTHOR,
          `intent-${String(key)}`,
          overrides.cause ?? "customer_absent",
          null,
          overrides.reason ?? "personne au comptoir",
          false,
          overrides.seen ?? { ...SEEN },
        ),
      )
      .then((outcome) => outcome.id);
  };
  return { ...scene, handler, propose };
}

describe("ProposeObservedCancellationHandler — proposer", () => {
  it("écrit une proposition en attente, sans rien annuler, et le dit au journal", async () => {
    const h = harness();

    const id = await h.propose();

    expect(id).toBe("adj_000001");
    expect(h.closure.requests).toEqual([]);
    expect(h.proposals.rows.get(id)).toMatchObject({
      orderId: "ord_1",
      orderReference: "ORD-ord_1",
      status: "pending",
      reasonCode: "customer_absent",
      reasonText: "personne au comptoir",
      proposedByStaffId: AUTHOR,
      proposedAt: NOW,
      intentKey: "intent-1",
      act: {
        gesture: "observed_cancellation",
        payload: { cause: "customer_absent", keptOrderId: null, notifyCustomer: false },
        seen: SEEN,
      },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.proposed"]);
  });

  it("sonne pour qui valide, après la transaction seulement", async () => {
    const h = harness();

    await h.propose();
    expect(h.notifier.notices).toEqual([]);
    await h.afterCommit.commit();

    expect(h.notifier.notices).toEqual([
      expect.objectContaining({
        kind: "accounting.adjustment_proposal",
        audience: "b2b_accounting_adjustments_approval:write",
        subject: "Une annulation constatée attend votre validation — ORD-ord_1",
        idempotencyKey: `accounting.adjustment_proposal:${AUTHOR}:intent-1`,
      }),
    ]);
  });

  it("un aperçu refusé ne propose rien, et dit le refus du commerce", async () => {
    const h = harness();
    h.closure.answer = {
      kind: "refused",
      code: "orders.observed.bin_loaded",
      message: "Déchargez le bac au dépôt, puis recommencez.",
    };

    await expect(h.propose()).rejects.toThrow(ProposalPreviewRefusedError);
    await expect(h.propose()).rejects.toThrow("Déchargez le bac au dépôt, puis recommencez.");

    expect(h.proposals.rows.size).toBe(0);
    expect(h.events.factTypes()).toEqual([]);
  });

  it("refuse un `seen` qui n'est plus celui de l'aperçu", async () => {
    const h = harness();

    await expect(
      h.propose({ seen: { regime: "account", totalCents: 4_100, capturedCents: 0 } }),
    ).rejects.toThrow(ProposalSeenChangedError);

    expect(h.proposals.rows.size).toBe(0);
  });

  it("une seule proposition vivante par commande", async () => {
    const h = harness();
    await h.propose();

    await expect(h.propose()).rejects.toThrow(ProposalAlreadyPendingError);

    expect(h.proposals.rows.size).toBe(1);
  });

  it("refuse une explication trop longue, avant l'aperçu", async () => {
    const h = harness();

    await expect(h.propose({ reason: "x".repeat(401) })).rejects.toThrow(
      AdjustmentReasonInvalidError,
    );
  });
});
