import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ProductSlugResolver } from "../domain/ports/product-slug-resolver.js";
import { resolveProductSlug, type ProductSlugResolution } from "../domain/services/product-slug.js";
import { readProductSlugHolder } from "./prisma-product-slug-holders.js";

/**
 * Ce qu'une adresse de produit désigne : une lecture par clé primaire, et la
 * règle du domaine (`resolveProductSlug`) pour dire page, redirection ou rien.
 */
@Injectable()
export class PrismaProductSlugResolver extends ProductSlugResolver {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async resolve(slug: string): Promise<ProductSlugResolution | null> {
    return resolveProductSlug(await readProductSlugHolder(this.prisma, slug));
  }
}
