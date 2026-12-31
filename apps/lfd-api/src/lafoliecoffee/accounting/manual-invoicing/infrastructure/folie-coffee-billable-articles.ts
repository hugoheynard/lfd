import { searchBy } from "@lfd/contracts/text-search";
import { Injectable } from "@nestjs/common";

import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";
import {
  PRO_ANONYMOUS_VIEWER,
  pricingCompanyOf,
  PUBLIC_VIEWER,
  type CatalogViewer,
} from "../../../catalog/domain/catalog-viewer.js";
import { servedCompanyServiceOf } from "../../../catalog/domain/company-service.js";
import { isOrderable } from "../../../catalog/domain/orderable.js";
import {
  ProductCatalogReader,
  type CatalogItem,
} from "../../../catalog/domain/ports/product-catalog.reader.js";
import { ServedCompanyReader } from "../../../catalog/domain/ports/served-company.reader.js";
import type { PricedLot } from "../../../pricing/application/priced-lot.js";
import { Pricer } from "../../../pricing/application/pricer.js";
import type { RealLotBuyer } from "../../../promotions/domain/lot-buyer.js";
import {
  ClosedBuyerNotPriceableError,
  ManualInvoiceCompanyNotFoundError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import {
  BillableArticles,
  type BillableArticle,
  type BillableArticlePrice,
  type BillableLine,
  type PricedManualBuyer,
} from "../domain/ports/billable-articles.js";
import { pricingQuantityOf, quantitiesByReference } from "../domain/services/billable-lines.js";

/** Qui lit le catalogue, et à quel titre le lot se tarife. */
interface Reading {
  readonly viewer: CatalogViewer;
  readonly buyer: RealLotBuyer;
}

/** Un article retenu, et la quantité que le tarificateur lit. */
interface Requested {
  readonly item: CatalogItem;
  readonly quantity: number;
}

/**
 * **Le catalogue de La Folie Coffee, dans la facture libre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.2, § 2.3) : les articles par le
 * port du catalogue, les prix par la porte du prix — le calcul des commandes.
 *
 * Ni minimum, ni multiple, ni tarif convenu : on ne commande pas. L'instant ne
 * se passe pas à la porte : elle lirait la question comme une relecture datée.
 */
@Injectable()
export class FolieCoffeeBillableArticles extends BillableArticles {
  constructor(
    private readonly catalog: ProductCatalogReader,
    private readonly companies: ServedCompanyReader,
    private readonly viewers: CatalogViewers,
    private readonly pricer: Pricer,
  ) {
    super();
  }

  async search(
    buyer: PricedManualBuyer,
    text: string,
    limit: number,
  ): Promise<readonly BillableArticle[]> {
    const { viewer } = await this.readingOf(buyer);
    const items = await this.catalog.all(viewer);
    return searchBy(items.filter(isOrderable), text, (item) => [item.name, item.sku])
      .slice(0, limit)
      .map(articleOf);
  }

  async priced(
    buyer: PricedManualBuyer,
    lines: readonly BillableLine[],
  ): Promise<readonly BillableArticlePrice[]> {
    const { viewer, buyer: lotBuyer } = await this.readingOf(buyer);
    const quantities = quantitiesByReference(lines);
    const found = await this.catalog.resolveMany([...quantities.keys()], viewer);
    const requested = new Map<string, Requested>();
    for (const [reference, thousandths] of quantities) {
      const item = found.get(reference);
      const quantity =
        item === undefined || !isOrderable(item)
          ? null
          : pricingQuantityOf(thousandths, item.saleUnit);
      if (item !== undefined && quantity !== null) {
        requested.set(reference, { item, quantity });
      }
    }
    const lot = await this.lotOf([...requested.values()], lotBuyer);
    return [...quantities.keys()].map((reference) => {
      const line = requested.get(reference);
      if (line !== undefined && lot !== null) {
        return priceOf(line, lot);
      }
      const item = found.get(reference);
      return unpriced(
        reference,
        item === undefined || !isOrderable(item)
          ? `L'article ${reference} n'est pas proposé à cet acheteur : saisir la ligne à la main.`
          : `L'article ${reference} se vend à la pièce : saisir une quantité entière.`,
      );
    });
  }

  /** Un lot vide est refusé par la porte : on ne le demande pas. */
  private lotOf(lines: readonly Requested[], buyer: RealLotBuyer): Promise<PricedLot | null> {
    return lines.length === 0
      ? Promise.resolve(null)
      : this.pricer.load({
          articles: lines.map(({ item, quantity }) => ({ article: item.article, quantity })),
          buyer,
          caller: "manual-invoice",
        });
  }

  /**
   * Un client se lit comme à la saisie d'une commande par l'équipe. Un pro
   * ponctuel se lit comme le rayon pro sans connexion (`previewed`) : sans
   * société, un acheteur `unknown` recevrait les promotions des particuliers.
   */
  private async readingOf(buyer: PricedManualBuyer): Promise<Reading> {
    switch (buyer.kind) {
      case "company":
        return this.companyReading(buyer.companyId);
      case "business":
        return {
          viewer: PRO_ANONYMOUS_VIEWER,
          buyer: { kind: "real", companyId: null, buyerKind: "previewed" },
        };
      case "person":
        return {
          viewer: PUBLIC_VIEWER,
          buyer: { kind: "real", companyId: null, buyerKind: "guest" },
        };
    }
  }

  private async companyReading(companyId: string): Promise<Reading> {
    const served = await this.companies.servedOf(companyId);
    if (served === null) {
      throw new ManualInvoiceCompanyNotFoundError(companyId);
    }
    if (servedCompanyServiceOf(served) === "closed") {
      throw new ClosedBuyerNotPriceableError(companyId);
    }
    const viewer = await this.viewers.forBilling(companyId, "served", true);
    return {
      viewer,
      buyer: { kind: "real", companyId: pricingCompanyOf(viewer), buyerKind: "registered" },
    };
  }
}

function articleOf(item: CatalogItem): BillableArticle {
  return {
    source: "folie_coffee",
    reference: item.sku,
    label: item.name,
    unitCode: item.saleUnit === "weight" ? "KGM" : "H87",
    vatRatePercent: item.vatRate,
  };
}

/** Un refus du calcul (deux règles aussi précises) ne vaut que pour son article. */
function priceOf({ item, quantity }: Requested, lot: PricedLot): BillableArticlePrice {
  try {
    const priced = lot.price(item.sku, quantity);
    return {
      ...articleOf(item),
      status: "priced",
      unitPriceMillicents: priced.finalMillicents,
      listPriceMillicents: priced.canonicalMillicents,
    };
  } catch (error: unknown) {
    if (error instanceof BusinessError || error instanceof DomainError) {
      return unpriced(item.sku, error.message);
    }
    throw error;
  }
}

function unpriced(reference: string, reason: string): BillableArticlePrice {
  return { status: "unpriced", reference, reason };
}
