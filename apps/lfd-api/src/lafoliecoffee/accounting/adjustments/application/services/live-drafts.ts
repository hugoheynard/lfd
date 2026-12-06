import { ADJUSTMENT_DRAFT_GESTURES } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { OrderEngagementReader as OrderEngagements } from "../../../../orders/supplement/domain/ports/order-engagement.reader.js";
import type {
  AdjustmentDraftGesture,
  AdjustmentDraftState,
} from "../../domain/entities/adjustment-draft.js";
import { OpenDraftsReader } from "../../domain/ports/open-drafts.reader.js";

/**
 * **Le brouillon vivant** — LA lecture nommée du brouillon
 * (`le-pointage-et-les-rattrapages.md`) : ouvert, ET sa commande pas encore
 * engagée (facturée, relevée, prélevée — la règle du solde,
 * `OrderEngagementReader`). Un brouillon ouvert sur une commande engagée ne
 * sert plus : la proposition serait refusée. Elle sert les fenêtres (`GET`)
 * et le petit « Brouillon » de la liste des bons ; elle n'écrit rien, ne
 * purge rien.
 *
 * Une lecture des brouillons pour tous les gestes demandés, puis
 * l'engagement lu une fois par commande qui en porte un — pas une fois par
 * brouillon : une commande peut en porter un par geste. Ces lectures-là
 * partent ensemble.
 */
@Injectable()
export class LiveDrafts {
  constructor(
    private readonly open: OpenDraftsReader,
    private readonly engagements: OrderEngagements,
  ) {}

  /** Les brouillons vivants de ces commandes pour ces gestes, un au plus par commande et par geste. */
  async among(
    orderIds: readonly string[],
    gestures: readonly AdjustmentDraftGesture[],
  ): Promise<readonly AdjustmentDraftState[]> {
    const open = await this.open.openAmong(orderIds, gestures);
    // Une commande par vérification, lancées ensemble : un seul temps
    // d'attente. Les brouillons ouverts sont rares ; une lecture « pour
    // toutes » demanderait de réécrire la règle du solde, qui vit chez les
    // bons de livraison.
    const drafted = [...new Set(open.map((draft) => draft.orderId))];
    const answers = await Promise.all(
      drafted.map(async (orderId) => [orderId, await this.engagements.isEngaged(orderId)] as const),
    );
    const engaged = new Set(
      answers.filter(([, isEngaged]) => isEngaged).map(([orderId]) => orderId),
    );
    return open.filter((draft) => !engaged.has(draft.orderId));
  }

  /** Le brouillon vivant de la commande pour ce geste ; `null` s'il n'y en a pas. */
  async of(orderId: string, gesture: AdjustmentDraftGesture): Promise<AdjustmentDraftState | null> {
    return (await this.among([orderId], [gesture]))[0] ?? null;
  }

  /**
   * Parmi ces commandes, celles qui portent un brouillon vivant, et les gestes
   * de leurs brouillons dans l'ordre de `ADJUSTMENT_DRAFT_GESTURES`, tous
   * gestes lus. Une commande sans brouillon vivant n'y est pas.
   */
  async gesturesAmong(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly AdjustmentDraftGesture[]>> {
    const live = await this.among(orderIds, ADJUSTMENT_DRAFT_GESTURES);
    const byOrder = new Map<string, AdjustmentDraftGesture[]>();
    for (const gesture of ADJUSTMENT_DRAFT_GESTURES) {
      for (const draft of live.filter((entry) => entry.gesture === gesture)) {
        byOrder.set(draft.orderId, [...(byOrder.get(draft.orderId) ?? []), gesture]);
      }
    }
    return byOrder;
  }
}
