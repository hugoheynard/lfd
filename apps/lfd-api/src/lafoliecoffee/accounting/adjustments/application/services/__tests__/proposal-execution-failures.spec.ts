import {
  BusinessError,
  TechnicalError,
} from "../../../../../../platform/shared/errors/app-error.js";
import type { AdjustmentDraftState } from "../../../domain/entities/adjustment-draft.js";
import {
  ProposalExecutionFailedError,
  ProposalExecutionInterruptedError,
} from "../../../domain/errors/proposal-execution-errors.js";
import { openDraftState } from "../../__tests__/draft-doubles.js";
import { APPROVER, NOW, pendingProposal, proposalScene } from "../../__tests__/proposal-doubles.js";

/**
 * Ce que la validation fait d'un geste qui n'a pas abouti, côté brouillon :
 * un refus du propriétaire clôt la proposition ET rouvre la saisie d'où elle
 * vient ; une panne la rend à l'attente, et le brouillon reste « proposé ».
 */

class RefusedByOwner extends BusinessError {
  constructor() {
    super("orders.supplement.engaged", "La commande ORD-0042 est déjà facturée.");
  }
}

class StorageDown extends TechnicalError {
  constructor() {
    super("storage.down", "La base ne répond pas.");
  }
}

/** Le brouillon `draft_1` du geste `gesture`, passé « proposé » avec `prop_1`. */
function proposedDraft(gesture: AdjustmentDraftState["gesture"]): AdjustmentDraftState {
  return { ...openDraftState(gesture), status: "proposed", proposalId: "prop_1" };
}

/** Une proposition `prop_1` en cours de validation. */
async function executing() {
  const scene = proposalScene();
  await pendingProposal(scene.proposals);
  const stored = await scene.proposals.lockAndLoad("prop_1");
  if (stored === null) {
    throw new TypeError("La proposition semée n'est pas rangée.");
  }
  stored.startExecution(APPROVER, "refused", NOW);
  await scene.proposals.save(stored);
  return scene;
}

describe("ProposalExecutionFailures — le brouillon d'une proposition dont le geste échoue", () => {
  /**
   * Régression : un refus à la validation passait la proposition `failed` et
   * laissait son brouillon « proposé » pour toujours — la saisie était perdue.
   */
  it.each(["supplement", "delivered_correction", "substitution"] as const)(
    "🔴 un geste refusé à la validation rouvre le brouillon (%s), la saisie intacte",
    async (gesture) => {
      const h = await executing();
      h.drafts.put(proposedDraft(gesture));

      const error = await h.failures.settle("prop_1", APPROVER, null, new RefusedByOwner());

      expect(error).toBeInstanceOf(ProposalExecutionFailedError);
      expect(h.proposals.statusOf("prop_1")).toBe("failed");
      expect(h.drafts.rows.get("draft_1")).toMatchObject({
        status: "open",
        proposalId: null,
        revision: 2,
        gesture,
      });
    },
  );

  it("un autre brouillon ouvert entre-temps : celui-ci est abandonné, l'autre reste", async () => {
    const h = await executing();
    h.drafts.put(proposedDraft("supplement"));
    h.drafts.put({ ...openDraftState("supplement"), id: "draft_2" });

    await h.failures.settle("prop_1", APPROVER, null, new RefusedByOwner());

    expect(h.drafts.rows.get("draft_1")).toMatchObject({ status: "abandoned", proposalId: null });
    expect(h.drafts.rows.get("draft_2")?.status).toBe("open");
  });

  it("une panne rend la proposition à l'attente : son brouillon reste « proposé »", async () => {
    const h = await executing();
    h.drafts.put(proposedDraft("supplement"));

    const error = await h.failures.settle("prop_1", APPROVER, null, new StorageDown());

    expect(error).toBeInstanceOf(ProposalExecutionInterruptedError);
    expect(h.proposals.statusOf("prop_1")).toBe("pending");
    expect(h.drafts.rows.get("draft_1")).toMatchObject({
      status: "proposed",
      proposalId: "prop_1",
    });
  });

  it("une proposition sans brouillon échoue sans rien rouvrir", async () => {
    const h = await executing();

    await h.failures.settle("prop_1", APPROVER, null, new RefusedByOwner());

    expect(h.proposals.statusOf("prop_1")).toBe("failed");
    expect(h.drafts.rows.size).toBe(0);
  });
});
