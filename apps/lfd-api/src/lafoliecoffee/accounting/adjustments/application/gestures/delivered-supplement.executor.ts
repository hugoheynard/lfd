import {
  DELIVERED_SUPPLEMENT_REASON_LABELS,
  deliveredSupplementSeenSchema,
  supplementLinesSchema,
  type AdjustmentProposalView,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";
import { z } from "zod";

import { DeliveredSupplementDesk } from "../../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import type { GestureResult } from "../../domain/entities/adjustment-proposal.js";
import { DeliveredSupplementReason } from "../../domain/value-objects/delivered-supplement-reason.js";
import {
  AdjustmentGestureExecutor,
  type GestureExecution,
  type GesturePreview,
} from "./adjustment-gesture-executor.js";

/** Ce que propose un complément : les articles partis en plus. */
const deliveredSupplementPayloadSchema = z.strictObject({
  lines: supplementLinesSchema,
});

export type DeliveredSupplementPayload = z.infer<typeof deliveredSupplementPayloadSchema>;
export type DeliveredSupplementSeenDocument = z.infer<typeof deliveredSupplementSeenSchema>;

/**
 * **Le complément constaté après coup, troisième geste validé à deux**
 * (`plan-pointage-avant-facture.md`, § 35 révisé par le § 36) : il enveloppe
 * le guichet que les commandes publient, `DeliveredSupplementDesk`. Les
 * commandes rejugent, tarifent au jour de la passation de l'origine, comparent
 * `seen` hors verrou puis sous le verrou de l'origine, et écrivent la petite
 * commande née remise au nom de l'auteur. Aucun prestataire : rien
 * n'interrompt le geste, et une panne technique reprend seule.
 */
@Injectable()
export class DeliveredSupplementExecutor extends AdjustmentGestureExecutor<
  DeliveredSupplementPayload,
  DeliveredSupplementSeenDocument
> {
  readonly gesture = "supplement";
  readonly label = "complément constaté après coup";
  readonly payloadSchema = deliveredSupplementPayloadSchema;
  readonly seenSchema = deliveredSupplementSeenSchema;
  readonly reasonLabels = DELIVERED_SUPPLEMENT_REASON_LABELS;

  constructor(private readonly desk: DeliveredSupplementDesk) {
    super();
  }

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  reasonOf(reasonCode: string, reasonText: string): DeliveredSupplementReason {
    return DeliveredSupplementReason.of(reasonCode, reasonText);
  }

  async preview(
    orderId: string,
    payload: DeliveredSupplementPayload,
  ): Promise<GesturePreview<DeliveredSupplementSeenDocument, DeliveredSupplementPayload>> {
    const preview = await this.desk.preview(orderId, payload.lines);
    return preview.kind === "possible"
      ? { kind: "possible", seen: seenDocumentOf(preview.seen) }
      : preview;
  }

  /** Rend la commande de complément créée, plate : la validation la garde et la rend au rejeu. */
  async execute(
    execution: GestureExecution<DeliveredSupplementPayload, DeliveredSupplementSeenDocument>,
  ): Promise<GestureResult> {
    const reason = this.reasonOf(execution.reasonCode, execution.reasonText);
    const placed = await this.desk.close({
      originOrderId: execution.orderId,
      lines: execution.payload.lines,
      reasonCode: reason.code,
      reason: reason.describe(),
      staffUserId: execution.authorStaffId,
      proposalId: execution.proposalId,
      seen: execution.seen,
      intent: execution.intent,
    });
    return {
      supplementOrderId: placed.supplementOrderId,
      supplementOrderNumber: placed.supplementOrderNumber,
    };
  }

  /** Aucun prestataire : seules les erreurs techniques reprennent, sans être nommées ici. */
  interrupts(): boolean {
    return false;
  }

  actViewOf(
    payload: DeliveredSupplementPayload,
    seen: DeliveredSupplementSeenDocument,
  ): AdjustmentProposalView["act"] {
    return { gesture: "supplement", lines: payload.lines, seen };
  }
}

/** `seen` tel que la proposition le range : un document plat. */
function seenDocumentOf(seen: {
  readonly totalHtCents: number;
  readonly totalCents: number;
  readonly unitPrices: readonly { readonly sku: string; readonly unitPriceMillicents: number }[];
}): DeliveredSupplementSeenDocument {
  return {
    totalHtCents: seen.totalHtCents,
    totalCents: seen.totalCents,
    unitPrices: seen.unitPrices.map(({ sku, unitPriceMillicents }) => ({
      sku,
      unitPriceMillicents,
    })),
  };
}
