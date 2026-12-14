import {
  BusinessError,
  TechnicalError,
} from "../../../../../../platform/shared/errors/app-error.js";
import { OrderNumberReader } from "../../../../../orders/domain/ports/order-number.reader.js";
import {
  ProposalExecutionFailedError,
  ProposalExecutionInterruptedError,
} from "../../../domain/errors/proposal-execution-errors.js";
import { AdjustmentGestureExecutors } from "../../gestures/adjustment-gesture-executors.js";
import { DeliveredCorrectionExecutor } from "../../gestures/delivered-correction.executor.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import {
  DELIVERED_SEEN,
  ScriptedDeliveredDesk,
} from "../../__tests__/delivered-correction-desk-double.js";
import { openDraftState } from "../../__tests__/draft-doubles.js";
import { AUTHOR, SEEN, proposalScene } from "../../__tests__/proposal-doubles.js";
import { ProposeDeliveredCorrectionCommand } from "../propose-delivered-correction.command.js";
import { ProposeDeliveredCorrectionHandler } from "../propose-delivered-correction.handler.js";
import { ProposeObservedCancellationCommand } from "../propose-observed-cancellation.command.js";
import { ProposeObservedCancellationHandler } from "../propose-observed-cancellation.handler.js";

/**
 * **Validation à quatre yeux éteinte** (`le-pointage-et-les-rattrapages.md`) :
 * le geste propose puis se valide par son auteur, dans la même requête, sans
 * le droit de validation ; allumée, il propose comme toujours. L'auteur n'a
 * ici aucun droit propre : seul le réglage lui permet d'appliquer.
 */

class Numbers extends OrderNumberReader {
  numbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(new Map(orderIds.map((id) => [id, `ORD-${id}`])));
  }
}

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

function cancellationHarness(fourEyes: boolean) {
  const scene = proposalScene();
  if (!fourEyes) {
    scene.fourEyes.setting = { enabled: false };
  }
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
  const propose = (key = "intent-1") =>
    handler.execute(
      new ProposeObservedCancellationCommand(
        "ord_1",
        AUTHOR,
        key,
        "customer_absent",
        null,
        "personne au comptoir",
        false,
        { ...SEEN },
      ),
    );
  return { ...scene, propose };
}

describe("Constater l'annulation — validation à quatre yeux éteinte", () => {
  it("s'applique tout de suite par son auteur, sans droit de validation, et la trace dit pourquoi", async () => {
    const h = cancellationHarness(false);

    const outcome = await h.propose();

    expect(outcome).toEqual({
      id: "adj_000001",
      applied: true,
      approval: { adjustmentId: "adj_000002", alreadyApproved: false, result: {} },
    });
    expect(h.closure.cancellations).toBe(1);
    expect(h.proposals.statusOf("adj_000001")).toBe("approved");
    expect(h.ledger.recorded[0]?.approval).toEqual({
      proposalId: "adj_000001",
      approvedByStaffId: AUTHOR,
      selfApproved: true,
      selfApprovalGround: "four_eyes_off",
    });
    expect(h.events.factTypes()).toEqual([
      "accounting_adjustment_proposal.proposed",
      "accounting_adjustment_proposal.approved",
    ]);
  });

  it("ne sonne pas « proposition neuve » : seule la cloche d'un geste validé part", async () => {
    const h = cancellationHarness(false);

    await h.propose();
    await h.afterCommit.commit();

    expect(h.notifier.notices.map((notice) => notice.kind)).toEqual(["accounting.adjustment"]);
    expect(h.notifier.notices[0]?.body).toContain("la validation à quatre yeux étant éteinte");
  });

  it("rejouer le POST de l'auteur ne valide pas deux fois", async () => {
    const h = cancellationHarness(false);

    const first = await h.propose("intent-rejoue");
    const replayed = await h.propose("intent-rejoue");

    expect(replayed).toEqual(first);
    expect(h.closure.cancellations).toBe(1);
    expect(h.ledger.recorded).toHaveLength(1);
  });

  it("une interruption laisse la proposition en attente ; rejouer le geste l'applique", async () => {
    const h = cancellationHarness(false);
    h.closure.failures.push(new StorageDown());

    await expect(h.propose("intent-panne")).rejects.toThrow(ProposalExecutionInterruptedError);
    expect(h.proposals.statusOf("adj_000001")).toBe("pending");
    expect(h.ledger.recorded).toEqual([]);

    const retried = await h.propose("intent-panne");

    expect(retried.applied).toBe(true);
    expect(h.proposals.statusOf("adj_000001")).toBe("approved");
    expect(h.closure.cancellations).toBe(1);
  });

  it("un refus du propriétaire clôt la proposition en échec, sur son message", async () => {
    const h = cancellationHarness(false);
    h.closure.failures.push(new RefusedByCommerce());

    await expect(h.propose()).rejects.toThrow(ProposalExecutionFailedError);

    expect(h.proposals.rows.get("adj_000001")).toMatchObject({
      status: "failed",
      decision: { failureMessage: "Cette commande est déjà facturée : la sortie est l'avoir." },
    });
    expect(h.events.factTypes()).toEqual([
      "accounting_adjustment_proposal.proposed",
      "accounting_adjustment_proposal.failed",
    ]);
  });
});

describe("Constater l'annulation — validation à quatre yeux allumée (ligne absente)", () => {
  it("est proposée, attend une autre personne, et sonne « proposition neuve »", async () => {
    const h = cancellationHarness(true);

    const outcome = await h.propose();
    await h.afterCommit.commit();

    expect(outcome).toEqual({ id: "adj_000001", applied: false, approval: null });
    expect(h.proposals.statusOf("adj_000001")).toBe("pending");
    expect(h.closure.cancellations).toBe(0);
    expect(h.notifier.notices.map((notice) => notice.kind)).toEqual([
      "accounting.adjustment_proposal",
    ]);
  });
});

describe("Corriger le livré — validation à quatre yeux éteinte, depuis un brouillon", () => {
  function correctionHarness() {
    const scene = proposalScene();
    scene.fourEyes.setting = { enabled: false };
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
      scene.intents,
      scene.ids,
      scene.clock,
      scene.uow,
    );
    const propose = () =>
      handler.execute(
        new ProposeDeliveredCorrectionCommand(
          "ord_1",
          AUTHOR,
          "intent-1",
          [{ sku: "CRO", quantity: 6 }],
          "shortfall_not_declared",
          "deux écrasés",
          { ...DELIVERED_SEEN },
          { id: "draft_1", revision: 2 },
        ),
      );
    return { ...scene, desk, propose };
  }

  it("s'applique : le brouillon passe « proposé » et le bon est corrigé", async () => {
    const h = correctionHarness();
    h.drafts.put(openDraftState("delivered_correction"));

    const outcome = await h.propose();

    expect(outcome.applied).toBe(true);
    expect(h.desk.requests).toHaveLength(1);
    expect(h.drafts.rows.get("draft_1")).toMatchObject({ status: "proposed" });
  });

  it("un refus du propriétaire rouvre le brouillon : la saisie est toujours là", async () => {
    const h = correctionHarness();
    h.drafts.put(openDraftState("delivered_correction"));
    h.desk.failures.push(new RefusedByCommerce());

    await expect(h.propose()).rejects.toThrow(ProposalExecutionFailedError);

    expect(h.proposals.statusOf("adj_000001")).toBe("failed");
    expect(h.drafts.rows.get("draft_1")?.status).toBe("open");
  });
});
