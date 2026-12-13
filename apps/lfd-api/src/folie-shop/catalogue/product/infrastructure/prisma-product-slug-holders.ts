import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import { ProductSlugHolders } from "../domain/ports/product-slug-holders.js";
import type { ProductSlugHolder } from "../domain/services/product-slug.js";

/**
 * Qui tient — ou a tenu — une adresse de produit : une lecture par clé
 * primaire de `product_slug`, le produit joint. Supprimés compris, puisqu'une
 * adresse n'est jamais reprise.
 */
export async function readProductSlugHolder(
  prisma: PrismaService,
  slug: string,
): Promise<ProductSlugHolder | null> {
  const row = await prisma.folieShopProductSlug.findUnique({
    where: { slug },
    select: { product: { select: { id: true, name: true, slug: true, status: true } } },
  });
  if (row === null) {
    return null;
  }
  const { product } = row;
  return {
    productId: product.id,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, product.name, "folie_shop.product.name").fr,
    status: product.status,
    currentSlug: product.slug,
    current: product.slug === slug,
  };
}

@Injectable()
export class PrismaProductSlugHolders extends ProductSlugHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  holderOf(slug: string): Promise<ProductSlugHolder | null> {
    return readProductSlugHolder(this.prisma, slug);
  }
}
