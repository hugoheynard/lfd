import {
  DELIVERED_REVIEW_REASON_LABELS,
  deliveredReviewInputSchema,
  deliveredReviewSeenSchema,
  type AdjustmentProposalView,
  type DeliveredReviewLineReasonPayload,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";

import { DeliveredReviewDesk } from "../../../../delivery-notes/domain/ports/delivered-review.desk.js";
import type { DeliveredReviewSaid } from "../../../../delivery-notes/domain/services/delivered-review-lines.js";
import { changesGestures } from "../../../../delivery-notes/domain/services/review-gestures-seen.js";
import type { DeliveredReviewSeen } from "../../../../delivery-notes/domain/services/delivered-review-outcome.js";
import {
  LegacyGestureProposalError,
  LegacyReviewGesturesError,
} from "../../domain/errors/legacy-gesture-errors.js";
import type { GestureResult } from "../../domain/entities/adjustment-proposal.js";
import {
  DeliveredReviewReason,
  type LineReason,
} from "../../domain/value-objects/delivered-review-reason.js";
import type { KeptOriginal } from "../../domain/events/proposal.events.js";
import {
  AdjustmentGestureExecutor,
  type GestureExecution,
  type GesturePreview,
} from "./adjustment-gesture-executor.js";

export type DeliveredReviewPayload = z.infer<typeof deliveredReviewInputSchema>;
export type DeliveredReviewSeenDocument = z.infer<typeof deliveredReviewSeenSchema>;

/**
 * **« Revoir le bon remis », cinquième geste validé à deux**
 * (`plan-revoir-le-bon-remis.md`, §§ 2.6 à 2.8) : il enveloppe le guichet que
 * les bons de livraison publient, `DeliveredReviewDesk`, qui compose le livré
 * corrigé, les remplacements et le complément en une seule unité. Le motif
 * commun est celui de la proposition ; chaque ligne peut porter le sien,
 * rangé dans le `payload` et gardé par la trace (`lineReasonsOf`). Aucun
 * prestataire : rien n'interrompt le geste.
 */
@Injectable()
export class DeliveredReviewExecutor extends AdjustmentGestureExecutor<
  DeliveredReviewPayload,
  DeliveredReviewSeenDocument
> {
  readonly gesture = "delivered_review";
  readonly label = "bon remis revu";
  readonly payloadSchema = deliveredReviewInputSchema;
  readonly seenSchema = deliveredReviewSeenSchema;
  readonly reasonLabels = DELIVERED_REVIEW_REASON_LABELS;

  constructor(private readonly desk: DeliveredReviewDesk) {
    super();
  }

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  reasonOf(reasonCode: string, reasonText: string): DeliveredReviewReason {
    return DeliveredReviewReason.of(reasonCode, reasonText);
  }

  /**
   * Les motifs propres, jugés chacun ; une ligne sans le sien porte le motif commun.
   *
   * @throws {AdjustmentReasonInvalidError} un motif propre hors liste, ou « Autre » sans texte.
   */
  /** Les remplacements laissés au client, que le fait de la validation nomme. */
  override keptOriginalsOf(payload: DeliveredReviewPayload): readonly KeptOriginal[] {
    // Un laissé sans quantité est refusé par le guichet avant toute proposition.
    return payload.replacements.flatMap((line) =>
      !line.originalKept || line.replacedQuantity === null
        ? []
        : [
            {
              replacedSku: line.replacedSku,
              replacedQuantity: line.replacedQuantity,
              replacementSku: line.replacementSku,
              replacementQuantity: line.replacementQuantity,
            },
          ],
    );
  }

  override lineReasonsOf(payload: DeliveredReviewPayload): readonly LineReason[] {
    return [
      ...payload.corrections.map((line) => lineReasonOf("correction", line.sku, line.reason)),
      ...payload.replacements.map((line) =>
        lineReasonOf("replacement", line.replacedSku, line.reason),
      ),
      ...payload.extras.map((line) => lineReasonOf("extra", line.sku, line.reason)),
    ].filter((line): line is LineReason => line !== null);
  }

  override changesGestures(seen: DeliveredReviewSeenDocument): boolean {
    return changesGestures(seen);
  }

  override otherOrdersOf(payload: DeliveredReviewPayload): readonly string[] {
    return payload.movedGestureOrders ?? [];
  }

  async preview(
    orderId: string,
    payload: DeliveredReviewPayload,
  ): Promise<GesturePreview<DeliveredReviewSeenDocument, DeliveredReviewPayload>> {
    const legacy = legacyRefusalOf(payload);
    if (legacy !== null) {
      return legacy;
    }
    const preview = await this.desk.preview(orderId, reviewOf(payload));
    return preview.kind === "possible"
      ? { kind: "possible", seen: seenDocumentOf(preview.seen) }
      : preview;
  }

  /**
   * Rend le complément créé, s'il y en a un : la validation le garde et le rend au rejeu.
   *
   * @throws {LegacyGestureProposalError} une proposition d'avant `noteGestures` qui porte un geste.
   */
  async execute(
    execution: GestureExecution<DeliveredReviewPayload, DeliveredReviewSeenDocument>,
  ): Promise<GestureResult> {
    if (execution.payload.gestures !== undefined) {
      throw new LegacyGestureProposalError();
    }
    const reason = this.reasonOf(execution.reasonCode, execution.reasonText);
    const closed = await this.desk.close({
      orderId: execution.orderId,
      review: reviewOf(execution.payload),
      reasonCode: reason.code,
      reason: reason.describe(),
      staffUserId: execution.authorStaffId,
      proposalId: execution.proposalId,
      seen: execution.seen,
      intent: execution.intent,
    });
    return {
      supplementOrderId: closed.supplementOrderId,
      supplementOrderNumber: closed.supplementOrderNumber,
    };
  }

  /** Aucun prestataire : seules les erreurs techniques reprennent, sans être nommées ici. */
  interrupts(): boolean {
    return false;
  }

  actViewOf(
    payload: DeliveredReviewPayload,
    seen: DeliveredReviewSeenDocument,
  ): AdjustmentProposalView["act"] {
    return {
      gesture: "delivered_review",
      corrections: payload.corrections,
      replacements: payload.replacements,
      extras: payload.extras,
      ...(payload.noteGestures === undefined ? {} : { noteGestures: payload.noteGestures }),
      ...(payload.movedGestureOrders === undefined
        ? {}
        : { movedGestureOrders: payload.movedGestureOrders }),
      ...(payload.gestures === undefined ? {} : { gestures: payload.gestures }),
      replacementPricing: payload.replacementPricing,
      seen,
    };
  }
}

function lineReasonOf(
  part: LineReason["part"],
  sku: string,
  reason: DeliveredReviewLineReasonPayload | null,
): LineReason | null {
  if (reason === null) {
    return null;
  }
  const judged = DeliveredReviewReason.of(reason.code, reason.text, { part, sku });
  return { part, sku, reasonCode: judged.code, reason: judged.describe() };
}

/** La saisie, telle que les bons de livraison la lisent : sans ses motifs. */
export function reviewOf(payload: DeliveredReviewPayload): DeliveredReviewSaid {
  return {
    corrections: payload.corrections.map(({ sku, delivered }) => ({ sku, delivered })),
    replacements: payload.replacements.map((line) => ({
      replaced: { sku: line.replacedSku, quantity: line.replacedQuantity },
      originalKept: line.originalKept,
      pricing: line.pricing,
      replacement: {
        sku: line.replacementSku,
        quantity: line.replacementQuantity,
        saleUnit: line.replacementSaleUnit,
      },
    })),
    extras: payload.extras.map(({ sku, quantity, saleUnit }) => ({ sku, quantity, saleUnit })),
    // Absent et vide ne se confondent pas : absent garde les gestes du bon, `[]` les retire.
    ...(payload.noteGestures === undefined
      ? {}
      : {
          noteGestures: payload.noteGestures.map((line) => ({
            sku: line.sku,
            quantity: line.quantity,
            mode: line.mode,
            value: line.value,
            reasonCode: line.reasonCode,
            reasonNote: line.reasonNote,
          })),
        }),
    ...(payload.movedGestureOrders === undefined
      ? {}
      : { movedGestureOrders: [...payload.movedGestureOrders] }),
    replacementPricing: payload.replacementPricing,
  };
}

/** L'ancien champ `gestures`, reçu d'une page ouverte avant la bascule : toujours refusé. */
export function legacyRefusalOf(payload: {
  readonly gestures?: DeliveredReviewPayload["gestures"];
}): { readonly kind: "refused"; readonly code: string; readonly message: string } | null {
  if (payload.gestures === undefined) {
    return null;
  }
  const { code, message } = new LegacyReviewGesturesError();
  return { kind: "refused", code, message };
}

/**
 * `seen` tel que la proposition le range : un document plat, sans tableau en
 * lecture seule. Les gestes n'y sont que s'il y en a : sans eux, c'est le
 * document d'avant. `gestureSupplement` reste `null` — aucune revue n'en écrit plus.
 */
export function seenDocumentOf(seen: DeliveredReviewSeen): DeliveredReviewSeenDocument {
  return {
    correction: seen.correction === null ? null : { ...seen.correction },
    supplement: supplementSeenDocumentOf(seen.supplement),
    extrasSupplement: supplementSeenDocumentOf(seen.extrasSupplement),
    gestureSupplement: null,
    ...(seen.noteGestures === undefined
      ? {}
      : {
          noteGestures: {
            before: seen.noteGestures.before.map((gesture) => ({ ...gesture })),
            after: seen.noteGestures.after.map((gesture) => ({ ...gesture })),
          },
        }),
    ...(seen.movedGestureOrders === undefined
      ? {}
      : { movedGestureOrders: seen.movedGestureOrders.map((order) => ({ ...order })) }),
    ceilingCents: seen.ceilingCents,
    replacementPricing: seen.replacementPricing,
  };
}

/** Un complément vu, en document plat ; `null` : aucun. */
function supplementSeenDocumentOf(
  seen: {
    readonly totalHtCents: number;
    readonly totalCents: number;
    readonly unitPrices: readonly { readonly sku: string; readonly unitPriceMillicents: number }[];
  } | null,
) {
  return seen === null
    ? null
    : {
        totalHtCents: seen.totalHtCents,
        totalCents: seen.totalCents,
        unitPrices: seen.unitPrices.map(({ sku, unitPriceMillicents }) => ({
          sku,
          unitPriceMillicents,
        })),
      };
}
