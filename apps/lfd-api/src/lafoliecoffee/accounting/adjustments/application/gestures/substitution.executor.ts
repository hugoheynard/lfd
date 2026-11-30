import {
  isSingleStoredSubstitution,
  SUBSTITUTION_REASON_LABELS,
  substitutionLinesOf,
  substitutionStoredPayloadSchema,
  substitutionStoredSeenSchema,
  type AdjustmentProposalView,
  type SubstitutionReadPricing,
} from "@lfd/contracts";
import { Injectable } from "@nestjs/common";
import type { z } from "zod";

import {
  SubstitutionDesk,
  type SubstitutionArticles,
} from "../../../../delivery-notes/domain/ports/substitution.desk.js";
import type { SubstitutionSeen } from "../../../../delivery-notes/domain/services/substitution-outcome.js";
import type { GestureResult } from "../../domain/entities/adjustment-proposal.js";
import { SubstitutionReason } from "../../domain/value-objects/substitution-reason.js";
import {
  AdjustmentGestureExecutor,
  GestureDocumentUnreadableError,
  type GestureExecution,
  type GesturePreview,
} from "./adjustment-gesture-executor.js";

/**
 * Ce que propose un remplacement, relu : ses lignes — ou la forme à une ligne,
 * le remplacé et le remplaçant à la racine —, et le prix, absent sur une
 * proposition d'avant le choix (`legacy_ceiling`).
 */
const substitutionPayloadSchema = substitutionStoredPayloadSchema;

export type SubstitutionPayload = z.infer<typeof substitutionPayloadSchema>;
export type SubstitutionSeenDocument = z.infer<typeof substitutionStoredSeenSchema>;

/**
 * **Le remplacement d'un article, quatrième geste validé à deux**
 * (`le-pointage-et-les-rattrapages.md`, partie 7, révisé par le § 36) : il
 * enveloppe le guichet que les bons de livraison publient, `SubstitutionDesk`.
 * Les bons rejugent la correction, les commandes le complément, et le
 * remplacement compare `seen` sous le verrou de la commande avant d'écrire
 * les deux dans une seule unité, au nom de l'auteur. Aucun prestataire : rien
 * n'interrompt le geste, et une panne technique reprend seule.
 */
@Injectable()
export class SubstitutionExecutor extends AdjustmentGestureExecutor<
  SubstitutionPayload,
  SubstitutionSeenDocument
> {
  readonly gesture = "substitution";
  readonly label = "article remplacé";
  readonly payloadSchema = substitutionPayloadSchema;
  readonly seenSchema = substitutionStoredSeenSchema;
  readonly reasonLabels = SUBSTITUTION_REASON_LABELS;

  constructor(private readonly desk: SubstitutionDesk) {
    super();
  }

  /** @throws {AdjustmentReasonInvalidError} hors liste, « Autre » sans texte, ou un texte trop long. */
  reasonOf(reasonCode: string, reasonText: string): SubstitutionReason {
    return SubstitutionReason.of(reasonCode, reasonText);
  }

  async preview(
    orderId: string,
    payload: SubstitutionPayload,
  ): Promise<GesturePreview<SubstitutionSeenDocument, SubstitutionPayload>> {
    const preview = await this.desk.preview(orderId, articlesOf(payload), pricingOf(payload));
    return preview.kind === "possible"
      ? { kind: "possible", seen: seenDocumentOf(preview.seen) }
      : preview;
  }

  /** Rend la commande de complément créée, plate : la validation la garde et la rend au rejeu. */
  async execute(
    execution: GestureExecution<SubstitutionPayload, SubstitutionSeenDocument>,
  ): Promise<GestureResult> {
    const reason = this.reasonOf(execution.reasonCode, execution.reasonText);
    const placed = await this.desk.close({
      orderId: execution.orderId,
      articles: articlesOf(execution.payload),
      singleStored: isSingleStoredSubstitution(execution.payload),
      reasonCode: reason.code,
      reason: reason.describe(),
      staffUserId: execution.authorStaffId,
      proposalId: execution.proposalId,
      pricing: pricingOf(execution.payload),
      seen: seenOf(execution.seen),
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
    payload: SubstitutionPayload,
    seen: SubstitutionSeenDocument,
  ): AdjustmentProposalView["act"] {
    const lines = substitutionLinesOf(payload);
    const [first] = lines;
    if (first === undefined) {
      throw new GestureDocumentUnreadableError(this.gesture, "payload", "aucune ligne");
    }
    return {
      gesture: "substitution",
      lines,
      replaced: first.replaced,
      replacement: first.replacement,
      seen,
    };
  }
}

/** Les lignes, quelle que soit la forme rangée. */
function articlesOf(payload: SubstitutionPayload): SubstitutionArticles {
  return { lines: substitutionLinesOf(payload) };
}

/** Le prix rangé ; la relecture lit `legacy_ceiling` une proposition d'avant le choix. */
function pricingOf(payload: SubstitutionPayload): SubstitutionReadPricing {
  return payload.pricing;
}

/** `seen` relu, ses parties dans leur forme relue : le sujet d'une proposition d'avant le choix en dépend. */
function seenOf(seen: SubstitutionSeenDocument): SubstitutionSeen {
  return {
    correction: seen.correction,
    supplement: seen.supplement,
    ceilingCents: seen.ceilingCents,
    pricing: seen.pricing,
  };
}

/** `seen` tel que la proposition le range : un document plat, sans tableau en lecture seule. */
function seenDocumentOf(seen: SubstitutionSeen): SubstitutionSeenDocument {
  return {
    correction: {
      billableBeforeCents: seen.correction.billableBeforeCents,
      billableAfterCents: seen.correction.billableAfterCents,
    },
    supplement: {
      totalHtCents: seen.supplement.totalHtCents,
      totalCents: seen.supplement.totalCents,
      unitPrices: seen.supplement.unitPrices.map(({ sku, unitPriceMillicents }) => ({
        sku,
        unitPriceMillicents,
      })),
    },
    ceilingCents: seen.ceilingCents,
    pricing: seen.pricing,
  };
}
