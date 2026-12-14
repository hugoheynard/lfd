import { Injectable } from "@nestjs/common";

import {
  MediaCarriers,
  type Carrier,
  type ImageReplacement,
} from "../../../../media/channels/carriers/media-carriers.js";
import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import { CollectionImageHolders } from "../domain/ports/collection-image-holders.js";
import { CollectionRepository } from "../domain/ports/collection.repository.js";

/**
 * **Ce que les collections de la Folie Shop répondent à la médiathèque**
 * (`media/channels/carriers/`) : quelles collections affichent une image en
 * couverture, et le remplacement de cette image. Même règle que le produit
 * (`ProductMediaCarriers`) : sans lui, la médiathèque supprimerait une
 * couverture affichée. Une collection archivée compte, une supprimée non.
 */
@Injectable()
export class CollectionMediaCarriers extends MediaCarriers {
  constructor(
    private readonly holders: CollectionImageHolders,
    private readonly collections: CollectionRepository,
  ) {
    super();
  }

  usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return this.holders.usesOf(urls);
  }

  async carriersOf(url: string): Promise<readonly Carrier[]> {
    const holders = await this.holders.holdersOf(url);
    return holders.map(({ collectionId, label }) => ({
      kind: "folie_shop_collection",
      id: collectionId,
      label,
    }));
  }

  /**
   * Chaque collection qui montre `from` est chargée, repointée par l'agrégat
   * puis enregistrée, dans la transaction de la médiathèque. Le laissez-passer
   * prouve que la médiathèque a tracé le remplacement ; la collection n'écrit
   * pas de fait de plus — ce n'est pas un geste sur elle.
   */
  async repoint({ from, to }: ImageReplacement, ticket: WriteTicket): Promise<number> {
    void ticket;
    const holders = await this.holders.holdersOf(from);
    let changed = 0;
    for (const { collectionId } of holders) {
      const collection = await this.collections.load(collectionId);
      if (collection !== null && collection.repointCover(from, to)) {
        await this.collections.save(collection);
        changed += 1;
      }
    }
    return changed;
  }
}
