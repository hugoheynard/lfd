import { Injectable } from "@nestjs/common";

import type { GiftOffer } from "../../domain/entities/gift-offer.js";
import {
  GiftArticleByWeightError,
  GiftArticleInOperationError,
  GiftArticleSoldOnlineError,
  GiftArticleUnknownError,
  UnknownGiftOperationError,
} from "../../domain/errors/gift-offer-errors.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
} from "../../domain/ports/gift-articles.reader.js";

/**
 * **Ce qu'une offre suppose du catalogue et des opérations** — ce que l'agrégat
 * ne peut pas savoir seul. Jugé à la création, à la modification et à la reprise :
 * les trois gestes qui l'ouvrent.
 */
@Injectable()
export class GiftOfferTermsCheck {
  constructor(
    private readonly articles: GiftArticlesReader,
    private readonly operations: GiftOperationsReader,
  ) {}

  /**
   * @returns le nom de l'article offert, pour le journal.
   * @throws {GiftArticleUnknownError} @throws {GiftArticleByWeightError}
   * @throws {UnknownGiftOperationError} @throws {GiftArticleInOperationError}
   * @throws {GiftArticleSoldOnlineError} l'article se vend à la clientèle de l'offre.
   */
  async ensureOffered(offer: GiftOffer): Promise<string> {
    const article = (await this.articles.describe([offer.itemSku])).get(offer.itemSku);
    if (article === undefined) {
      throw new GiftArticleUnknownError(offer.itemSku);
    }
    if (article.saleUnit !== "piece") {
      throw new GiftArticleByWeightError(article.name);
    }
    const eligible = await this.operations.runningIn(offer.operationKey);
    if (eligible === null) {
      throw new UnknownGiftOperationError(offer.operationKey);
    }
    if (eligible.includes(offer.itemSku)) {
      throw new GiftArticleInOperationError(article.name, offer.operationKey);
    }
    for (const clientele of offer.clienteles()) {
      if (await this.articles.isSoldOnlineTo(offer.itemSku, clientele)) {
        throw new GiftArticleSoldOnlineError(article.name);
      }
    }
    return article.name;
  }

  /** Le nom de l'article aujourd'hui ; sa référence s'il n'est plus au catalogue. */
  async labelOf(offer: GiftOffer): Promise<string> {
    return (
      (await this.articles.describe([offer.itemSku])).get(offer.itemSku)?.name ?? offer.itemSku
    );
  }
}
