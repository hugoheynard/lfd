import { Module } from "@nestjs/common";

import { AdminListingController } from "./listing/http/admin-listing.controller.js";
import { CATALOGUE_CHANNEL_PROVIDERS, CATALOGUE_READINGS } from "./catalogue-channel.providers.js";
import { FolieShopPlatformJournalModule } from "./channels/platform-journal.module.js";
import { ArchiveCategoryHandler } from "./category/application/archive-category.js";
import { ChangeCategorySlugHandler } from "./category/application/change-category-slug.js";
import { ChangeCategoryTemplateHandler } from "./category/application/change-category-template.js";
import { DeclareCategoryHandler } from "./category/application/declare-category.js";
import { DeleteCategoryHandler } from "./category/application/delete-category.js";
import { GetCategoryHandler } from "./category/application/get-category.js";
import { ListCategoriesHandler } from "./category/application/list-categories.js";
import { MoveCategoryHandler } from "./category/application/move-category.js";
import { RenameCategoryHandler } from "./category/application/rename-category.js";
import { RestoreCategoryHandler } from "./category/application/restore-category.js";
import { SetCategoryRankHandler } from "./category/application/set-category-rank.js";
import { SetCategorySeoHandler } from "./category/application/set-category-seo.js";
import { CategoryContentsReader } from "./category/domain/ports/category-contents.js";
import { CategoryLineage } from "./category/domain/ports/category-lineage.js";
import { CategorySlugHolders } from "./category/domain/ports/category-slug-holders.js";
import { CategoryTreeLock } from "./category/domain/ports/category-tree-lock.js";
import { CategoryReader } from "./category/domain/ports/category.reader.js";
import { CategoryRepository } from "./category/domain/ports/category.repository.js";
import { AdminCategoriesController } from "./category/http/admin-categories.controller.js";
import { PrismaCategoryContentsReader } from "./category/infrastructure/prisma-category-contents.js";
import { PrismaCategoryLineage } from "./category/infrastructure/prisma-category-lineage.js";
import { PrismaCategoryTreeLock } from "./category/infrastructure/prisma-category-tree-lock.js";
import { PrismaCategorySlugHolders } from "./category/infrastructure/prisma-category-slug-holders.js";
import { PrismaCategoryReader } from "./category/infrastructure/prisma-category.reader.js";
import { PrismaCategoryRepository } from "./category/infrastructure/prisma-category.repository.js";
import { AddCollectionProductHandler } from "./collection/application/add-collection-product.js";
import { ArchiveCollectionHandler } from "./collection/application/archive-collection.js";
import { ChangeCollectionSlugHandler } from "./collection/application/change-collection-slug.js";
import { DeclareCollectionHandler } from "./collection/application/declare-collection.js";
import { DeleteCollectionHandler } from "./collection/application/delete-collection.js";
import { GetCollectionHandler } from "./collection/application/get-collection.js";
import { ListCollectionsHandler } from "./collection/application/list-collections.js";
import { RemoveCollectionProductHandler } from "./collection/application/remove-collection-product.js";
import { RenameCollectionHandler } from "./collection/application/rename-collection.js";
import { ReorderCollectionProductsHandler } from "./collection/application/reorder-collection-products.js";
import { RestoreCollectionHandler } from "./collection/application/restore-collection.js";
import { ScheduleCollectionHandler } from "./collection/application/schedule-collection.js";
import { SetCollectionCoverHandler } from "./collection/application/set-collection-cover.js";
import { SetCollectionSeoHandler } from "./collection/application/set-collection-seo.js";
import { CollectionImageHolders } from "./collection/domain/ports/collection-image-holders.js";
import { CollectionProducts } from "./collection/domain/ports/collection-products.js";
import { CollectionSlugHolders } from "./collection/domain/ports/collection-slug-holders.js";
import { CollectionReader } from "./collection/domain/ports/collection.reader.js";
import { CollectionRepository } from "./collection/domain/ports/collection.repository.js";
import { AdminCollectionProductsController } from "./collection/http/admin-collection-products.controller.js";
import { AdminCollectionsController } from "./collection/http/admin-collections.controller.js";
import { PrismaCollectionImageHolders } from "./collection/infrastructure/prisma-collection-image-holders.js";
import { PrismaCollectionProducts } from "./collection/infrastructure/prisma-collection-products.js";
import { PrismaCollectionSlugHolders } from "./collection/infrastructure/prisma-collection-slug-holders.js";
import { PrismaCollectionReader } from "./collection/infrastructure/prisma-collection.reader.js";
import { PrismaCollectionRepository } from "./collection/infrastructure/prisma-collection.repository.js";
import { CollectionMediaCarriers } from "./collection/media/collection-media-carriers.js";
import { SetProductionReferenceHandler } from "./product/details/set-production-reference.js";
import { SetVariantBarcodeHandler } from "./product/details/set-variant-barcode.js";
import { SetVariantPackageHandler } from "./product/details/set-variant-package.js";
import { SetVariantPackagesHandler } from "./product/details/set-variant-packages.js";
import { SetVariantSupplierReferenceHandler } from "./product/details/set-variant-supplier-reference.js";
import { PublicationCheck } from "./product/application/publication-support.js";
import { GtinHolders } from "./product/domain/ports/gtin-holders.js";
import { ProductSlugHolders } from "./product/domain/ports/product-slug-holders.js";
import { ProductSlugResolver } from "./product/domain/ports/product-slug-resolver.js";
import { PublicationRequirements } from "./product/domain/ports/publication-requirements.js";
import { PrismaProductSlugHolders } from "./product/infrastructure/prisma-product-slug-holders.js";
import { PrismaProductSlugResolver } from "./product/infrastructure/prisma-product-slug-resolver.js";
import { PrismaPublicationRequirements } from "./product/infrastructure/prisma-publication-requirements.js";
import { GetPublicationGapsHandler } from "./product/publication/get-publication-gaps.js";
import { PublishProductHandler } from "./product/publication/publish-product.js";
import { UnpublishProductHandler } from "./product/publication/unpublish-product.js";
import { ChangeProductSlugHandler } from "./product/seo/change-product-slug.js";
import { SetProductSeoHandler } from "./product/seo/set-product-seo.js";
import { ProductImageHolders } from "./product/domain/ports/product-image-holders.js";
import { GetGarmentVocabularyHandler } from "./product/garment/get-garment-vocabulary.js";
import { SetProductFitHandler } from "./product/garment/set-product-fit.js";
import { SetProductGarmentHandler } from "./product/garment/set-product-garment.js";
import { AdminGarmentVocabularyController } from "./product/http/admin-garment-vocabulary.controller.js";
import { AdminProductPresentationController } from "./product/http/admin-product-presentation.controller.js";
import { PrismaProductImageHolders } from "./product/infrastructure/prisma-product-image-holders.js";
import { ProductMediaCarriers } from "./product/media/product-media-carriers.js";
import { SetColourMediaHandler } from "./product/media/set-colour-media.js";
import { SetProductGalleryHandler } from "./product/media/set-product-gallery.js";
import { ProductAxisSources } from "./product/domain/ports/product-axis-sources.js";
import { ProductCategories } from "./product/domain/ports/product-categories.js";
import { ProductCodeAvailability } from "./product/domain/ports/product-code-availability.js";
import { ProductReader } from "./product/domain/ports/product.reader.js";
import { ProductRepository } from "./product/domain/ports/product.repository.js";
import { VariantPriceHistoryReader } from "./product/domain/ports/variant-price-history.reader.js";
import { AdminProductPublicationController } from "./product/http/admin-product-publication.controller.js";
import { AdminProductVariantsController } from "./product/http/admin-product-variants.controller.js";
import { AdminProductsController } from "./product/http/admin-products.controller.js";
import { PrismaGtinHolders } from "./product/infrastructure/prisma-gtin-holders.js";
import { PrismaProductAxisSources } from "./product/infrastructure/prisma-product-axis-sources.js";
import { PrismaProductCategories } from "./product/infrastructure/prisma-product-categories.js";
import { PrismaProductCodeAvailability } from "./product/infrastructure/prisma-product-code-availability.js";
import { PrismaProductReader } from "./product/infrastructure/prisma-product.reader.js";
import { PrismaProductRepository } from "./product/infrastructure/prisma-product.repository.js";
import { PrismaVariantPriceHistoryReader } from "./product/infrastructure/prisma-variant-price-history.reader.js";
import { ArchiveProductHandler } from "./product/lifecycle/archive-product.js";
import { DeclareProductAxesHandler } from "./product/lifecycle/declare-product-axes.js";
import { DeleteProductHandler } from "./product/lifecycle/delete-product.js";
import { DraftProductHandler } from "./product/lifecycle/draft-product.js";
import { GetProductHandler } from "./product/lifecycle/get-product.js";
import { ListProductsHandler } from "./product/lifecycle/list-products.js";
import { MoveProductHandler } from "./product/lifecycle/move-product.js";
import { RenameProductHandler } from "./product/lifecycle/rename-product.js";
import { RestoreProductHandler } from "./product/lifecycle/restore-product.js";
import { GetVariantPriceHistoryHandler } from "./product/pricing-history/get-variant-price-history.js";
import { AddVariantHandler } from "./product/variants/add-variant.js";
import { ChangeVariantPriceHandler } from "./product/variants/change-variant-price.js";
import { ChangeVariantPricesHandler } from "./product/variants/change-variant-prices.js";
import { DeleteVariantHandler } from "./product/variants/delete-variant.js";
import { DiscontinueVariantHandler } from "./product/variants/discontinue-variant.js";
import { GenerateVariantsHandler } from "./product/variants/generate-variants.js";
import { ReactivateVariantHandler } from "./product/variants/reactivate-variant.js";
import { SetDefaultVariantHandler } from "./product/variants/set-default-variant.js";
import { ArchiveColourHandler } from "./reference/colour/application/archive-colour.js";
import { ChangeColourHexHandler } from "./reference/colour/application/change-colour-hex.js";
import { DeclareColourHandler } from "./reference/colour/application/declare-colour.js";
import { DeleteColourHandler } from "./reference/colour/application/delete-colour.js";
import { GetColourHandler } from "./reference/colour/application/get-colour.js";
import { ListColoursHandler } from "./reference/colour/application/list-colours.js";
import { RenameColourHandler } from "./reference/colour/application/rename-colour.js";
import { RestoreColourHandler } from "./reference/colour/application/restore-colour.js";
import { ColourNameHolders } from "./reference/colour/domain/ports/colour-name-holders.js";
import { ColourReader } from "./reference/colour/domain/ports/colour.reader.js";
import { ColourRepository } from "./reference/colour/domain/ports/colour.repository.js";
import { AdminColoursController } from "./reference/colour/http/admin-colours.controller.js";
import { PrismaColourNameHolders } from "./reference/colour/infrastructure/prisma-colour-name-holders.js";
import { PrismaColourReader } from "./reference/colour/infrastructure/prisma-colour.reader.js";
import { PrismaColourRepository } from "./reference/colour/infrastructure/prisma-colour.repository.js";
import { AddSizeHandler } from "./reference/size-chart/application/add-size.js";
import { ArchiveSizeChartHandler } from "./reference/size-chart/application/archive-size-chart.js";
import { DeclareSizeChartHandler } from "./reference/size-chart/application/declare-size-chart.js";
import { DeleteSizeChartHandler } from "./reference/size-chart/application/delete-size-chart.js";
import { GetSizeChartHandler } from "./reference/size-chart/application/get-size-chart.js";
import { ListSizeChartsHandler } from "./reference/size-chart/application/list-size-charts.js";
import { RenameSizeChartHandler } from "./reference/size-chart/application/rename-size-chart.js";
import { ReorderSizesHandler } from "./reference/size-chart/application/reorder-sizes.js";
import { RestoreSizeChartHandler } from "./reference/size-chart/application/restore-size-chart.js";
import { RestoreSizeHandler } from "./reference/size-chart/application/restore-size.js";
import { RetireSizeHandler } from "./reference/size-chart/application/retire-size.js";
import { SetSizeMeasurementsHandler } from "./reference/size-chart/application/set-size-measurements.js";
import { SizeChartReader } from "./reference/size-chart/domain/ports/size-chart.reader.js";
import { SizeChartRepository } from "./reference/size-chart/domain/ports/size-chart.repository.js";
import { AdminSizeChartsController } from "./reference/size-chart/http/admin-size-charts.controller.js";
import { AdminSizesController } from "./reference/size-chart/http/admin-sizes.controller.js";
import { PrismaSizeChartReader } from "./reference/size-chart/infrastructure/prisma-size-chart.reader.js";
import { PrismaSizeChartRepository } from "./reference/size-chart/infrastructure/prisma-size-chart.repository.js";

/**
 * **Le catalogue de la Folie Shop** — son référentiel (grilles de tailles,
 * couleurs), ses catégories, ses produits et ses collections
 * (`plan-catalogue.md`, § 4).
 *
 * Ce qui en sort : ce que produits et collections répondent à la médiathèque
 * (`ProductMediaCarriers`, `CollectionMediaCarriers`), et les lectures que le
 * catalogue publie (`catalogue/channels/index.ts`, § 6), pour les
 * sous-contextes du bloc qui viendront les lire (boutique, panier, stock,
 * commande).
 */
@Module({
  imports: [FolieShopPlatformJournalModule],
  controllers: [
    AdminSizeChartsController,
    AdminSizesController,
    AdminColoursController,
    AdminCategoriesController,
    AdminProductsController,
    AdminProductVariantsController,
    AdminProductPresentationController,
    AdminProductPublicationController,
    AdminGarmentVocabularyController,
    AdminCollectionsController,
    AdminCollectionProductsController,
    AdminListingController,
  ],
  providers: [
    { provide: SizeChartRepository, useClass: PrismaSizeChartRepository },
    { provide: SizeChartReader, useClass: PrismaSizeChartReader },
    { provide: ColourRepository, useClass: PrismaColourRepository },
    { provide: ColourReader, useClass: PrismaColourReader },
    { provide: ColourNameHolders, useClass: PrismaColourNameHolders },
    DeclareSizeChartHandler,
    RenameSizeChartHandler,
    AddSizeHandler,
    ReorderSizesHandler,
    RetireSizeHandler,
    RestoreSizeHandler,
    SetSizeMeasurementsHandler,
    ArchiveSizeChartHandler,
    RestoreSizeChartHandler,
    DeleteSizeChartHandler,
    ListSizeChartsHandler,
    GetSizeChartHandler,
    DeclareColourHandler,
    RenameColourHandler,
    ChangeColourHexHandler,
    ArchiveColourHandler,
    RestoreColourHandler,
    DeleteColourHandler,
    ListColoursHandler,
    GetColourHandler,
    { provide: CategoryRepository, useClass: PrismaCategoryRepository },
    { provide: CategoryReader, useClass: PrismaCategoryReader },
    { provide: CategoryLineage, useClass: PrismaCategoryLineage },
    { provide: CategoryContentsReader, useClass: PrismaCategoryContentsReader },
    { provide: CategorySlugHolders, useClass: PrismaCategorySlugHolders },
    { provide: CategoryTreeLock, useClass: PrismaCategoryTreeLock },
    DeclareCategoryHandler,
    RenameCategoryHandler,
    ChangeCategoryTemplateHandler,
    MoveCategoryHandler,
    SetCategoryRankHandler,
    ChangeCategorySlugHandler,
    SetCategorySeoHandler,
    ArchiveCategoryHandler,
    RestoreCategoryHandler,
    DeleteCategoryHandler,
    ListCategoriesHandler,
    GetCategoryHandler,
    { provide: ProductRepository, useClass: PrismaProductRepository },
    { provide: ProductReader, useClass: PrismaProductReader },
    { provide: ProductCategories, useClass: PrismaProductCategories },
    { provide: ProductAxisSources, useClass: PrismaProductAxisSources },
    { provide: ProductCodeAvailability, useClass: PrismaProductCodeAvailability },
    { provide: VariantPriceHistoryReader, useClass: PrismaVariantPriceHistoryReader },
    { provide: GtinHolders, useClass: PrismaGtinHolders },
    DraftProductHandler,
    RenameProductHandler,
    MoveProductHandler,
    DeclareProductAxesHandler,
    ArchiveProductHandler,
    RestoreProductHandler,
    DeleteProductHandler,
    ListProductsHandler,
    GetProductHandler,
    AddVariantHandler,
    GenerateVariantsHandler,
    ChangeVariantPriceHandler,
    ChangeVariantPricesHandler,
    SetDefaultVariantHandler,
    DiscontinueVariantHandler,
    ReactivateVariantHandler,
    DeleteVariantHandler,
    GetVariantPriceHistoryHandler,
    SetVariantPackageHandler,
    SetVariantPackagesHandler,
    SetVariantBarcodeHandler,
    SetVariantSupplierReferenceHandler,
    SetProductionReferenceHandler,
    SetProductGarmentHandler,
    SetProductFitHandler,
    GetGarmentVocabularyHandler,
    SetProductGalleryHandler,
    SetColourMediaHandler,
    { provide: ProductImageHolders, useClass: PrismaProductImageHolders },
    ProductMediaCarriers,
    { provide: PublicationRequirements, useClass: PrismaPublicationRequirements },
    { provide: ProductSlugHolders, useClass: PrismaProductSlugHolders },
    { provide: ProductSlugResolver, useClass: PrismaProductSlugResolver },
    PublicationCheck,
    ChangeProductSlugHandler,
    SetProductSeoHandler,
    PublishProductHandler,
    UnpublishProductHandler,
    GetPublicationGapsHandler,
    { provide: CollectionRepository, useClass: PrismaCollectionRepository },
    { provide: CollectionReader, useClass: PrismaCollectionReader },
    { provide: CollectionSlugHolders, useClass: PrismaCollectionSlugHolders },
    { provide: CollectionProducts, useClass: PrismaCollectionProducts },
    { provide: CollectionImageHolders, useClass: PrismaCollectionImageHolders },
    DeclareCollectionHandler,
    RenameCollectionHandler,
    ChangeCollectionSlugHandler,
    AddCollectionProductHandler,
    RemoveCollectionProductHandler,
    ReorderCollectionProductsHandler,
    ScheduleCollectionHandler,
    SetCollectionCoverHandler,
    SetCollectionSeoHandler,
    ArchiveCollectionHandler,
    RestoreCollectionHandler,
    DeleteCollectionHandler,
    ListCollectionsHandler,
    GetCollectionHandler,
    CollectionMediaCarriers,
    ...CATALOGUE_CHANNEL_PROVIDERS,
  ],
  // Les seuls fournisseurs qui sortent : ce que le catalogue répond à la
  // médiathèque, que la racine ajoute aux porteurs (`appBootstrap/media-carriers.module.ts`),
  // et ses lectures publiées.
  exports: [ProductMediaCarriers, CollectionMediaCarriers, ...CATALOGUE_READINGS],
})
export class FolieShopCatalogueModule {}
