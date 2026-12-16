import type { Provider } from "@nestjs/common";

import { Journal } from "../../platform/journal/journal.js";
import { PLATFORM_JOURNAL } from "./channels/platform-journal.module.js";

import { CatalogueAnnouncer } from "./channels/catalogue-announcer.js";
import { ActiveVariantsReader } from "./channels/active-variants.reader.js";
import { ArchivedVariantsReader } from "./channels/archived-variants.reader.js";
import {
  CategoryDirectoryReader,
  ProductDirectoryReader,
} from "./channels/catalogue-directory.readers.js";
import { CategoryNamesReader } from "./channels/category-names.reader.js";
import { ListingReader } from "./channels/listing.reader.js";
import { ProductSkusReader } from "./channels/product-skus.reader.js";
import { ProductVariantsReader } from "./channels/product-variants.reader.js";
import { PublishedCollectionReader } from "./channels/published-collection.reader.js";
import { PublishedProductReader } from "./channels/published-product.reader.js";
import { ReferencePriceReader } from "./channels/reference-price.reader.js";
import { SellableVariantsReader } from "./channels/sellable-variants.reader.js";
import { VariantByBarcodeReader } from "./channels/variant-by-barcode.reader.js";
import { VariantClassificationReader } from "./channels/variant-classification.reader.js";
import { VariantSnapshotReader } from "./channels/variant-snapshot.reader.js";
import { PrismaCategoryDirectoryReader } from "./category/infrastructure/prisma-category-directory.reader.js";
import { PrismaCategoryNamesReader } from "./category/infrastructure/prisma-category-names.reader.js";
import { PrismaPublishedCollectionReader } from "./collection/infrastructure/prisma-published-collection.reader.js";
import { RebuildListingHandler } from "./listing/application/rebuild-listing.js";
import { ListingProjection } from "./listing/domain/ports/listing-projection.js";
import { ListingRebuildSources } from "./listing/domain/ports/listing-rebuild-sources.js";
import { PrismaListingProjection } from "./listing/infrastructure/prisma-listing-projection.js";
import { PrismaListingRebuildSources } from "./listing/infrastructure/prisma-listing-rebuild-sources.js";
import { PrismaListingReader } from "./listing/infrastructure/prisma-listing.reader.js";
import { PrismaActiveVariantsReader } from "./product/infrastructure/prisma-active-variants.reader.js";
import { PrismaArchivedVariantsReader } from "./product/infrastructure/prisma-archived-variants.reader.js";
import { PrismaProductDirectoryReader } from "./product/infrastructure/prisma-product-directory.reader.js";
import { PrismaProductSkusReader } from "./product/infrastructure/prisma-product-skus.reader.js";
import { PrismaProductVariantsReader } from "./product/infrastructure/prisma-product-variants.reader.js";
import { PrismaPublishedProductReader } from "./product/infrastructure/prisma-published-product.reader.js";
import { PrismaReferencePriceReader } from "./product/infrastructure/prisma-reference-price.reader.js";
import { PrismaSellableVariantsReader } from "./product/infrastructure/prisma-sellable-variants.reader.js";
import { PrismaVariantByBarcodeReader } from "./product/infrastructure/prisma-variant-by-barcode.reader.js";
import { PrismaVariantClassificationReader } from "./product/infrastructure/prisma-variant-classification.reader.js";
import { PrismaVariantSnapshotReader } from "./product/infrastructure/prisma-variant-snapshot.reader.js";

/**
 * Les lectures que le catalogue publie (`channels/index.ts`, § 6) : le
 * module les exporte, pour les sous-contextes du bloc qui les liront.
 */
export const CATALOGUE_READINGS = [
  PublishedProductReader,
  ListingReader,
  PublishedCollectionReader,
  ReferencePriceReader,
  VariantSnapshotReader,
  SellableVariantsReader,
  VariantClassificationReader,
  VariantByBarcodeReader,
  ArchivedVariantsReader,
  ActiveVariantsReader,
  ProductSkusReader,
  ProductVariantsReader,
  CategoryNamesReader,
  ProductDirectoryReader,
  CategoryDirectoryReader,
] as const;

/**
 * **Ce que le catalogue publie, câblé** (`plan-catalogue.md`, § 6, § 6.3) :
 * la vitrine filtrée et sa reconstruction, l'annonce des faits durables, et
 * chaque lecture publiée liée à son adaptateur. À part du module, qui
 * resterait sinon au-delà de la taille d'un fichier.
 */
export const CATALOGUE_CHANNEL_PROVIDERS: readonly Provider[] = [
  { provide: ListingProjection, useClass: PrismaListingProjection },
  { provide: ListingRebuildSources, useClass: PrismaListingRebuildSources },
  RebuildListingHandler,
  CatalogueAnnouncer,
  // Tout handler du catalogue qui injecte `Journal` reçoit le journal
  // annonceur : un fait que `CATALOGUE_DURABLE_FACTS` déclare part dans la
  // boîte d'envoi au moment où il s'inscrit au journal, dans la transaction
  // du geste, sans que le handler le sache ni puisse l'oublier.
  {
    provide: Journal,
    useFactory: (announcer: CatalogueAnnouncer, platform: Journal) => announcer.alongside(platform),
    inject: [CatalogueAnnouncer, PLATFORM_JOURNAL],
  },
  { provide: PublishedProductReader, useClass: PrismaPublishedProductReader },
  { provide: ListingReader, useClass: PrismaListingReader },
  { provide: PublishedCollectionReader, useClass: PrismaPublishedCollectionReader },
  { provide: ReferencePriceReader, useClass: PrismaReferencePriceReader },
  { provide: VariantSnapshotReader, useClass: PrismaVariantSnapshotReader },
  { provide: SellableVariantsReader, useClass: PrismaSellableVariantsReader },
  { provide: VariantClassificationReader, useClass: PrismaVariantClassificationReader },
  { provide: VariantByBarcodeReader, useClass: PrismaVariantByBarcodeReader },
  { provide: ArchivedVariantsReader, useClass: PrismaArchivedVariantsReader },
  { provide: ActiveVariantsReader, useClass: PrismaActiveVariantsReader },
  { provide: ProductSkusReader, useClass: PrismaProductSkusReader },
  { provide: ProductVariantsReader, useClass: PrismaProductVariantsReader },
  { provide: CategoryNamesReader, useClass: PrismaCategoryNamesReader },
  { provide: ProductDirectoryReader, useClass: PrismaProductDirectoryReader },
  { provide: CategoryDirectoryReader, useClass: PrismaCategoryDirectoryReader },
];
