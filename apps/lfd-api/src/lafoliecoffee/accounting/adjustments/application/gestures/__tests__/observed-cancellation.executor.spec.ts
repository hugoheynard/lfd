import { SEEN, ScriptedClosure } from "../../__tests__/proposal-doubles.js";
import {
  GestureDocumentUnreadableError,
  GestureReasonUnknownError,
} from "../adjustment-gesture-executor.js";
import { ObservedCancellationExecutor } from "../observed-cancellation.executor.js";

/**
 * L'annulation constatée dans le registre de la validation à deux : ce que
 * « À valider » en montre — l'étape de l'atelier et la marchandise vues par
 * l'aperçu, figées dans le `payload` à la proposition, et le libellé de la
 * cause.
 */

const REQUESTED = { cause: "customer_absent", keptOrderId: null, notifyCustomer: false } as const;

function harness() {
  const closure = new ScriptedClosure();
  return { closure, executor: new ObservedCancellationExecutor(closure) };
}

describe("ObservedCancellationExecutor — ce que la proposition fige", () => {
  it("l'aperçu rend le `payload` complété de l'étape de l'atelier et de la marchandise vues", async () => {
    const { closure, executor } = harness();
    closure.answer = {
      kind: "closable",
      outcome: { seen: SEEN, refundCents: 0, closesCollection: true, carriesVoucher: false },
      workshop: { workshopStage: "packed", packedAt: new Date(1_900_000_000_000) },
      goods: "set_aside",
    };

    const preview = await executor.preview("ord_1", executor.readPayload({ ...REQUESTED }));

    expect(preview).toEqual({
      kind: "possible",
      seen: SEEN,
      payload: { ...REQUESTED, workshopStage: "packed", goods: "set_aside" },
    });
  });

  it("un aperçu refusé rend le refus tel quel, sans `payload`", async () => {
    const { closure, executor } = harness();
    closure.answer = { kind: "refused", code: "orders.observed.handed_over", message: "remise" };

    expect(await executor.preview("ord_1", executor.readPayload({ ...REQUESTED }))).toEqual({
      kind: "refused",
      code: "orders.observed.handed_over",
      message: "remise",
    });
  });

  it("une proposition rangée sans l'étape ni la marchandise se relit telle quelle, et se montre à `null`", () => {
    const { executor } = harness();

    const payload = executor.readPayload({ ...REQUESTED });

    expect(payload).toEqual(REQUESTED);
    expect(executor.actViewOf(payload, executor.readSeen({ ...SEEN }))).toEqual({
      gesture: "observed_cancellation",
      ...REQUESTED,
      seen: SEEN,
      workshopStage: null,
      goods: null,
    });
  });

  it("une étape de l'atelier hors de la liste ne se relit pas", () => {
    const { executor } = harness();

    expect(() => executor.readPayload({ ...REQUESTED, workshopStage: "baked" })).toThrow(
      GestureDocumentUnreadableError,
    );
  });

  it("le libellé du motif est celui de la cause ; un code inconnu est une erreur technique", () => {
    const { executor } = harness();

    expect(executor.reasonLabelOf("customer_absent")).toBe("Client absent");
    expect(executor.reasonLabelOf("duplicate")).toBe("Doublon d'une autre commande");
    expect(executor.reasonLabelOf("other")).toBe("Autre");
    expect(() => executor.reasonLabelOf("scan_missed")).toThrow(GestureReasonUnknownError);
    expect(() => executor.reasonLabelOf("toString")).toThrow(GestureReasonUnknownError);
  });
});
