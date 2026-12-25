import type { OrderClientele } from "@lfd/contracts";

import type { OrderGiftValue } from "../../../../orders/domain/value-objects/gift-line.js";
import { GiftOffer } from "../../../domain/entities/gift-offer.js";
import {
  BREAD,
  CIDER,
  GALETTE,
  OPERATION,
} from "../../../domain/entities/__tests__/gift-offer.fixture.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
  type GiftArticle,
  type OperationSkus,
} from "../../../domain/ports/gift-articles.reader.js";
import {
  GiftEngagementsReader,
  type GiftOfferStanding,
} from "../../../domain/ports/gift-engagements.reader.js";
import { GiftValuesReader, type GiftedBuyer } from "../../../domain/ports/gift-values.reader.js";
import { GiftOfferRepository } from "../../../domain/ports/gift-offer.repository.js";
import {
  GiftOffersReader,
  OpenGiftOffersReader,
} from "../../../domain/ports/gift-offers.reader.js";

/** Les doubles des ports, écrits en entier. Une trace commune dit l'ordre. */

/** Le dépôt des offres : il rend des agrégats RELUS, comme la base. */
export class InMemoryGiftOffers extends GiftOfferRepository {
  readonly rows = new Map<string, GiftOffer>();
  saves = 0;

  constructor(
    seed: readonly GiftOffer[] = [],
    private readonly trace: string[] = [],
  ) {
    super();
    for (const offer of seed) {
      this.rows.set(offer.id, offer);
    }
  }

  add(offer: GiftOffer): Promise<void> {
    this.rows.set(offer.id, copyOf(offer));
    return Promise.resolve();
  }

  lock(id: string): Promise<GiftOffer | null> {
    this.trace.push(`lock ${id}`);
    const found = this.rows.get(id);
    return Promise.resolve(found === undefined ? null : copyOf(found));
  }

  save(offer: GiftOffer): Promise<void> {
    this.saves += 1;
    this.rows.set(offer.id, copyOf(offer));
    return Promise.resolve();
  }

  stored(id: string): GiftOffer {
    const found = this.rows.get(id);
    if (found === undefined) {
      throw new RangeError(`aucune offre « ${id} » écrite`);
    }
    return found;
  }
}

/** Les lectures, sur le même stockage ; les offres dans leur ordre d'insertion. */
export class OpenOffers extends OpenGiftOffersReader {
  constructor(private readonly offers: InMemoryGiftOffers) {
    super();
  }

  openTo(clientele: OrderClientele, at: Date): Promise<readonly GiftOffer[]> {
    return Promise.resolve(
      [...this.offers.rows.values()].filter((offer) => offer.isOpenTo(clientele, at)),
    );
  }
}

export class AllOffers extends GiftOffersReader {
  constructor(private readonly offers: InMemoryGiftOffers) {
    super();
  }

  list(): Promise<readonly GiftOffer[]> {
    return Promise.resolve([...this.offers.rows.values()]);
  }

  find(id: string): Promise<GiftOffer | null> {
    return Promise.resolve(this.offers.rows.get(id) ?? null);
  }
}

/** Le compte, tel qu'on le lui dit : `[commandes, pièces]` par offre. */
export class FixedEngagements extends GiftEngagementsReader {
  constructor(
    private readonly counts: Readonly<Record<string, readonly [number, number]>> = {},
    private readonly trace: string[] = [],
  ) {
    super();
  }

  standingsOf(offerIds: readonly string[]): Promise<ReadonlyMap<string, GiftOfferStanding>> {
    this.trace.push(`count ${offerIds.join(",")}`);
    return Promise.resolve(
      new Map(
        offerIds.flatMap((id): [string, GiftOfferStanding][] => {
          const count = this.counts[id];
          return count === undefined
            ? []
            : [[id, { orders: count[0], gifts: count[1], paidOrders: 0 }]];
        }),
      ),
    );
  }
}

/** Une opération en cours, ses articles ; `retired` : la même, retirée depuis. */
export class FixedGiftOperations extends GiftOperationsReader {
  reads = 0;

  constructor(
    private readonly skus: readonly string[] = [GALETTE],
    private readonly retired = false,
  ) {
    super();
  }

  announcedTo(): Promise<OperationSkus> {
    this.reads += 1;
    return Promise.resolve(this.retired ? new Map() : new Map([[OPERATION, this.skus]]));
  }

  everIn(key: string): Promise<readonly string[] | null> {
    this.reads += 1;
    return Promise.resolve(key === OPERATION ? this.skus : null);
  }

  runningIn(key: string): Promise<readonly string[] | null> {
    this.reads += 1;
    return Promise.resolve(key === OPERATION && !this.retired ? this.skus : null);
  }
}

export function article(sku: string, over: Partial<GiftArticle> = {}): GiftArticle {
  return {
    sku,
    name: `Article ${sku}`,
    translations: {},
    saleUnit: "piece",
    vatRate: 20,
    image: null,
    allergens: null,
    productId: null,
    categoryId: null,
    madeToOrder: null,
    ...over,
  };
}

/** La valeur d'un cadeau, telle qu'on la lui dit ; garde les acheteurs demandés. */
export class FixedGiftValues extends GiftValuesReader {
  readonly buyers: (string | null)[] = [];

  constructor(private readonly value: OrderGiftValue | null = null) {
    super();
  }

  valueOf(_sku: string, { companyId }: GiftedBuyer): Promise<OrderGiftValue | null> {
    this.buyers.push(companyId);
    return Promise.resolve(this.value);
  }
}

/** Le catalogue réduit à trois articles ; le cidre n'est servi à personne en ligne. */
export class FixedGiftArticles extends GiftArticlesReader {
  constructor(
    private readonly articles: readonly GiftArticle[] = [
      article(CIDER, { name: "Cidre" }),
      article(GALETTE),
      article(BREAD),
    ],
    private readonly soldOnline: readonly string[] = [GALETTE, BREAD],
  ) {
    super();
  }

  describe(skus: readonly string[]): Promise<ReadonlyMap<string, GiftArticle>> {
    return Promise.resolve(
      new Map(this.articles.filter((one) => skus.includes(one.sku)).map((one) => [one.sku, one])),
    );
  }

  productsOf(skus: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(
        this.articles.flatMap((one): [string, string][] =>
          skus.includes(one.sku) && one.productId !== null ? [[one.sku, one.productId]] : [],
        ),
      ),
    );
  }

  servedAmong(skus: readonly string[]): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set(skus.filter((sku) => this.soldOnline.includes(sku))));
  }
}

function copyOf(offer: GiftOffer): GiftOffer {
  return GiftOffer.reconstitute(offer.snapshot());
}
