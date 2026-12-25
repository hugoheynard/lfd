import type { ShopGiftsView, ShopGiftView } from "@lfd/shop-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { clienteleOf } from "../../../orders/domain/entities/order-fulfillment.js";
import { NOTHING_ENGAGED, type GiftOffer } from "../../domain/entities/gift-offer.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
  type GiftArticle,
} from "../../domain/ports/gift-articles.reader.js";
import { eligibleSkusOf } from "../../domain/services/eligible-skus.js";
import { GiftEngagementsReader } from "../../domain/ports/gift-engagements.reader.js";
import { OpenGiftOffersReader } from "../../domain/ports/gift-offers.reader.js";
import { ListShopGiftsQuery } from "./list-shop-gifts.query.js";

/**
 * **Ce que la boutique annonce** : les offres ouvertes à cet acheteur, où il en
 * reste, avec l'article offert et ceux qui y donnent droit parmi ceux qu'on lui
 * sert.
 *
 * La clientèle est celle que la commande portera (`clienteleOf`), pour que
 * l'offre lue soit celle que la passation applique. Une offre dont aucun article
 * n'est servi à l'appelant n'est pas rendue : il ne pourrait pas l'obtenir, et
 * sa liste dirait un article réservé à d'autres. Le nombre restant ne sort pas.
 *
 * Sans offre ouverte — presque toujours —, une seule lecture.
 */
@QueryHandler(ListShopGiftsQuery)
export class ListShopGiftsHandler implements IQueryHandler<ListShopGiftsQuery, ShopGiftsView> {
  constructor(
    private readonly open: OpenGiftOffersReader,
    private readonly engagements: GiftEngagementsReader,
    private readonly operations: GiftOperationsReader,
    private readonly articles: GiftArticlesReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: ListShopGiftsQuery): Promise<ShopGiftsView> {
    const clientele = clienteleOf(query.companyId);
    const now = this.clock.now();
    const open = await this.open.openTo(clientele, now);
    if (open.length === 0) {
      return [];
    }
    const standings = await this.engagements.standingsOf(open.map((offer) => offer.id));
    const left = open.filter(
      (offer) => !offer.isExhausted(standings.get(offer.id) ?? NOTHING_ENGAGED),
    );
    const announced = await this.operations.announcedTo(clientele, now);
    const inOperation = left.map((offer) => announced.get(offer.operationKey) ?? []);
    const all = [...new Set(inOperation.flat())];
    const [served, items, products] = await Promise.all([
      this.articles.servedAmong(all, query.companyId),
      this.articles.describe(left.map((offer) => offer.itemSku)),
      this.articles.productsOf(all),
    ]);
    return left.flatMap((offer, index) => {
      const item = items.get(offer.itemSku);
      const skus = eligibleSkusOf(
        inOperation[index] ?? [],
        item?.productId ?? null,
        products,
      ).filter((sku) => served.has(sku));
      return skus.length === 0 || item?.saleUnit !== "piece" ? [] : [viewOf(offer, item, skus)];
    });
  }
}

function viewOf(offer: GiftOffer, item: GiftArticle, skus: readonly string[]): ShopGiftView {
  const { rule, orderLimit } = offer.snapshot();
  return {
    offerId: offer.id,
    item: { sku: item.sku, name: { fr: item.name, ...item.translations }, image: item.image },
    rule,
    orderLimit,
    skus,
  };
}
