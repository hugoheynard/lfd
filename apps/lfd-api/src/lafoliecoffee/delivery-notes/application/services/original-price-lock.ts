import { Injectable } from "@nestjs/common";

import { ApprovedProposalsReader } from "../../../accounting/adjustments/domain/ports/approved-proposals.reader.js";
import { OrderSupplementLinksReader } from "../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import { ensureBaseUnlocked } from "../../domain/services/original-price-lock.js";

/** Le geste d'un complément qui remplace un article de son origine. */
const SUBSTITUTION = "substitution";

/**
 * **Le verrou du prix d'origine, lu chez ses propriétaires**
 * (`plan-revoir-le-bon-remis.md`, § 2.7) : les remplacements dont la commande
 * est l'origine (les commandes publient leurs liens), et le prix choisi de
 * chacun (la comptabilité publie ses propositions validées). La règle est
 * celle du domaine (`ensureBaseUnlocked`) ; aucune table d'un autre n'est lue
 * ici.
 */
@Injectable()
export class OriginalPriceLock {
  constructor(
    private readonly links: OrderSupplementLinksReader,
    private readonly proposals: ApprovedProposalsReader,
  ) {}

  /** @throws {OriginalPriceLockedError} un remplacement au prix d'origine est appliqué. */
  async ensureOpen(orderId: string): Promise<void> {
    const substitutions = (await this.links.linksOf([orderId])).filter(
      (link) => link.originOrderId === orderId && link.gesture === SUBSTITUTION,
    );
    if (substitutions.length === 0) {
      return;
    }
    const approved = await this.proposals.approvedOf(substitutions.map((link) => link.proposalId));
    ensureBaseUnlocked([...approved.values()].map((record) => record.pricing));
  }
}
