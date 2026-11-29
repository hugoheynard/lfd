import {
  GestureInFlightError,
  IntentKeyReusedError,
} from "../../../../../../platform/intent/intent-errors.js";
import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../../../platform/shared/errors/app-error.js";
import {
  OrderCancellationNotRecordedError,
  OrderCancellationPaymentInProgressError,
  OrderCancellationProviderUnavailableError,
} from "../../../../../orders/cancellation/domain/errors/order-cancellation-errors.js";
import { ScriptedClosure } from "../../__tests__/proposal-doubles.js";
import { executionFailureOf } from "../execution-failure.js";
import { ObservedCancellationExecutor } from "../observed-cancellation.executor.js";

/** La liste FERMÉE du § 30 S5 : ce que chaque erreur du geste fait de la proposition. */
class Refused extends BusinessError {
  constructor() {
    super("orders.refused", "Déjà facturée.");
  }
}
class Invalid extends DomainError {
  constructor() {
    super("orders.invalid", "Motif vide.");
  }
}
class Down extends TechnicalError {
  constructor() {
    super("db.down", "Base absente.");
  }
}

const executor = new ObservedCancellationExecutor(new ScriptedClosure());

describe("executionFailureOf", () => {
  it("une erreur d'intention : aucune transition", () => {
    expect(executionFailureOf(new GestureInFlightError(), executor)).toEqual({ kind: "in_flight" });
    expect(executionFailureOf(new IntentKeyReusedError(), executor)).toEqual({ kind: "mismatch" });
  });

  it.each([
    ["le prestataire indisponible", new OrderCancellationProviderUnavailableError("o")],
    ["un paiement en vol", new OrderCancellationPaymentInProgressError("o")],
    ["Stripe a agi, la base n'a rien écrit", new OrderCancellationNotRecordedError("o", null)],
    ["une erreur technique", new Down()],
    ["une erreur hors du modèle", new Error("socket")],
  ])("une panne (%s) rend l'attente", (_, error) => {
    expect(executionFailureOf(error, executor)).toEqual({ kind: "interrupted" });
  });

  it("tout autre refus du propriétaire clôt sur son message", () => {
    expect(executionFailureOf(new Refused(), executor)).toEqual({
      kind: "refused",
      message: "Déjà facturée.",
    });
    expect(executionFailureOf(new Invalid(), executor)).toEqual({
      kind: "refused",
      message: "Motif vide.",
    });
  });

  it("sans exécuteur (geste inconnu), seules les erreurs du modèle sont des refus", () => {
    expect(executionFailureOf(new OrderCancellationProviderUnavailableError("o"), null)).toEqual({
      kind: "refused",
      message: new OrderCancellationProviderUnavailableError("o").message,
    });
  });
});
