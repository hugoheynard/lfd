import type { GiftOfferView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { GiftOffersReader } from "../../domain/ports/gift-offers.reader.js";
import { GiftArticlesReader } from "../../domain/ports/gift-articles.reader.js";
import {
  GiftEngagementsReader,
  NOTHING_STANDING,
} from "../../domain/ports/gift-engagements.reader.js";
import { giftOfferView } from "./gift-offer-view.js";
import { ListGiftOffersQuery } from "./list-gift-offers.query.js";

/** Les offres, leur compte et le nom de leur article — par lot, quel qu'en soit le nombre. */
@QueryHandler(ListGiftOffersQuery)
export class ListGiftOffersHandler implements IQueryHandler<
  ListGiftOffersQuery,
  readonly GiftOfferView[]
> {
  constructor(
    private readonly offers: GiftOffersReader,
    private readonly engagements: GiftEngagementsReader,
    private readonly articles: GiftArticlesReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<readonly GiftOfferView[]> {
    const offers = await this.offers.list();
    if (offers.length === 0) {
      return [];
    }
    const standings = await this.engagements.standingsOf(offers.map((offer) => offer.id));
    const articles = await this.articles.describe(offers.map((offer) => offer.itemSku));
    const now = this.clock.now();
    return offers.map((offer) =>
      giftOfferView(
        offer,
        standings.get(offer.id) ?? NOTHING_STANDING,
        articles.get(offer.itemSku)?.name ?? null,
        now,
      ),
    );
  }
}
