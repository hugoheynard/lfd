import { Injectable } from "@nestjs/common";

import { OrderGiftExhaustedError } from "../../../orders/domain/errors/order-gift-errors.js";
import { OrderGiftRevising, type GiftRevision } from "../../../orders/domain/ports/order-gifts.js";
import type { OrderGiftLine } from "../../../orders/domain/value-objects/gift-line.js";
import { NOTHING_ENGAGED } from "../../domain/entities/gift-offer.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
} from "../../domain/ports/gift-articles.reader.js";
import { GiftEngagementsReader } from "../../domain/ports/gift-engagements.reader.js";
import { eligibleSkusOf } from "../../domain/services/eligible-skus.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOffersReader } from "../../domain/ports/gift-offers.reader.js";

/**
 * **La ligne offerte suit une modification**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C8). L'article n'est pas
 * relu : seule la quantité se recalcule.
 *
 * Les articles éligibles se lisent sur l'opération même masquée ou retirée : une
 * galette enlevée après la fin de l'opération retire son cidre comme pendant.
 */
@Injectable()
export class OrderGiftFollowing extends OrderGiftRevising {
  constructor(
    private readonly offers: GiftOffersReader,
    private readonly locked: GiftOfferRepository,
    private readonly engagements: GiftEngagementsReader,
    private readonly operations: GiftOperationsReader,
    private readonly articles: GiftArticlesReader,
  ) {
    super();
  }

  async revised({ current, before, after }: GiftRevision): Promise<OrderGiftLine | null> {
    const offer = await this.offers.find(current.offerId);
    const inOperation = offer === null ? null : await this.operations.everIn(offer.operationKey);
    // Une offre ou une opération introuvable ne dit plus qui y avait droit : la
    // promesse tient telle quelle.
    if (offer === null || inOperation === null) {
      return current;
    }
    const products = new Map(await this.articles.productsOf(inOperation));
    // Le produit figé sur la ligne fait foi : le catalogue ne range plus un article retiré.
    for (const line of before) {
      if (line.productId != null) {
        products.set(line.sku, line.productId);
      }
    }
    const standings = await this.engagements.standingsOf([offer.id]);
    const quantity = offer.revisedQuantity(
      { current: current.quantity, before, after },
      eligibleSkusOf(inOperation, current.productId, products),
      standings.get(offer.id) ?? NOTHING_ENGAGED,
    );
    return quantity === 0 ? null : { ...current, quantity };
  }

  /**
   * Le compte lu sous le verrou porte ENCORE l'ancienne ligne de cette commande :
   * il ne manque que les pièces ajoutées.
   */
  async holdAdded(offerId: string, added: number): Promise<void> {
    const offer = await this.locked.lock(offerId);
    const standings = await this.engagements.standingsOf([offerId]);
    if (offer !== null && !offer.fits(added, standings.get(offerId) ?? NOTHING_ENGAGED)) {
      throw new OrderGiftExhaustedError();
    }
  }
}
