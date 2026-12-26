import { Injectable } from "@nestjs/common";

import { OrderGiftExhaustedError } from "../../../orders/domain/errors/order-gift-errors.js";
import {
  OrderGifts,
  type ExpectedGift,
  type GiftedBasket,
} from "../../../orders/domain/ports/order-gifts.js";
import type {
  OrderGiftLine,
  OrderGiftValue,
} from "../../../orders/domain/value-objects/gift-line.js";
import { NOTHING_ENGAGED, type GiftOffer } from "../../domain/entities/gift-offer.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
  type GiftArticle,
  type OperationSkus,
} from "../../domain/ports/gift-articles.reader.js";
import { GiftEngagementsReader } from "../../domain/ports/gift-engagements.reader.js";
import { eligibleSkusOf } from "../../domain/services/eligible-skus.js";
import { GiftValuesReader } from "../../domain/ports/gift-values.reader.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { OpenGiftOffersReader } from "../../domain/ports/gift-offers.reader.js";

/**
 * **Le cadeau d'une commande en ligne**
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C5, C6). Implémente le
 * port que la commande déclare ; relié dans
 * `appBootstrap/wiring/lafoliecoffee/order-gifts.module.ts`.
 *
 * Les opérations se lisent en mémoire, avec le catalogue. Un panier sans article
 * d'opération ne coûte donc aucune lecture de plus ; avec un, et sans offre
 * ouverte, une seule. La valeur du cadeau ne se lit qu'une fois le cadeau trouvé.
 *
 * Aucune panne n'est avalée : une lecture qui échoue refuse la passation, plutôt
 * que de laisser croire qu'il n'y avait pas de cadeau.
 */
@Injectable()
export class OrderGiftHolding extends OrderGifts {
  constructor(
    private readonly open: OpenGiftOffersReader,
    private readonly offers: GiftOfferRepository,
    private readonly engagements: GiftEngagementsReader,
    private readonly operations: GiftOperationsReader,
    private readonly articles: GiftArticlesReader,
    private readonly values: GiftValuesReader,
  ) {
    super();
  }

  async propose(
    basket: GiftedBasket,
    expected: ExpectedGift | null,
  ): Promise<OrderGiftLine | null> {
    const gift = await this.composed(basket, expected);
    if (expected !== null && (gift === null || gift.quantity < (expected.quantity ?? 1))) {
      throw new OrderGiftExhaustedError();
    }
    return gift;
  }

  /** Les offres ne se lisent qu'avec un article d'opération au panier : un devis sans, rien. */
  private async composed(
    basket: GiftedBasket,
    expected: ExpectedGift | null,
  ): Promise<OrderGiftLine | null> {
    const announced = await this.operations.announcedTo(basket.clientele, basket.at);
    const eligible = new Set([...announced.values()].flat());
    if (!basket.lines.some((line) => eligible.has(line.sku))) {
      return null;
    }
    const open = await this.open.openTo(basket.clientele, basket.at);
    // L'offre annoncée seule : c'est elle que le client a vue, même si une plus
    // ancienne a rouvert depuis.
    const wanted = expected === null ? open : open.filter((offer) => offer.id === expected.offerId);
    return wanted.length === 0 ? null : this.firstOf(wanted, basket, announced);
  }

  /**
   * Verrouiller, PUIS compter : un compte lu avant le verrou laisserait deux
   * commandes prendre la dernière place.
   */
  async hold(gift: OrderGiftLine, at: Date): Promise<void> {
    const offer = await this.offers.lock(gift.offerId);
    const standings = await this.engagements.standingsOf([gift.offerId]);
    const engaged = standings.get(gift.offerId) ?? NOTHING_ENGAGED;
    if (offer === null || !offer.covers(gift.quantity, engaged, at)) {
      throw new OrderGiftExhaustedError();
    }
  }

  /** La plus ancienne offre qui donne quelque chose à ce panier. */
  private async firstOf(
    offers: readonly GiftOffer[],
    basket: GiftedBasket,
    announced: OperationSkus,
  ): Promise<OrderGiftLine | null> {
    const [standings, articles, products] = await Promise.all([
      this.engagements.standingsOf(offers.map((offer) => offer.id)),
      this.articles.describe(offers.map((offer) => offer.itemSku)),
      this.articles.productsOf(offers.flatMap((offer) => announced.get(offer.operationKey) ?? [])),
    ]);
    for (const offer of offers) {
      const article = articles.get(offer.itemSku);
      const quantity = offer.quantityFor(
        basket.lines,
        eligibleSkusOf(
          announced.get(offer.operationKey) ?? [],
          article?.productId ?? null,
          products,
        ),
        standings.get(offer.id) ?? NOTHING_ENGAGED,
      );
      // Un article sorti du catalogue, ou passé au poids, n'a plus rien à donner.
      if (quantity > 0 && article?.saleUnit === "piece") {
        const value = await this.values.valueOf(article.sku, basket);
        return giftLineOf(offer, article, quantity, value);
      }
    }
    return null;
  }
}

/** Rangée à part : l'article offert peut être aussi un article payé de la commande. */
function giftLineOf(
  offer: GiftOffer,
  article: GiftArticle,
  quantity: number,
  value: OrderGiftValue | null,
): OrderGiftLine {
  return {
    offerId: offer.id,
    sku: article.sku,
    productName: article.name,
    vatRate: article.vatRate,
    quantity,
    allergens: article.allergens,
    productId: article.productId,
    categoryId: article.categoryId,
    madeToOrder: article.madeToOrder,
    apart: true,
    ...(value === null ? {} : { value }),
  };
}
