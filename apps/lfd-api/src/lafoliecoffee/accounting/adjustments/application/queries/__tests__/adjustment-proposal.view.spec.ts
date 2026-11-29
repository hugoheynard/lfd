import { StaffAuthors } from "../../../../../../staff/directory/domain/staff-author-directory.js";
import {
  AdjustmentProposal,
  type AdjustmentProposalState,
  type GestureDocument,
} from "../../../domain/entities/adjustment-proposal.js";
import {
  DELIVERED_SEEN,
  ScriptedDeliveredDesk,
} from "../../__tests__/delivered-correction-desk-double.js";
import { AUTHOR, NOW, SEEN, ScriptedClosure } from "../../__tests__/proposal-doubles.js";
import type { AdjustmentGestureExecutor } from "../../gestures/adjustment-gesture-executor.js";
import { DeliveredCorrectionExecutor } from "../../gestures/delivered-correction.executor.js";
import { ObservedCancellationExecutor } from "../../gestures/observed-cancellation.executor.js";
import { adjustmentProposalViewOf } from "../adjustment-proposal.view.js";

/**
 * Une proposition telle que « À valider » la montre : le motif nommé par la
 * liste de son geste, le payeur nommé par la lecture de la page, et, d'une
 * annulation constatée, l'étape de l'atelier et la marchandise figées.
 */

const observed = new ObservedCancellationExecutor(new ScriptedClosure());
const corrected = new DeliveredCorrectionExecutor(new ScriptedDeliveredDesk());

function stateOf(
  executor: AdjustmentGestureExecutor,
  draft: {
    readonly payload: GestureDocument;
    readonly seen: GestureDocument;
    readonly reasonCode: string;
    readonly reasonText: string;
  },
): AdjustmentProposalState {
  return AdjustmentProposal.propose({
    id: "prop_1",
    orderId: "ord_1",
    orderReference: "ORD-0042",
    act: {
      gesture: executor.gesture,
      payload: executor.readPayload(draft.payload),
      seen: executor.readSeen(draft.seen),
    },
    reason: executor.reasonOf(draft.reasonCode, draft.reasonText),
    proposedByStaffId: AUTHOR,
    proposedAt: NOW,
    intentKey: "intent-proposer",
  }).toSnapshot();
}

const names = (payerNames: ReadonlyMap<string, string>) => ({
  staffUserId: "fiche-lectrice",
  authors: StaffAuthors.none(),
  payerNames,
});

describe("adjustmentProposalViewOf", () => {
  it("nomme le motif par la liste du geste, et le payeur par la lecture de la page", () => {
    const state = stateOf(observed, {
      payload: {
        cause: "customer_absent",
        keptOrderId: null,
        notifyCustomer: false,
        workshopStage: "produced",
        goods: "returned_to_stock",
      },
      seen: { ...SEEN },
      reasonCode: "customer_absent",
      reasonText: "personne au comptoir",
    });

    const view = adjustmentProposalViewOf(
      state,
      observed,
      names(new Map([["ord_1", "Boulangerie du Port SARL"]])),
    );

    expect(view).toMatchObject({
      reasonCode: "customer_absent",
      reasonLabel: "Client absent",
      reason: "personne au comptoir",
      payerName: "Boulangerie du Port SARL",
      mine: false,
      act: {
        gesture: "observed_cancellation",
        cause: "customer_absent",
        workshopStage: "produced",
        goods: "returned_to_stock",
        seen: SEEN,
      },
    });
  });

  it("une proposition rangée sans l'étape ni la marchandise les montre à `null`", () => {
    const state = stateOf(observed, {
      payload: { cause: "duplicate", keptOrderId: "ord_2", notifyCustomer: true },
      seen: { ...SEEN },
      reasonCode: "duplicate",
      reasonText: "",
    });

    const view = adjustmentProposalViewOf(state, observed, names(new Map()));

    expect(view.act).toMatchObject({ workshopStage: null, goods: null, keptOrderId: "ord_2" });
    expect(view.reasonLabel).toBe("Doublon d'une autre commande");
  });

  it("un payeur que le commerce ne nomme pas reste `null`, jamais inventé", () => {
    const state = stateOf(observed, {
      payload: { cause: "customer_absent", keptOrderId: null, notifyCustomer: false },
      seen: { ...SEEN },
      reasonCode: "customer_absent",
      reasonText: "",
    });

    const view = adjustmentProposalViewOf(
      state,
      observed,
      names(new Map([["ord_autre", "Une autre société"]])),
    );

    expect(view.payerName).toBeNull();
  });

  it("le motif d'un autre geste se nomme par SA liste", () => {
    const state = stateOf(corrected, {
      payload: { departing: [{ sku: "CRO", quantity: 6 }] },
      seen: { ...DELIVERED_SEEN },
      reasonCode: "shortfall_not_declared",
      reasonText: "deux écrasés",
    });

    const view = adjustmentProposalViewOf(state, corrected, names(new Map()));

    expect(view).toMatchObject({
      reasonCode: "shortfall_not_declared",
      reasonLabel: "Manque non déclaré au départ",
      reason: "deux écrasés",
      act: { gesture: "delivered_correction" },
    });
  });

  it("l'appelant auteur voit sa proposition marquée `mine`", () => {
    const state = stateOf(observed, {
      payload: { cause: "customer_absent", keptOrderId: null, notifyCustomer: false },
      seen: { ...SEEN },
      reasonCode: "customer_absent",
      reasonText: "",
    });

    const view = adjustmentProposalViewOf(state, observed, {
      ...names(new Map()),
      staffUserId: AUTHOR,
    });

    expect(view.mine).toBe(true);
  });
});
