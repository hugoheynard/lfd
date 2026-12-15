import { Injectable } from "@nestjs/common";

import {
  ApprovedProposalsReader,
  type ApprovedProposalRecord,
} from "../../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import {
  OrderCorrectionsReader,
  type OrderCorrectionRecord,
} from "../../../../delivery-notes/domain/ports/order-corrections.reader.js";
import {
  GestureSupplementHistoryReader,
  type PastGestureSupplement,
} from "../../domain/ports/gesture-supplement-history.reader.js";
import {
  OrderSubstitutionsReader,
  type OrderSubstitution,
} from "../../domain/ports/order-substitutions.reader.js";
import {
  OrderSupplementLinksReader,
  type OrderSupplementLinkRecord,
} from "../../domain/ports/order-supplement-links.reader.js";

/** La commande est un complément : son lien, ses paires, sa proposition validée. */
export interface SupplementAdjustmentRecord {
  readonly role: "supplement";
  readonly link: OrderSupplementLinkRecord;
  /** Le remplacement qu'il porte ; `null` pour un article en plus. */
  readonly substitution: OrderSubstitution | null;
  readonly approval: ApprovedProposalRecord | null;
}

/** Une correction du livré, et le complément écrit avec elle s'il y en a un. */
export interface OriginCorrectionRecord {
  readonly correction: OrderCorrectionRecord;
  readonly supplementOrderId: string | null;
  readonly approval: ApprovedProposalRecord | null;
}

/** La commande a reçu des rattrapages : ses compléments et ses corrections. */
export interface OriginAdjustmentsRecord {
  readonly role: "origin";
  readonly supplements: readonly OrderSupplementLinkRecord[];
  readonly corrections: readonly OriginCorrectionRecord[];
  /** Les compléments « geste commercial » et leurs articles, ramenés compris ; absents sans geste. */
  readonly gestures?: readonly PastGestureSupplement[];
}

export type OrderAdjustmentsRecord = SupplementAdjustmentRecord | OriginAdjustmentsRecord;

/**
 * **Les rattrapages d'une commande**, composés des lectures que chaque
 * propriétaire publie (`le-pointage-et-les-rattrapages.md`) : les liens de
 * complément et leurs paires (les commandes), les corrections du livré (les
 * bons de livraison), les propositions validées (la comptabilité). Aucune
 * table d'un autre n'est lue ici. Un affichage : sans verrou.
 */
@Injectable()
export class OrderAdjustmentsReading {
  constructor(
    private readonly links: OrderSupplementLinksReader,
    private readonly substitutions: OrderSubstitutionsReader,
    private readonly corrections: OrderCorrectionsReader,
    private readonly proposals: ApprovedProposalsReader,
    private readonly gestures: GestureSupplementHistoryReader,
  ) {}

  /** `null` : la commande n'est ni un complément, ni l'origine d'un rattrapage. */
  async of(orderId: string): Promise<OrderAdjustmentsRecord | null> {
    const [links, corrections] = await Promise.all([
      this.links.linksOf([orderId]),
      this.corrections.correctionsOf([orderId]),
    ]);
    const own = links.find((link) => link.supplementOrderId === orderId);
    if (own !== undefined) {
      return this.supplementOf(own);
    }
    const supplements = links.filter((link) => link.originOrderId === orderId);
    if (supplements.length === 0 && corrections.length === 0) {
      return null;
    }
    const approvals = await this.proposals.approvedOf(
      corrections.map((correction) => correction.proposalId),
    );
    // Seules les corrections les disent ; un complément ramené n'a plus de lien.
    const gestures = corrections.length === 0 ? [] : await this.gestures.historyOf([orderId]);
    return {
      role: "origin",
      ...(gestures.length === 0 ? {} : { gestures }),
      supplements,
      corrections: corrections.map((correction) => ({
        correction,
        supplementOrderId: correctionSupplementOf(supplements, correction.proposalId),
        approval: approvals.get(correction.proposalId) ?? null,
      })),
    };
  }

  private async supplementOf(link: OrderSupplementLinkRecord): Promise<SupplementAdjustmentRecord> {
    const [substitutions, approvals] = await Promise.all([
      link.gesture === "substitution"
        ? this.substitutions.substitutionsOf([link.supplementOrderId])
        : Promise.resolve([]),
      this.proposals.approvedOf([link.proposalId]),
    ]);
    return {
      role: "supplement",
      link,
      substitution:
        substitutions.find((one) => one.supplementOrderId === link.supplementOrderId) ?? null,
      approval: approvals.get(link.proposalId) ?? null,
    };
  }
}

/**
 * Le complément écrit avec une correction. Une revue du bon remis au prix
 * d'origine avec des articles en plus en écrit deux : c'est celui du
 * remplacement qui nomme la correction.
 */
function correctionSupplementOf(
  supplements: readonly OrderSupplementLinkRecord[],
  proposalId: string,
): string | null {
  const own = supplements.filter((link) => link.proposalId === proposalId);
  return (own.find((link) => link.gesture === "substitution") ?? own[0])?.supplementOrderId ?? null;
}
