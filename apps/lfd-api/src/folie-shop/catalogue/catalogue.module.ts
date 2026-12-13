import { Module } from "@nestjs/common";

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
 * couleurs) et ses catégories (`plan-catalogue.md`, § 4). Les contextes
 * suivants (produit…) s'ajoutent ici.
 *
 * Aucun port n'en sort : ce que le catalogue publie aux autres passera par
 * `catalogue/channels/` (lot C8).
 */
@Module({
  controllers: [
    AdminSizeChartsController,
    AdminSizesController,
    AdminColoursController,
    AdminCategoriesController,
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
  ],
})
export class FolieShopCatalogueModule {}
