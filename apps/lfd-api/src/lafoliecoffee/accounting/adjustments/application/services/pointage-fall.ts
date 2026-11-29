import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import type { PointageFallCause } from "../../domain/entities/order-pointage.js";
import { PointageRetractedEvent } from "../../domain/events/pointage.events.js";
import { OrderPointageRepository } from "../../domain/ports/order-pointage.repository.js";

/**
 * **La chute d'un pointage est une écriture** (`plan-pointage-avant-facture.md`,
 * § 28, « Les sérieux ») : ce qui change ce qui avait été vu — un rattrapage,
 * un solde corrigé — retire le pointage vivant du bon, dans SA propre unité de
 * travail, sans auteur, avec sa cause et son fait au journal. La facture
 * relit alors le bon « à pointer », et le retient de nouveau.
 *
 * Sous le verrou de la ligne `orders` (`OrderRowsLock`, celui de
 * l'émission et du pointage) : la chute, le pointage et la facture ne se
 * croisent pas. Le retrait le tient déjà quand il atteste ; le reprendre ne
 * coûte rien. À appeler dans une unité de travail.
 */
@Injectable()
export class PointageFall {
  constructor(
    private readonly pointages: OrderPointageRepository,
    private readonly rows: OrderRowsLock,
    private readonly events: DomainEventPublisher,
  ) {}

  /** Retire le pointage vivant de la commande, s'il y en a un. Rend s'il est tombé. */
  async drop(orderId: string, cause: PointageFallCause, at: Date): Promise<boolean> {
    await this.rows.lockAll([orderId]);
    const [live] = await this.pointages.liveOf([orderId]);
    if (live === undefined) {
      return false;
    }
    live.fall(cause, at);
    await this.pointages.saveRetraction(live);
    await this.events.publishTraced(
      new PointageRetractedEvent(live.orderId, live.orderReference, cause),
    );
    return true;
  }
}
