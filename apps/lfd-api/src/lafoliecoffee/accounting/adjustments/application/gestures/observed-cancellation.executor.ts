import {
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  OBSERVED_CANCELLATION_CAUSES,
  OBSERVED_CANCELLATION_GOODS,
  OBSERVED_CANCELLATION_WORKSHOP_STAGES,
  observedCancellationSeenSchema,
  type AdjustmentProposalView,
  type ObservedCancellationCause,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import {
  OrderCancellationPaymentInProgressError,
  OrderCancellationProviderUnavailableError,
} from "../../../../orders/cancellation/domain/errors/order-cancellation-errors.js";
import { ObservedOrderClosure } from "../../../../orders/cancellation/domain/ports/observed-order-closure.js";
import type { GestureResult } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentReasonInvalidError } from "../../domain/errors/adjustment-errors.js";
import { ObservedCancellationReason } from "../../domain/value-objects/observed-cancellation-reason.js";
import {
  AdjustmentGestureExecutor,
  type GestureExecution,
  type GesturePreview,
} from "./adjustment-gesture-executor.js";

/**
 * Ce que propose une annulation constatée — le motif est sa cause. L'étape de
 * l'atelier et la marchandise sont celles que l'aperçu a vues à la
 * proposition, figées pour « À valider » et jamais comparées ; facultatives,
 * pour qu'une proposition rangée sans elles se relise telle quelle.
 */
const observedCancellationPayloadSchema = z.strictObject({
  cause: z.enum(OBSERVED_CANCELLATION_CAUSES),
  keptOrderId: z.string().min(1).nullable(),
  notifyCustomer: z.boolean(),
  workshopStage: z.enum(OBSERVED_CANCELLATION_WORKSHOP_STAGES).exactOptional(),
  goods: z.enum(OBSERVED_CANCELLATION_GOODS).exactOptional(),
});

export type ObservedCancellationPayload = z.infer<typeof observedCancellationPayloadSchema>;
export type ObservedCancellationSeenDocument = z.infer<typeof observedCancellationSeenSchema>;

/**
 * **L'annulation constatée, premier geste validé à deux**
 * (`plan-pointage-avant-facture.md`, §§ 29 et 30) : elle enveloppe le port que
 * l'annulation publie, `ObservedOrderClosure`. Le commerce rejuge, compare
 * `seen` avant Stripe puis sous verrou, et annule au nom de l'auteur ; le
 * client n'est prévenu que si la proposition le demande.
 */
@Injectable()
export class ObservedCancellationExecutor extends AdjustmentGestureExecutor<
  ObservedCancellationPayload,
  ObservedCancellationSeenDocument
> {
  readonly gesture = "observed_cancellation";
  readonly label = "annulation constatée";
  readonly payloadSchema = observedCancellationPayloadSchema;
  readonly seenSchema = observedCancellationSeenSchema;
  readonly reasonLabels = OBSERVED_CANCELLATION_CAUSE_LABELS;

  constructor(private readonly closure: ObservedOrderClosure) {
    super();
  }

  /** @throws {AdjustmentReasonInvalidError} un motif qui n'est pas une cause, ou un texte trop long. */
  reasonOf(reasonCode: string, reasonText: string): ObservedCancellationReason {
    return ObservedCancellationReason.of(causeOf(reasonCode), reasonText);
  }

  /** Rend le `payload` complété de l'étape de l'atelier et de la marchandise vues. */
  async preview(
    orderId: string,
    payload: ObservedCancellationPayload,
  ): Promise<GesturePreview<ObservedCancellationSeenDocument, ObservedCancellationPayload>> {
    const preview = await this.closure.preview(orderId, payload.cause, payload.keptOrderId);
    return preview.kind === "closable"
      ? {
          kind: "possible",
          seen: { ...preview.outcome.seen },
          payload: {
            ...payload,
            workshopStage: preview.workshop.workshopStage,
            goods: preview.goods,
          },
        }
      : preview;
  }

  /** Rend un résultat vide : la commande annulée est celle de la proposition. */
  async execute(
    execution: GestureExecution<ObservedCancellationPayload, ObservedCancellationSeenDocument>,
  ): Promise<GestureResult> {
    await this.closure.close({
      orderId: execution.orderId,
      cause: execution.payload.cause,
      keptOrderId: execution.payload.keptOrderId,
      reasonText: this.reasonOf(execution.reasonCode, execution.reasonText).describe(),
      staffUserId: execution.authorStaffId,
      notifyCustomer: execution.payload.notifyCustomer,
      seen: execution.seen,
      intent: execution.intent,
    });
    return {};
  }

  /**
   * Le prestataire de carte indisponible, un paiement encore en vol : le
   * geste reprendra (§ 30, S5). `OrderCancellationNotRecordedError` — Stripe a
   * agi, la base n'a rien écrit — est une erreur technique : elle reprend
   * aussi, sans être nommée ici.
   */
  interrupts(error: unknown): boolean {
    return (
      error instanceof OrderCancellationProviderUnavailableError ||
      error instanceof OrderCancellationPaymentInProgressError
    );
  }

  actViewOf(
    payload: ObservedCancellationPayload,
    seen: ObservedCancellationSeenDocument,
  ): AdjustmentProposalView["act"] {
    return {
      gesture: "observed_cancellation",
      cause: payload.cause,
      keptOrderId: payload.keptOrderId,
      notifyCustomer: payload.notifyCustomer,
      seen,
      workshopStage: payload.workshopStage ?? null,
      goods: payload.goods ?? null,
    };
  }
}

/** @throws {AdjustmentReasonInvalidError} hors de la liste des causes. */
function causeOf(reasonCode: string): ObservedCancellationCause {
  const cause = OBSERVED_CANCELLATION_CAUSES.find((known) => known === reasonCode);
  if (cause === undefined) {
    throw new AdjustmentReasonInvalidError(
      `Le motif « ${reasonCode} » n'est pas une cause d'annulation constatée : choisissez « client absent », « ni livrée ni remise par nous » ou « doublon ».`,
    );
  }
  return cause;
}
