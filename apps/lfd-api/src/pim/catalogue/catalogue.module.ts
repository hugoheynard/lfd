import { CATALOGUE_READINGS, CATALOGUE_READING_PORTS } from "./catalogue-readings.providers.js";
import { ListProductComplianceWarningsHandler } from "./product/regulatory/list-product-compliance-warnings.js";
import { ApplyIngredientAllergenPropagationHandler } from "./product/regulatory/apply-ingredient-allergen-propagation.js";
import { PreviewIngredientAllergenPropagationHandler } from "./product/regulatory/preview-ingredient-allergen-propagation.js";
import { ReadProductIngredientAllergensHandler } from "./product/regulatory/read-product-ingredient-allergens.js";
import { Module } from "@nestjs/common";

import { BrandModule } from "../../platform/brand/brand.module.js";
import { ExportAllergenMatrixCsvHandler } from "./allergen-matrix/application/export-allergen-matrix-csv.js";
import { ExportAllergenMatrixPdfHandler } from "./allergen-matrix/application/export-allergen-matrix-pdf.js";
import { GetAllergenMatrixHandler } from "./allergen-matrix/application/get-allergen-matrix.js";
import { AllergenMatrixRenderer } from "./allergen-matrix/domain/ports/allergen-matrix.renderer.js";
import { AllergenMatrixSource } from "./allergen-matrix/domain/ports/allergen-matrix.source.js";
import { AllergenMatrixController } from "./allergen-matrix/http/allergen-matrix.controller.js";
import { PdfAllergenMatrixRenderer } from "./allergen-matrix/infrastructure/pdf-allergen-matrix.renderer.js";
import { RepositoryAllergenMatrixSource } from "./allergen-matrix/infrastructure/repository-allergen-matrix.source.js";
import { VatRatesModule } from "../reference/vat-rates/vat-rates.module.js";
import { PimDatabaseModule } from "../database/pim-database.module.js";
import { PimChangesModule } from "../changes/pim-changes.module.js";
import { ArchiveCategoryHandler } from "./category/application/archive-category.js";
import { ArchiveProductHandler } from "./product/lifecycle/archive-product.js";
import { DeleteProductHandler } from "./product/lifecycle/delete-product.js";
import { CreateCategoryHandler } from "./category/application/create-category.js";
import { AddProductVariantHandler } from "./product/variants/add-product-variant.js";
import { RenameProductVariantHandler } from "./product/variants/rename-product-variant.js";
import { SetVariantShopNameHandler } from "./product/variants/set-variant-shop-name.js";
import { AlignVariantOnDefaultHandler } from "./product/variants/align-variant-on-default.js";
import { CreateProductHandler } from "./product/lifecycle/create-product.js";
import { GetCategoryDetailHandler } from "./category/application/get-category-detail.js";
import { ListCategoriesHandler } from "./category/application/list-categories.js";
import { SetCategoryMediaHandler } from "./category/application/set-category-media.js";
import { UpdateCategoryEditorialHandler } from "./category/application/update-category-editorial.js";
import { CategoryEditorialReader } from "./category/domain/ports/category-editorial-reader.js";
import { CategoryEditorialRepository } from "./category/domain/ports/category-editorial.repository.js";
import { PrismaCategoryEditorialReader } from "./category/infrastructure/prisma-category-editorial.reader.js";
import { PrismaCategoryEditorialRepository } from "./category/infrastructure/prisma-category-editorial.repository.js";
import { MoveCategoryHandler } from "./category/application/move-category.js";
import { ReorderCategoriesHandler } from "./category/application/reorder-categories.js";
import { RenameCategoryHandler } from "./category/application/rename-category.js";
import { SetCategoryVatHandler } from "./category/application/set-category-vat.js";
import { SaveVariantAllergensHandler } from "./product/regulatory/save-variant-allergens.js";
import { SaveVariantNutritionHandler } from "./product/regulatory/save-variant-nutrition.js";
import { GetProductDetailHandler } from "./product/lifecycle/get-product-detail.js";
import { ListProductsHandler } from "./product/lifecycle/list-products.js";
import { DeclareProductReadyHandler } from "./product/readiness/declare-product-ready.js";
import { WithdrawProductReadinessHandler } from "./product/readiness/withdraw-product-readiness.js";
import { GetProductReadinessHandler } from "./product/readiness/get-product-readiness.js";
import { ActivateProductHandler } from "./product/lifecycle/activate-product.js";
import { SetProductAudienceHandler } from "./product/sale/set-product-audience.js";
import { SetProductMinQuantitiesHandler } from "./product/sale/set-product-min-quantities.js";
import { DiscontinueProductVariantHandler } from "./product/variants/discontinue-product-variant.js";
import { DetachProductVariantHandler } from "./product/variants/detach-product-variant.js";
import { RestoreProductVariantHandler } from "./product/variants/restore-product-variant.js";
import { MakeVariantDefaultHandler } from "./product/variants/make-variant-default.js";
import { DefaultVariantChangeGate } from "./product/domain/ports/default-variant-change-gate.js";
import { DefaultVariantChangeOpen } from "./product/domain/services/default-variant-change-open.js";
import { SetCategoryAudienceHandler } from "./category/application/set-category-audience.js";
import { DeactivateProductHandler } from "./product/lifecycle/deactivate-product.js";
import { RestoreProductHandler } from "./product/lifecycle/restore-product.js";
import { SetProductMediaHandler } from "./product/media/set-product-media.js";
import { OnMediaAssetDescribedHandler } from "./product/media/on-media-asset-described.js";
import { ProductImageUsage } from "./product/domain/ports/product-image-usage.js";
import { IllustratedProductsReader } from "./product/domain/ports/illustrated-products.reader.js";
import { PrismaIllustratedProductsReader } from "./product/infrastructure/prisma-illustrated-products.reader.js";
import { PrismaProductImageUsage } from "./product/infrastructure/prisma-product-image-usage.js";
import { SetProductOperationOnlyHandler } from "./product/sale/set-product-operation-only.js";
import { SetProductColdRequirementHandler } from "./product/sale/set-product-cold-requirement.js";
import { SetVariantCustomRecipeHandler } from "./product/variants/set-variant-custom-recipe.js";
import { SetVariantMediaHandler } from "./product/variants/set-variant-media.js";
import { VariantVisualsRepository } from "./product/domain/ports/variant-visuals.repository.js";
import { PrismaVariantVisualsRepository } from "./product/infrastructure/prisma-variant-visuals.repository.js";
import { SetVariantAudienceHandler } from "./product/variants/set-variant-audience.js";
import { SetProductVatHandler } from "./product/sale/set-product-vat.js";
import { UpdateProductEditorialHandler } from "./product/media/update-product-editorial.js";
import { UpdateProductIdentityHandler } from "./product/lifecycle/update-product-identity.js";
import { UpdateVariantPricingHandler } from "./product/sale/update-variant-pricing.js";
import { SalesContextsModule } from "../reference/sales-contexts/sales-contexts.module.js";
import { CategoryRepository } from "./category/domain/ports/category.repository.js";
import { ProductCountReader } from "./category/domain/ports/product-count.reader.js";
import { CatalogRevisionRepository } from "./revision/domain/ports/catalog-revision.repository.js";
import { CatalogRevisionSource } from "./revision/domain/ports/catalog-revision.source.js";
import { DiffCatalogRevisionsHandler } from "./revision/application/diff-catalog-revisions.js";
import { GetCatalogOverviewHandler } from "./revision/application/get-catalog-overview.js";
import { RenameCatalogRevisionHandler } from "./revision/application/rename-catalog-revision.js";
import { ListCatalogRevisionsHandler } from "./revision/application/list-catalog-revisions.js";
import { TakeCatalogRevisionHandler } from "./revision/application/take-catalog-revision.js";
import { CatalogRevisionController } from "./revision/http/catalog-revision.controller.js";
import { PrismaCatalogRevisionRepository } from "./revision/infrastructure/prisma-catalog-revision.repository.js";
import { ComposedCatalogRevisionSource } from "./revision/infrastructure/composed-catalog-revision.source.js";
import { CatalogOverviewReader } from "./revision/domain/ports/catalog-overview.reader.js";
import { TalliedCatalogOverviewReader } from "./revision/infrastructure/tallied-catalog-overview.reader.js";
import { RevisionsHoldingReader } from "./revision/domain/ports/revisions-holding.reader.js";
import { PrismaRevisionsHoldingReader } from "./revision/infrastructure/prisma-revisions-holding.reader.js";
import { EditorialReader } from "./product/domain/ports/editorial-reader.js";
import { ReadinessReader } from "./product/domain/ports/readiness.reader.js";
import { ReadinessRepository } from "./product/domain/ports/readiness.repository.js";
import { EditorialRepository } from "./product/domain/ports/editorial.repository.js";
import { NutritionValuesRepository } from "./product/domain/ports/nutrition-values.repository.js";
import { VariantAllergensRepository } from "./product/domain/ports/variant-allergens.repository.js";
import { ProductRepository } from "./product/domain/ports/product.repository.js";
import { CategoryController } from "./category/http/category.controller.js";
import { ProductController } from "./product/http/product.controller.js";
import { ProductIngredientAllergensController } from "./product/http/product-ingredient-allergens.controller.js";
import { CatalogueSearchController } from "./search/http/catalogue-search.controller.js";
import { SearchCatalogueHandler } from "./search/search-catalogue.js";
import { ProductSaleUnitUsageController } from "./product/http/product-sale-unit-usage.controller.js";
import { GetProductSaleUnitUsageHandler } from "./product/sale/get-product-sale-unit-usage.js";
import { ProductMinQuantitiesController } from "./product/http/product-min-quantities.controller.js";
import { ProductDeletionController } from "./product/http/product-deletion.controller.js";
import { VariantCustomRecipeController } from "./product/http/variant-custom-recipe.controller.js";
import { ProductOptionGroupsController } from "./product/http/product-option-groups.controller.js";
import { PRODUCT_OPTION_PROVIDERS } from "./product/options/product-option.providers.js";
import { ProductOptionActivationsReader } from "./product/domain/ports/product-option-activations.reader.js";
import { ProductOptionsModule } from "../reference/product-options/product-options.module.js";
import { VariantMediaController } from "./product/http/variant-media.controller.js";
import { VariantAudienceController } from "./product/http/variant-audience.controller.js";
import { ProductVariantLifecycleController } from "./product/http/product-variant-lifecycle.controller.js";
import { ReadAllergenReferenceHandler } from "./shared/application/read-allergen-reference.js";
import { ReferenceController } from "./shared/http/reference.controller.js";
import { PrismaCategoryRepository } from "./category/infrastructure/prisma-category.repository.js";
import { PrismaProductCountReader } from "./product/infrastructure/prisma-product-count.reader.js";
import { PrismaEditorialReader } from "./product/infrastructure/prisma-editorial-reader.js";
import { DetachmentLineageReader } from "./product/domain/ports/detachment-lineage.reader.js";
import { PrismaDetachmentLineageReader } from "./product/infrastructure/prisma-detachment-lineage.reader.js";
import { PublishedAllergensReader } from "./product/domain/ports/published-allergens.reader.js";
import { PrismaPublishedAllergensReader } from "./product/infrastructure/prisma-published-allergens.reader.js";
import { PrismaReadinessReader } from "./product/infrastructure/prisma-readiness.reader.js";
import { PrismaReadinessRepository } from "./product/infrastructure/prisma-readiness.repository.js";
import { PrismaEditorialRepository } from "./product/infrastructure/prisma-editorial.repository.js";
import { PrismaNutritionValuesRepository } from "./product/infrastructure/prisma-nutrition-values.repository.js";
import { PrismaVariantAllergensRepository } from "./product/infrastructure/prisma-variant-allergens.repository.js";
import { PrismaProductRepository } from "./product/infrastructure/prisma-product.repository.js";
import { GetProductHistoryHandler } from "./history/application/get-product-history.js";
import { ProductLineageReader } from "./history/domain/ports/product-lineage.reader.js";
import { ProductHistoryController } from "./history/http/product-history.controller.js";
import { ComposedProductLineageReader } from "./history/infrastructure/composed-product-lineage.reader.js";
import { SKU_AVAILABILITY } from "./product/domain/ports/sku-availability.js";
import { PrismaSkuAvailability } from "./product/infrastructure/prisma-sku-availability.js";

/**
 * Câblage du module catalogue.
 *
 * Les classes abstraites (`CategoryRepository`, `ProductRepository`)
 * servent de **jetons d'injection** : l'application dépend d'elles, l'infrastructure les
 * fournit. Remplacer Prisma ne touche que ce fichier.
 */
@Module({
  // La liste des allergènes est à un autre bloc : son lecteur arrive par la
  // racine (`appBootstrap/wiring/allergens/`).
  imports: [
    PimDatabaseModule,
    PimChangesModule,
    // Le logo des papiers : la matrice des allergènes en PDF (plan §2).
    BrandModule,
    VatRatesModule,
    SalesContextsModule,
    ProductOptionsModule,
  ],
  controllers: [
    AllergenMatrixController,
    CatalogRevisionController,
    CatalogueSearchController,
    CategoryController,
    ProductController,
    ProductDeletionController,
    ProductSaleUnitUsageController,
    ProductIngredientAllergensController,
    ProductMinQuantitiesController,
    VariantCustomRecipeController,
    ProductOptionGroupsController,
    VariantAudienceController,
    VariantMediaController,
    ProductVariantLifecycleController,
    ProductHistoryController,
    ReferenceController,
  ],
  providers: [
    // L'adaptateur du canal que la MÉDIATHÈQUE déclare. Exporté, pas fourni
    // sous son token : c'est la racine qui relie les deux côtés.
    // Familles (CQRS) — un handler par cas.
    CreateCategoryHandler,
    RenameCategoryHandler,
    SetCategoryVatHandler,
    ArchiveCategoryHandler,
    ListCategoriesHandler,
    SearchCatalogueHandler,
    GetCategoryDetailHandler,
    UpdateCategoryEditorialHandler,
    SetCategoryMediaHandler,
    MoveCategoryHandler,
    ReorderCategoriesHandler,
    // Produits (CQRS) — un handler par cas.
    CreateProductHandler,
    AddProductVariantHandler,
    AlignVariantOnDefaultHandler,
    UpdateProductIdentityHandler,
    UpdateVariantPricingHandler,
    RenameProductVariantHandler,
    SetVariantShopNameHandler,
    SetProductMediaHandler,
    OnMediaAssetDescribedHandler,
    SetProductOperationOnlyHandler,
    SetProductColdRequirementHandler,
    SetVariantCustomRecipeHandler,
    SetVariantAudienceHandler,
    SetVariantMediaHandler,
    SetProductVatHandler,
    UpdateProductEditorialHandler,
    SaveVariantAllergensHandler,
    SaveVariantNutritionHandler,
    ArchiveProductHandler,
    RestoreProductHandler,
    DeleteProductHandler,
    ListProductsHandler,
    ListProductComplianceWarningsHandler,
    ReadProductIngredientAllergensHandler,
    PreviewIngredientAllergenPropagationHandler,
    ApplyIngredientAllergenPropagationHandler,
    DeclareProductReadyHandler,
    WithdrawProductReadinessHandler,
    GetProductReadinessHandler,
    ActivateProductHandler,
    SetProductAudienceHandler,
    SetProductMinQuantitiesHandler,
    DiscontinueProductVariantHandler,
    DetachProductVariantHandler,
    RestoreProductVariantHandler,
    MakeVariantDefaultHandler,
    // Fermé du L1 à la bascule de la référence du défaut, ouvert par elle
    // (`les-declinaisons.md`, L3) ; un retour arrière relie
    // `DefaultVariantChangeClosedUntilSwitch`.
    { provide: DefaultVariantChangeGate, useClass: DefaultVariantChangeOpen },
    SetCategoryAudienceHandler,
    DeactivateProductHandler,
    GetProductDetailHandler,
    GetProductSaleUnitUsageHandler,
    // L'onglet « Historique » : la lignée ici, le journal par le port global.
    GetProductHistoryHandler,
    { provide: ProductLineageReader, useClass: ComposedProductLineageReader },
    { provide: CategoryRepository, useClass: PrismaCategoryRepository },
    // Deux LECTURES posées hors du dépôt des familles : le compte de fiches
    // interroge les produits, l'existence d'un emplacement interroge les
    // emplacements. Ni l'un ni l'autre n'est la persistance d'une famille.
    { provide: ProductCountReader, useClass: PrismaProductCountReader },
    // La LECTURE de la bibliothèque est un port à part de son écriture : l'écran
    // de la médiathèque parcourt, il ne ramasse pas d'orphelins.
    { provide: ProductRepository, useClass: PrismaProductRepository },
    { provide: SKU_AVAILABILITY, useClass: PrismaSkuAvailability },
    ...CATALOGUE_READINGS,
    { provide: VariantAllergensRepository, useClass: PrismaVariantAllergensRepository },
    { provide: NutritionValuesRepository, useClass: PrismaNutritionValuesRepository },
    { provide: EditorialRepository, useClass: PrismaEditorialRepository },
    { provide: EditorialReader, useClass: PrismaEditorialReader },
    { provide: VariantVisualsRepository, useClass: PrismaVariantVisualsRepository },
    { provide: DetachmentLineageReader, useClass: PrismaDetachmentLineageReader },
    { provide: PublishedAllergensReader, useClass: PrismaPublishedAllergensReader },
    { provide: ProductImageUsage, useClass: PrismaProductImageUsage },
    { provide: IllustratedProductsReader, useClass: PrismaIllustratedProductsReader },
    { provide: CatalogRevisionRepository, useClass: PrismaCatalogRevisionRepository },
    { provide: CatalogRevisionSource, useClass: ComposedCatalogRevisionSource },
    { provide: CatalogOverviewReader, useClass: TalliedCatalogOverviewReader },
    { provide: RevisionsHoldingReader, useClass: PrismaRevisionsHoldingReader },
    TakeCatalogRevisionHandler,
    ListCatalogRevisionsHandler,
    DiffCatalogRevisionsHandler,
    GetCatalogOverviewHandler,
    RenameCatalogRevisionHandler,
    { provide: ReadinessRepository, useClass: PrismaReadinessRepository },
    { provide: ReadinessReader, useClass: PrismaReadinessReader },
    { provide: CategoryEditorialReader, useClass: PrismaCategoryEditorialReader },
    { provide: CategoryEditorialRepository, useClass: PrismaCategoryEditorialRepository },
    // La matrice des allergènes (plan AM1) : un port de lecture à elle.
    { provide: AllergenMatrixSource, useClass: RepositoryAllergenMatrixSource },
    { provide: AllergenMatrixRenderer, useClass: PdfAllergenMatrixRenderer },
    ReadAllergenReferenceHandler,
    GetAllergenMatrixHandler,
    ExportAllergenMatrixCsvHandler,
    ExportAllergenMatrixPdfHandler,
    ...PRODUCT_OPTION_PROVIDERS,
  ],
  // Seul contrat visible depuis l'extérieur : les adaptateurs de canal lisent le
  // catalogue par ce port, jamais par ses dépôts ni ses tables (ADR-13).
  //
  // Le registre des contextes n'y est plus : il a son propre module. Il sortait
  // d'ici parce qu'il y était rangé, pas parce qu'il en dépendait — et le
  // commentaire qui l'expliquait décrivait le symptôme, pas la raison.
  // `EditorialReader` sort depuis la v8 du fil : le canal B2B emporte la ligne
  // de vitrine et le packshot, et les lit en LOT pour tout le catalogue. Il
  // sort en lecture seule — l'écriture reste ici.
  exports: [
    ...CATALOGUE_READING_PORTS,
    EditorialReader,
    PublishedAllergensReader,
    // L7 de `les-declinaisons.md` : le fait d'une fiche née
    // d'un détachement porte l'ancienne référence de vente. Lecture seule.
    DetachmentLineageReader,
    ProductOptionActivationsReader,
  ],
})
export class CatalogueModule {}
