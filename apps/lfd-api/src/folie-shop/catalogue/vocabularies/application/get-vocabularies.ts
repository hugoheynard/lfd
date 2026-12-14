import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CategoryReader, type CategoryNode } from "../../category/domain/ports/category.reader.js";
import { buildCategoryTree } from "../../category/domain/services/category-tree.js";
import {
  GARMENT_VOCABULARY,
  type GarmentVocabulary,
} from "../../product/garment/get-garment-vocabulary.js";
import {
  ColourReader,
  type ColourView,
} from "../../reference/colour/domain/ports/colour.reader.js";
import {
  SizeChartReader,
  type SizeChartView,
} from "../../reference/size-chart/domain/ports/size-chart.reader.js";

/**
 * **Tout ce qu'un écran du catalogue propose de choisir**, en une réponse
 * (`plan-catalogue.md`, § 8.0) : ce qui est en service, rien d'archivé.
 */
export interface VocabulariesView {
  /** Les grilles en service et leurs tailles, retirées comprises (marquées). */
  readonly sizeCharts: readonly SizeChartView[];
  readonly colours: readonly ColourView[];
  /** L'arbre des catégories en service, dans l'ordre du menu. */
  readonly categories: readonly CategoryNode[];
  readonly garment: GarmentVocabulary;
}

export class GetVocabulariesQuery {}

/**
 * Trois lectures, une par référentiel, quel que soit le nombre d'éléments :
 * chaque port de lecture rend sa liste en une requête. Le vocabulaire textile
 * ne lit rien, il ne change qu'avec le code.
 */
@QueryHandler(GetVocabulariesQuery)
export class GetVocabulariesHandler implements IQueryHandler<
  GetVocabulariesQuery,
  VocabulariesView
> {
  constructor(
    private readonly sizeCharts: SizeChartReader,
    private readonly colours: ColourReader,
    private readonly categories: CategoryReader,
  ) {}

  async execute(): Promise<VocabulariesView> {
    const [sizeCharts, colours, categories] = await Promise.all([
      this.sizeCharts.list("active"),
      this.colours.list("active"),
      this.categories.list("active"),
    ]);
    return {
      sizeCharts,
      colours,
      categories: buildCategoryTree(categories),
      garment: GARMENT_VOCABULARY,
    };
  }
}
