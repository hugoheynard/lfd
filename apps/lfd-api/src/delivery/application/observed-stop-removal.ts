import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../platform/events/domain-event-publisher.js";
import { StaffAuthorDirectory } from "../../staff/directory/domain/staff-author-directory.js";
import { DeliveryOrdersReader } from "../channels/commerce/index.js";
import type { DeliveryRound } from "../domain/entities/delivery-round.js";
import type { StopLoading } from "../domain/entities/stop-loading.js";
import { DeliveryBinUnloadedEvent } from "../domain/events/delivery-loading.events.js";
import { citeOrder, DeliveryStopRemovedEvent } from "../domain/events/delivery-round.events.js";
import { DeliveryBinRepository } from "../domain/ports/delivery-bin.repository.js";
import { DeliveryRoundRepository } from "../domain/ports/delivery-round.repository.js";
import { StopLoadingRepository } from "../domain/ports/stop-loading.repository.js";
import { deliveryAuthorOf } from "./delivery-author.js";
import { referencesOf } from "./delivery-round-support.js";

/**
 * **Le constat range une tournée d'un jour passé, jamais partie** — elle ne
 * partira plus. Les gestes de la répartition, par les méthodes des agrégats
 * (`StopLoading.unload`, `DeliveryRound.remove`) et avec leurs faits au
 * journal, mais sans contrôle de version : le constat est postérieur à toute
 * composition, il n'a pas d'écran dont la version serait périmée.
 *
 * L'ordre compte : les bacs d'abord, tant que l'arrêt est vivant (le
 * chargement appartient à l'arrêt), puis l'arrêt. Verrous : la tournée (déjà
 * prise par l'appelant), puis le chargement — l'ordre de « Décharger ».
 */
@Injectable()
export class ObservedStopRemoval {
  constructor(
    private readonly rounds: DeliveryRoundRepository,
    private readonly loadings: StopLoadingRepository,
    private readonly bins: DeliveryBinRepository,
    private readonly orders: DeliveryOrdersReader,
    private readonly directory: StaffAuthorDirectory,
    private readonly events: DomainEventPublisher,
  ) {}

  /** Décharge les bacs de l'arrêt, puis le retire ; rend le nombre de bacs déchargés. */
  async remove(round: DeliveryRound, stopId: string, orderId: string, at: Date): Promise<number> {
    const references = await referencesOf(this.orders, [orderId]);
    const loading = await this.loadings.forOrder(orderId);
    const unloaded = loading === null ? 0 : await this.unloadAll(loading, orderId, references);
    round.remove(stopId, at);
    await this.rounds.save(round);
    await this.events.publishTraced(
      new DeliveryStopRemovedEvent(round, citeOrder(orderId, references)),
    );
    return unloaded;
  }

  private async unloadAll(
    loading: StopLoading,
    orderId: string,
    references: ReadonlyMap<string, string>,
  ): Promise<number> {
    const binIds = loading.loadedBinIds;
    const facts: DeliveryBinUnloadedEvent[] = [];
    for (const bin of await this.bins.loadMany(binIds)) {
      const previous = loading.unload({ roundId: loading.roundId, binId: bin.id });
      if (previous === null) {
        continue;
      }
      const author = await deliveryAuthorOf(this.directory, previous.loadedBy);
      const loadedBy =
        author.name === "" ? author.staffUserId : { id: author.staffUserId, name: author.name };
      const owner = { order: citeOrder(orderId, references) };
      facts.push(new DeliveryBinUnloadedEvent(bin, owner, loading, previous, loadedBy));
    }
    if (facts.length === 0) {
      return 0;
    }
    await this.loadings.save(loading);
    await this.events.publishTracedAll(facts);
    return facts.length;
  }
}
