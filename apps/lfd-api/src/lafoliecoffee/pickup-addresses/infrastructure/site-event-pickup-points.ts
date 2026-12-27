import { Injectable } from "@nestjs/common";

import { EventPickupPoints } from "../../../events/channels/commerce/index.js";
import { PickupAddressRepository } from "../domain/pickup-address.repository.js";

/**
 * **Le nom d'un point de retrait, pour les événements** — le port qu'ils
 * déclarent. Lu parmi les points PROPOSÉS, et non par `PickupPointNames` qui
 * nomme aussi les archivés : un événement ne choisit pas un point fermé.
 */
@Injectable()
export class SiteEventPickupPoints extends EventPickupPoints {
  constructor(private readonly points: PickupAddressRepository) {
    super();
  }

  async nameOf(pickupAddressId: string): Promise<string | null> {
    const point = await this.points.resolve(pickupAddressId);
    // Sans libellé, sa ville : c'est le nom que l'écran lui donne.
    return point === null ? null : point.label.trim() || point.ville;
  }
}
