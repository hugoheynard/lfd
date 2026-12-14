import { GestureInFlightError } from "../../../../../../platform/intent/intent-errors.js";
import {
  BusinessError,
  TechnicalError,
} from "../../../../../../platform/shared/errors/app-error.js";
import { OrderCancellationProviderUnavailableError } from "../../../../../orders/cancellation/domain/errors/order-cancellation-errors.js";
import {
  ProposalExecutionFailedError,
  ProposalExecutionInFlightError,
  ProposalExecutionInterruptedError,
} from "../../../domain/errors/proposal-execution-errors.js";
import { ProposalSelfApprovalRefusedError } from "../../../domain/errors/proposal-errors.js";
import {
  APPROVER,
  AUTHOR,
  NOW,
  pendingProposal,
  proposalScene,
} from "../../__tests__/proposal-doubles.js";
import type { GestureResult } from "../../../domain/entities/adjustment-proposal.js";
import type { SelfApprovalGround } from "../../../domain/value-objects/self-approval-ground.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import type { GestureExecution } from "../../gestures/adjustment-gesture-executor.js";
import {
  ObservedCancellationExecutor,
  type ObservedCancellationPayload,
  type ObservedCancellationSeenDocument,
} from "../../gestures/observed-cancellation.executor.js";
import { ApproveProposalCommand } from "../approve-proposal.command.js";
import { ApproveProposalHandler } from "../approve-proposal.handler.js";

/**
 * « Valider » une proposition (`le-pointage-et-les-rattrapages.md` révisé
 * par le § 30) : le chemin en trois temps, la liste fermée des erreurs qui
 * laissent en attente, la reprise d'une validation restée en cours, la
 * course de deux validateurs.
 */

class RefusedByCommerce extends BusinessError {
  constructor() {
    super("orders.cancel.refused", "Cette commande est déjà facturée : la sortie est l'avoir.");
  }
}

class StorageDown extends TechnicalError {
  constructor() {
    super("storage.down", "La base ne répond pas.");
  }
}

/** Un geste qui rend un résultat, comme le complément de commande le fera (P7). */
class ResultingExecutor extends ObservedCancellationExecutor {
  override async execute(
    execution: GestureExecution<ObservedCancellationPayload, ObservedCancellationSeenDocument>,
  ): Promise<GestureResult> {
    await super.execute(execution);
    return { supplementOrderNumber: "ORD-0099", invoiced: false, note: null };
  }
}

function harness(options: { readonly resulting?: boolean } = {}) {
  const scene = proposalScene();
  const executors =
    options.resulting === true
      ? new AdjustmentGestureExecutors([new ResultingExecutor(scene.closure)])
      : scene.executors;
  const handler = new ApproveProposalHandler(
    scene.proposals,
    executors,
    scene.failures,
    scene.ledger,
    scene.adjustmentBell,
    scene.fall,
    scene.events,
    scene.intents,
    scene.ids,
    scene.clock,
    scene.uow,
  );
  let key = 0;
  const approve = (by = APPROVER, selfApproval: SelfApprovalGround = "refused") => {
    key += 1;
    return handler.execute(
      new ApproveProposalCommand("prop_1", by, `intent-valider-${String(key)}`, selfApproval),
    );
  };
  return { ...scene, handler, approve };
}

const RESULT = { supplementOrderNumber: "ORD-0099", invoiced: false, note: null };

describe("ApproveProposalHandler — valider", () => {
  it("annule chez le commerce au nom de l'auteur, sous l'intention de la proposition, puis trace la validation", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    const result = await h.approve();

    expect(result).toEqual({ adjustmentId: "adj_000001", alreadyApproved: false, result: {} });
    expect(h.closure.cancellations).toBe(1);
    expect(h.closure.requests[0]).toMatchObject({
      orderId: "ord_1",
      cause: "customer_absent",
      keptOrderId: null,
      notifyCustomer: false,
      staffUserId: AUTHOR,
      reasonText: "Client absent — personne au comptoir",
      intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
    });
    expect(h.ledger.recorded).toHaveLength(1);
    expect(h.ledger.recorded[0]).toMatchObject({
      gesture: "observed_cancellation",
      orderId: "ord_1",
      staffUserId: AUTHOR,
      intentKey: "intent-proposer",
      recordedAt: NOW,
      approval: { proposalId: "prop_1", approvedByStaffId: APPROVER, selfApproved: false },
    });
    expect(h.ledger.recorded[0]?.reason.code).toBe("customer_absent");
    expect(h.proposals.rows.get("prop_1")).toMatchObject({
      status: "approved",
      execution: null,
      adjustmentId: "adj_000001",
      result: {},
      decision: { byStaffId: APPROVER, at: NOW },
    });
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.approved"]);
  });

  it("sonne comme un rattrapage, pour qui lit les rattrapages, après la validation seulement", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await h.approve();
    expect(h.notifier.notices).toEqual([]);
    await h.afterCommit.commit();

    expect(h.notifier.notices).toEqual([
      expect.objectContaining({
        kind: "accounting.adjustment",
        audience: "b2b_accounting_adjustments:read",
        idempotencyKey: `accounting.adjustment:${AUTHOR}:intent-proposer`,
        subject: "Rattrapage : annulation constatée de ORD-0042 validée",
      }),
    ]);
  });

  it("un refus du commerce clôt la proposition sur son message, sans trace", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    h.closure.failures.push(new RefusedByCommerce());

    await expect(h.approve()).rejects.toThrow(ProposalExecutionFailedError);

    expect(h.proposals.rows.get("prop_1")).toMatchObject({
      status: "failed",
      decision: {
        byStaffId: APPROVER,
        failureMessage: "Cette commande est déjà facturée : la sortie est l'avoir.",
      },
    });
    expect(h.ledger.recorded).toEqual([]);
    expect(h.events.factTypes()).toEqual(["accounting_adjustment_proposal.failed"]);
  });

  it.each([
    ["le prestataire indisponible", () => new OrderCancellationProviderUnavailableError("ord_1")],
    ["une erreur technique", () => new StorageDown()],
    ["une erreur hors du modèle", () => new Error("socket fermée")],
  ])("une panne (%s) rend la proposition à l'attente, sans fait ni trace", async (_, failure) => {
    const h = harness();
    await pendingProposal(h.proposals);
    h.closure.failures.push(failure());

    await expect(h.approve()).rejects.toThrow(ProposalExecutionInterruptedError);

    expect(h.proposals.rows.get("prop_1")).toMatchObject({ status: "pending", execution: null });
    expect(h.ledger.recorded).toEqual([]);
    expect(h.events.factTypes()).toEqual([]);
  });

  it("une erreur d'intention (une autre validation en vol) ne fait aucune transition", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    h.closure.failures.push(new GestureInFlightError());

    await expect(h.approve()).rejects.toThrow(ProposalExecutionInFlightError);

    expect(h.proposals.rows.get("prop_1")).toMatchObject({
      status: "executing",
      execution: { byStaffId: APPROVER, since: NOW },
    });
  });

  it("la panne après le geste laisse la proposition en cours ; reprise par une autre personne, le geste scellé est rendu et la trace écrite une fois", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    h.ledger.failNext = true;

    await expect(h.approve()).rejects.toThrow("connexion perdue");
    expect(h.proposals.statusOf("prop_1")).toBe("executing");
    expect(h.closure.cancellations).toBe(1);

    const resumed = await h.approve("fiche-seconde-validatrice");

    expect(resumed.alreadyApproved).toBe(false);
    expect(h.closure.requests).toHaveLength(2);
    expect(h.closure.cancellations).toBe(1);
    expect(h.ledger.recorded).toHaveLength(1);
    expect(h.ledger.recorded[0]?.approval?.approvedByStaffId).toBe("fiche-seconde-validatrice");
    expect(h.proposals.statusOf("prop_1")).toBe("approved");
  });

  it("une proposition déjà validée répond « déjà validée », sans rien refaire", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    await h.approve();

    const again = await h.approve("fiche-tardive");

    expect(again).toEqual({ adjustmentId: "adj_000001", alreadyApproved: true, result: {} });
    expect(h.closure.requests).toHaveLength(1);
    expect(h.ledger.recorded).toHaveLength(1);
  });

  it("deux validateurs concurrents : une seule annulation, une seule trace, une proposition validée", async () => {
    const h = harness();
    await pendingProposal(h.proposals);
    let second: Promise<unknown> = Promise.resolve();
    h.closure.during = () => {
      second = h.approve("fiche-concurrente").catch((error: unknown) => error);
      return second.then(() => undefined);
    };

    await h.approve();
    const loser = await second;

    expect(loser).toBeInstanceOf(BusinessError);
    expect(h.closure.cancellations).toBe(1);
    expect(h.ledger.recorded).toHaveLength(1);
    expect(h.proposals.statusOf("prop_1")).toBe("approved");
  });

  it("l'auteur sans son droit propre est refusé, et la proposition attend toujours", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await expect(h.approve(AUTHOR, "refused")).rejects.toThrow(ProposalSelfApprovalRefusedError);

    expect(h.proposals.statusOf("prop_1")).toBe("pending");
    expect(h.closure.requests).toEqual([]);
  });

  it("l'auteur qui en tient le droit valide, et la trace le dit", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await h.approve(AUTHOR, "granted_right");

    expect(h.ledger.recorded[0]?.approval).toEqual({
      proposalId: "prop_1",
      approvedByStaffId: AUTHOR,
      selfApproved: true,
      selfApprovalGround: "granted_right",
    });
  });

  it("l'auteur, validation à quatre yeux éteinte, applique : la trace et le journal en gardent le motif", async () => {
    const h = harness();
    await pendingProposal(h.proposals);

    await h.approve(AUTHOR, "four_eyes_off");

    expect(h.ledger.recorded[0]?.approval).toEqual({
      proposalId: "prop_1",
      approvedByStaffId: AUTHOR,
      selfApproved: true,
      selfApprovalGround: "four_eyes_off",
    });
    expect(h.proposals.statusOf("prop_1")).toBe("approved");
    expect(h.events.traced[0]?.journalFact().payload).toMatchObject({
      selfApproved: true,
      selfApprovalGround: "four_eyes_off",
    });
  });

  it("garde ce que le geste a rendu sur la proposition, et le rend au rejeu de la même intention", async () => {
    const h = harness({ resulting: true });
    await pendingProposal(h.proposals);
    const command = new ApproveProposalCommand("prop_1", APPROVER, "intent-unique", "refused");

    const first = await h.handler.execute(command);
    const replayed = await h.handler.execute(command);

    expect(first).toEqual({ adjustmentId: "adj_000001", alreadyApproved: false, result: RESULT });
    expect(replayed).toEqual(first);
    expect(h.proposals.rows.get("prop_1")?.result).toEqual(RESULT);
    expect(h.closure.requests).toHaveLength(1);
  });
});
