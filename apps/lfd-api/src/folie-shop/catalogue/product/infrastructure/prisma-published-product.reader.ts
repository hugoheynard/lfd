import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import {
  PublishedProductReader,
  type PublishedProductLookup,
  type PublishedVariantView,
} from "../../channels/published-product.reader.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { ProductView } from "../domain/ports/product.reader.js";
import { resolveProductSlug } from "../domain/services/product-slug.js";
import { toView, WITH_PARTS } from "./product.mapper.js";
import { readProductSlugHolder } from "./prisma-product-slug-holders.js";

/** Le produit entier, ses déclinaisons avec le code de leur taille et le nom de leur couleur. */
const PUBLISHED_PARTS = {
  ...WITH_PARTS,
  variants: {
    orderBy: { sequence: "asc" },
    include: { size: { select: { code: true } }, colour: { select: { name: true, hex: true } } },
  },
  category: {
    select: {
      parcelLengthMm: true,
      parcelWidthMm: true,
      parcelHeightMm: true,
      parcelWeightGrams: true,
    },
  },
} as const;

/** Les libellés que la fiche montre à côté des identifiants, par déclinaison. */
interface VariantLabels {
  readonly sizeCode: string | null;
  readonly colour: { readonly name: unknown; readonly hex: string } | null;
}

/**
 * La fiche publiée : l'adresse se résout par clé primaire (`resolveProductSlug`),
 * puis le produit se lit d'UNE lecture Prisma, déclinaisons, axes, galeries
 * et libellés joints — un nombre de requêtes fixe, quel que soit le nombre de
 * déclinaisons (§ 8.2).
 */
@Injectable()
export class PrismaPublishedProductReader extends PublishedProductReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async bySlug(slug: string): Promise<PublishedProductLookup | null> {
    const resolution = resolveProductSlug(await readProductSlugHolder(this.prisma, slug));
    if (resolution === null) {
      return null;
    }
    if (resolution.kind === "redirect") {
      return { kind: "redirect", to: resolution.to };
    }
    const row = await this.prisma.folieShopProduct.findFirst({
      where: { id: resolution.productId, status: "published" },
      include: PUBLISHED_PARTS,
    });
    if (row === null || row.slug === null) {
      return null;
    }
    const labels = new Map<string, VariantLabels>(
      row.variants.map((variant) => [
        variant.id,
        { sizeCode: variant.size?.code ?? null, colour: variant.colour },
      ]),
    );
    const view = toView(row, row.category);
    const variants = view.variants.flatMap((variant) => published(view, variant, labels));
    const choosable = variants.some((variant) => variant.id === view.defaultVariantId);
    return {
      kind: "product",
      product: {
        id: view.id,
        slug: row.slug,
        name: view.name,
        categoryId: view.categoryId,
        seo: view.seo,
        defaultVariantId: choosable ? view.defaultVariantId : null,
        variants,
        garment: view.garment,
        fitting: view.fitting,
        media: view.media,
      },
    };
  }
}

/** Une déclinaison choisissable — active, pourvue d'un prix — avec ses libellés ; sinon rien. */
function published(
  view: Omit<ProductView, "categoryName">,
  variant: ProductView["variants"][number],
  labels: ReadonlyMap<string, VariantLabels>,
): PublishedVariantView[] {
  if (variant.status !== "active" || variant.priceCents === null) {
    return [];
  }
  const label = labels.get(variant.id);
  const format = view.axes.formats.find((candidate) => candidate.id === variant.formatId);
  const colour = label?.colour ?? null;
  return [
    {
      id: variant.id,
      sku: variant.sku,
      size: variant.sizeId === null ? null : { id: variant.sizeId, code: sizeCodeOf(label) },
      colour:
        variant.colourId === null || colour === null
          ? null
          : {
              id: variant.colourId,
              name: readLocalizedColumn(
                FOLIE_SHOP_LANGUAGES,
                colour.name,
                "folie_shop.colour.name",
              ),
              hex: colour.hex,
            },
      format: format === undefined ? null : { id: format.id, label: format.label },
      priceCents: variant.priceCents,
    },
  ];
}

/** Une déclinaison qui cite une taille a sa ligne de taille : la clé étrangère le tient. */
function sizeCodeOf(label: VariantLabels | undefined): string {
  if (label?.sizeCode === undefined || label.sizeCode === null) {
    throw new CorruptedRecordError("folie_shop.variant.size_id");
  }
  return label.sizeCode;
}
