import { Injectable } from "@nestjs/common";

import type { GiftOffer } from "../../domain/entities/gift-offer.js";
import {
  GiftArticleByWeightError,
  GiftArticleUnknownError,
  GiftOperationWithoutEligibleArticleError,
  UnknownGiftOperationError,
} from "../../domain/errors/gift-offer-errors.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
} from "../../domain/ports/gift-articles.reader.js";
import { eligibleSkusOf } from "../../domain/services/eligible-skus.js";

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
   * @throws {UnknownGiftOperationError}
   * @throws {GiftOperationWithoutEligibleArticleError} personne ne pourrait l'obtenir.
   */
  async ensureOffered(offer: GiftOffer): Promise<string> {
    const article = (await this.articles.describe([offer.itemSku])).get(offer.itemSku);
    if (article === undefined) {
      throw new GiftArticleUnknownError(offer.itemSku);
    }
    if (article.saleUnit !== "piece") {
      throw new GiftArticleByWeightError(article.name);
    }
    const inOperation = await this.operations.runningIn(offer.operationKey);
    if (inOperation === null) {
      throw new UnknownGiftOperationError(offer.operationKey);
    }
    const products = await this.articles.productsOf(inOperation);
    if (eligibleSkusOf(inOperation, article.productId, products).length === 0) {
      throw new GiftOperationWithoutEligibleArticleError(article.name, offer.operationKey);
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
