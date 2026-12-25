import type { GiftOfferView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { GiftOfferNotFoundError } from "../../domain/errors/gift-offer-errors.js";
import { GiftOffersReader } from "../../domain/ports/gift-offers.reader.js";
import { GiftArticlesReader } from "../../domain/ports/gift-articles.reader.js";
import {
  GiftEngagementsReader,
  NOTHING_STANDING,
} from "../../domain/ports/gift-engagements.reader.js";
import { GetGiftOfferQuery } from "./get-gift-offer.query.js";
import { giftOfferView } from "./gift-offer-view.js";

@QueryHandler(GetGiftOfferQuery)
export class GetGiftOfferHandler implements IQueryHandler<GetGiftOfferQuery, GiftOfferView> {
  constructor(
    private readonly offers: GiftOffersReader,
    private readonly engagements: GiftEngagementsReader,
    private readonly articles: GiftArticlesReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {GiftOfferNotFoundError} */
  async execute(query: GetGiftOfferQuery): Promise<GiftOfferView> {
    const offer = await this.offers.find(query.offerId);
    if (offer === null) {
      throw new GiftOfferNotFoundError(query.offerId);
    }
    const standings = await this.engagements.standingsOf([offer.id]);
    const articles = await this.articles.describe([offer.itemSku]);
    return giftOfferView(
      offer,
      standings.get(offer.id) ?? NOTHING_STANDING,
      articles.get(offer.itemSku)?.name ?? null,
      this.clock.now(),
    );
  }
}
