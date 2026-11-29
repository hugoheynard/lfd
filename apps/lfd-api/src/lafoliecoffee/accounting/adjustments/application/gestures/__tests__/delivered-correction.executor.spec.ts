import { DepartureSourcesConflictError } from "../../../../../delivery-notes/application/services/departure-sources.js";
import { DeliveredCorrectionRefusedError } from "../../../../../delivery-notes/domain/errors/delivered-correction-errors.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import {
  DELIVERED_SEEN,
  ScriptedDeliveredDesk,
} from "../../__tests__/delivered-correction-desk-double.js";
import { executionFailureOf } from "../execution-failure.js";
import { DeliveredCorrectionExecutor } from "../delivered-correction.executor.js";

/**
 * Le livré corrigé dans le registre de la validation à deux
 * (`plan-pointage-avant-facture.md`, § 33, « Dans la validation à deux ») :
 * il enveloppe le guichet des bons de livraison, et rien ne l'interrompt.
 */

const DEPARTING = [{ sku: "CRO", quantity: 6 }];

function harness() {
  const desk = new ScriptedDeliveredDesk();
  return { desk, executor: new DeliveredCorrectionExecutor(desk) };
}

describe("DeliveredCorrectionExecutor", () => {
  it("l'aperçu rend le `seen` du guichet, ou son refus tel quel", async () => {
    const { desk, executor } = harness();

    expect(await executor.preview("ord_1", { departing: DEPARTING })).toEqual({
      kind: "possible",
      seen: DELIVERED_SEEN,
    });
    desk.answer = {
      kind: "refused",
      code: "delivery_notes.correction.engaged",
      message: "facturée",
    };
    expect(await executor.preview("ord_1", { departing: DEPARTING })).toEqual({
      kind: "refused",
      code: "delivery_notes.correction.engaged",
      message: "facturée",
    });
    expect(desk.previews).toEqual([
      { orderId: "ord_1", departing: DEPARTING },
      { orderId: "ord_1", departing: DEPARTING },
    ]);
  });

  it("le geste passe au guichet l'auteur, la proposition, le motif en toutes lettres et l'intention", async () => {
    const { desk, executor } = harness();
    const intent = { actorId: "proposal:prop_1", key: "proposal:prop_1" };

    const result = await executor.execute({
      proposalId: "prop_1",
      orderId: "ord_1",
      payload: { departing: DEPARTING },
      seen: DELIVERED_SEEN,
      reasonCode: "shortfall_not_declared",
      reasonText: "deux écrasés",
      authorStaffId: "fiche-auteur",
      intent,
    });

    expect(result).toEqual({});
    expect(desk.requests).toEqual([
      {
        orderId: "ord_1",
        departing: DEPARTING,
        reasonCode: "shortfall_not_declared",
        reason: "Manque non déclaré au départ — deux écrasés",
        staffUserId: "fiche-auteur",
        proposalId: "prop_1",
        seen: DELIVERED_SEEN,
        intent,
      },
    ]);
  });

  it("un motif hors liste refuse avant le guichet", async () => {
    const { desk, executor } = harness();

    await expect(
      executor.execute({
        proposalId: "prop_1",
        orderId: "ord_1",
        payload: { departing: DEPARTING },
        seen: DELIVERED_SEEN,
        reasonCode: "customer_absent",
        reasonText: "",
        authorStaffId: "fiche-auteur",
        intent: { actorId: "a", key: "k" },
      }),
    ).rejects.toThrow(AdjustmentReasonInvalidError);
    expect(desk.requests).toEqual([]);
  });

  it("un refus du guichet fait échouer la proposition ; une panne technique la remet en attente", () => {
    const { executor } = harness();

    expect(
      executionFailureOf(
        new DeliveredCorrectionRefusedError("ORD-1", { kind: "engaged" }),
        executor,
      ).kind,
    ).toBe("refused");
    expect(executionFailureOf(new DepartureSourcesConflictError(["ord_1"]), executor).kind).toBe(
      "interrupted",
    );
    expect(executor.interrupts()).toBe(false);
  });

  it("relit son document : un livré qui double un article ne se relit pas", () => {
    const { executor } = harness();

    expect(() =>
      executor.readPayload({
        departing: [
          { sku: "CRO", quantity: 1 },
          { sku: "CRO", quantity: 2 },
        ],
      }),
    ).toThrow();
    expect(executor.readSeen({ ...DELIVERED_SEEN })).toEqual(DELIVERED_SEEN);
  });

  it("montre à « À valider » le livré et les deux totaux", () => {
    const { executor } = harness();

    expect(executor.actViewOf({ departing: DEPARTING }, DELIVERED_SEEN)).toEqual({
      gesture: "delivered_correction",
      departing: DEPARTING,
      seen: DELIVERED_SEEN,
    });
  });
});
