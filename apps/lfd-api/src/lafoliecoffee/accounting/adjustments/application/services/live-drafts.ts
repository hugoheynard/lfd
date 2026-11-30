import { Injectable } from "@nestjs/common";

import { OrderEngagementReader as OrderEngagements } from "../../../../orders/supplement/domain/ports/order-engagement.reader.js";
import type {
  AdjustmentDraftGesture,
  AdjustmentDraftState,
} from "../../domain/entities/adjustment-draft.js";
import { OpenDraftsReader } from "../../domain/ports/open-drafts.reader.js";

/**
 * **Le brouillon vivant** — LA lecture nommée du brouillon
 * (`plan-prix-du-remplacement.md`, § 6.9, point 6) : ouvert, ET sa commande
 * pas encore engagée (facturée, relevée, prélevée — la règle du solde,
 * `OrderEngagementReader`). Un brouillon ouvert sur une commande engagée ne
 * sert plus : la proposition serait refusée. Elle sert la fenêtre (`GET`) et
 * le petit « Brouillon » de la liste des bons ; elle n'écrit rien, ne purge
 * rien.
 *
 * L'engagement se lit commande par commande, pour les seules commandes qui
 * ont un brouillon ouvert — peu, au regard d'une clôture.
 */
@Injectable()
export class LiveDrafts {
  constructor(
    private readonly open: OpenDraftsReader,
    private readonly engagements: OrderEngagements,
  ) {}

  /** Les brouillons vivants de ces commandes, un au plus par commande. */
  async among(
    orderIds: readonly string[],
    gesture: AdjustmentDraftGesture,
  ): Promise<readonly AdjustmentDraftState[]> {
    const open = await this.open.openAmong(orderIds, gesture);
    const live: AdjustmentDraftState[] = [];
    for (const draft of open) {
      if (!(await this.engagements.isEngaged(draft.orderId))) {
        live.push(draft);
      }
    }
    return live;
  }

  /** Le brouillon vivant de la commande ; `null` s'il n'y en a pas. */
  async of(orderId: string, gesture: AdjustmentDraftGesture): Promise<AdjustmentDraftState | null> {
    return (await this.among([orderId], gesture))[0] ?? null;
  }

  /** Parmi ces commandes, celles qui portent un brouillon vivant. */
  async ordersAmong(
    orderIds: readonly string[],
    gesture: AdjustmentDraftGesture,
  ): Promise<ReadonlySet<string>> {
    return new Set((await this.among(orderIds, gesture)).map((draft) => draft.orderId));
  }
}
