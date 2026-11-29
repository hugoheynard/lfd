import {
  DELIVERED_CORRECTION_REASON_LABELS,
  deliveredCorrectionSeenSchema,
  deliveredQuantitiesSchema,
  type AdjustmentProposalView,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { DeliveredCorrectionDesk } from "../../../../delivery-notes/domain/ports/delivered-correction.desk.js";
import type { GestureResult } from "../../domain/entities/adjustment-proposal.js";
import { DeliveredCorrectionReason } from "../../domain/value-objects/delivered-correction-reason.js";
import {
  AdjustmentGestureExecutor,
  type GestureExecution,
  type GesturePreview,
} from "./adjustment-gesture-executor.js";

/** Ce que propose un livré corrigé : ce qui est vraiment parti, article par article. */
const deliveredCorrectionPayloadSchema = z.strictObject({
  departing: deliveredQuantitiesSchema,
});

export type DeliveredCorrectionPayload = z.infer<typeof deliveredCorrectionPayloadSchema>;
export type DeliveredCorrectionSeenDocument = z.infer<typeof deliveredCorrectionSeenSchema>;

/**
 * **Le livré corrigé, second geste validé à deux**
 * (`plan-pointage-avant-facture.md`, §§ 33 et 34) : il enveloppe le guichet
 * que les bons de livraison publient, `DeliveredCorrectionDesk`. Le bon
 * rejuge, compare `seen` sous le verrou de la commande, réécrit le bon remis
 * et corrige le solde au nom de l'auteur. Aucun prestataire : rien
 * n'interrompt le geste, et une panne technique reprend seule.
 */
@Injectable()
export class DeliveredCorrectionExecutor extends AdjustmentGestureExecutor<
  DeliveredCorrectionPayload,
  DeliveredCorrectionSeenDocument
> {
  readonly gesture = "delivered_correction";
  readonly label = "livré corrigé";
  readonly payloadSchema = deliveredCorrectionPayloadSchema;
  readonly seenSchema = deliveredCorrectionSeenSchema;
  readonly reasonLabels = DELIVERED_CORRECTION_REASON_LABELS;

  constructor(private readonly desk: DeliveredCorrectionDesk) {
    super();
  }

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  reasonOf(reasonCode: string, reasonText: string): DeliveredCorrectionReason {
    return DeliveredCorrectionReason.of(reasonCode, reasonText);
  }

  async preview(
    orderId: string,
    payload: DeliveredCorrectionPayload,
  ): Promise<GesturePreview<DeliveredCorrectionSeenDocument, DeliveredCorrectionPayload>> {
    const preview = await this.desk.preview(orderId, payload.departing);
    return preview.kind === "correctable"
      ? { kind: "possible", seen: { ...preview.seen } }
      : preview;
  }

  /** Rend un résultat vide : le bon corrigé est celui de la commande de la proposition. */
  async execute(
    execution: GestureExecution<DeliveredCorrectionPayload, DeliveredCorrectionSeenDocument>,
  ): Promise<GestureResult> {
    const reason = this.reasonOf(execution.reasonCode, execution.reasonText);
    await this.desk.close({
      orderId: execution.orderId,
      departing: execution.payload.departing,
      reasonCode: reason.code,
      reason: reason.describe(),
      staffUserId: execution.authorStaffId,
      proposalId: execution.proposalId,
      seen: execution.seen,
      intent: execution.intent,
    });
    return {};
  }

  /** Aucun prestataire : seules les erreurs techniques reprennent, sans être nommées ici. */
  interrupts(): boolean {
    return false;
  }

  actViewOf(
    payload: DeliveredCorrectionPayload,
    seen: DeliveredCorrectionSeenDocument,
  ): AdjustmentProposalView["act"] {
    return { gesture: "delivered_correction", departing: payload.departing, seen };
  }
}
