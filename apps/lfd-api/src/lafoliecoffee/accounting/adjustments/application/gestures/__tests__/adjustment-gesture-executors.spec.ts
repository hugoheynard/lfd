import { z } from "zod";

import { TechnicalError } from "../../../../../../platform/shared/errors/app-error.js";
import type { AdjustmentProposalView } from "@lfd/contracts";
import type { GestureResult } from "../../../domain/entities/adjustment-proposal.js";
import { ObservedCancellationReason } from "../../../domain/value-objects/observed-cancellation-reason.js";
import { ScriptedClosure } from "../../__tests__/proposal-doubles.js";
import {
  AdjustmentGestureExecutor,
  GestureDocumentUnreadableError,
  type GesturePreview,
} from "../adjustment-gesture-executor.js";
import {
  AdjustmentGestureExecutors,
  DuplicateAdjustmentGestureError,
  UnknownAdjustmentGestureError,
} from "../adjustment-gesture-executors.js";
import { ObservedCancellationExecutor } from "../observed-cancellation.executor.js";

/**
 * **Le registre des gestes validés à deux** : la proposition et la
 * validation y trouvent l'exécuteur du geste ; un geste inconnu est une
 * erreur technique, deux exécuteurs pour un geste une composition fausse.
 */

/** Un second exécuteur du même geste : seule la composition peut le produire. */
class Twin extends AdjustmentGestureExecutor {
  readonly gesture = "observed_cancellation";
  readonly label = "jumeau";
  readonly payloadSchema = z.record(z.string(), z.string());
  readonly seenSchema = z.record(z.string(), z.string());
  readonly reasonLabels = { duplicate: "jumeau" };
  reasonOf(): ObservedCancellationReason {
    return ObservedCancellationReason.of("duplicate", "");
  }
  preview(): Promise<
    GesturePreview<Readonly<Record<string, string>>, Readonly<Record<string, string>>>
  > {
    return Promise.resolve({ kind: "possible", seen: {} });
  }
  execute(): Promise<GestureResult> {
    return Promise.resolve({});
  }
  interrupts(): boolean {
    return false;
  }
  actViewOf(): AdjustmentProposalView["act"] {
    return {
      gesture: "observed_cancellation",
      cause: "duplicate",
      keptOrderId: null,
      notifyCustomer: false,
      seen: { regime: "free", totalCents: 0, capturedCents: 0 },
      workshopStage: null,
      goods: null,
    };
  }
}

describe("AdjustmentGestureExecutors", () => {
  const observed = new ObservedCancellationExecutor(new ScriptedClosure());

  it("rend l'exécuteur du geste", () => {
    expect(new AdjustmentGestureExecutors([observed]).of("observed_cancellation")).toBe(observed);
  });

  it("un geste inconnu est une erreur technique, qui le nomme", () => {
    const registry = new AdjustmentGestureExecutors([observed]);

    expect(() => registry.of("delivered_corrected")).toThrow(UnknownAdjustmentGestureError);
    let thrown: unknown = null;
    try {
      registry.of("delivered_corrected");
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(TechnicalError);
    expect(() => registry.of("delivered_corrected")).toThrow("« delivered_corrected »");
  });

  it("refuse deux exécuteurs pour le même geste", () => {
    expect(() => new AdjustmentGestureExecutors([observed, new Twin()])).toThrow(
      DuplicateAdjustmentGestureError,
    );
  });
});

describe("ObservedCancellationExecutor — la relecture par les schémas du geste", () => {
  const executor = new ObservedCancellationExecutor(new ScriptedClosure());

  it("relit un document conforme", () => {
    expect(
      executor.readPayload({ cause: "customer_absent", keptOrderId: null, notifyCustomer: false }),
    ).toEqual({ cause: "customer_absent", keptOrderId: null, notifyCustomer: false });
    expect(executor.readSeen({ regime: "due", totalCents: 5, capturedCents: 0 })).toEqual({
      regime: "due",
      totalCents: 5,
      capturedCents: 0,
    });
  });

  it.each([
    [{ cause: "bientôt", keptOrderId: null, notifyCustomer: false }],
    [{ cause: "customer_absent", keptOrderId: null }],
    [{ cause: "customer_absent", keptOrderId: null, notifyCustomer: false, extra: 1 }],
  ])("refuse un payload qui ne tient plus : %j", (payload) => {
    expect(() => executor.readPayload(payload)).toThrow(GestureDocumentUnreadableError);
  });

  it("refuse un seen en centimes non entiers", () => {
    expect(() => executor.readSeen({ regime: "paid", totalCents: 1.5, capturedCents: 0 })).toThrow(
      GestureDocumentUnreadableError,
    );
  });

  it("le motif est la cause : un autre code est refusé", () => {
    expect(executor.reasonOf("duplicate", "").describe()).toBe("Doublon d'une autre commande");
    expect(() => executor.reasonOf("scan_missed", "")).toThrow("n'est pas une cause");
  });
});
