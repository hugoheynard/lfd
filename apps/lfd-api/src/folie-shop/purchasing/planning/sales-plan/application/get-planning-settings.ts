import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CategoryNamesReader, type LocalizedText } from "../../../../catalogue/channels/index.js";
import { PurchaseCoverageReader } from "../../forecast/domain/ports/purchase-coverages.js";
import type { SizeWeight } from "../domain/entities/size-curve.js";
import { SizeCurveReader } from "../domain/ports/size-curves.js";

/** Les réglages d'une catégorie ; `null` : pas réglé. */
export interface CategoryPlanningSettings {
  readonly categoryId: string;
  /** `null` : supprimée du catalogue depuis. */
  readonly categoryName: LocalizedText | null;
  readonly coverageWeeks: number | null;
  readonly sizeCurve: readonly SizeWeight[] | null;
}

export class GetPlanningSettingsQuery {}

/** Les réglages des prévisions, par catégorie qui en a ; les délais sont sur la fiche du fournisseur. */
@QueryHandler(GetPlanningSettingsQuery)
export class GetPlanningSettingsHandler implements IQueryHandler<
  GetPlanningSettingsQuery,
  readonly CategoryPlanningSettings[]
> {
  constructor(
    private readonly curves: SizeCurveReader,
    private readonly coverages: PurchaseCoverageReader,
    private readonly categories: CategoryNamesReader,
  ) {}

  async execute(): Promise<readonly CategoryPlanningSettings[]> {
    const [curves, coverages] = await Promise.all([this.curves.all(), this.coverages.all()]);
    const ids = [...new Set([...curves.keys(), ...coverages.keys()])];
    const names = await this.categories.namesOf(ids);
    return ids
      .map((categoryId) => ({
        categoryId,
        categoryName: names.get(categoryId) ?? null,
        coverageWeeks: coverages.get(categoryId) ?? null,
        sizeCurve: curves.get(categoryId) ?? null,
      }))
      .sort((a, b) => (a.categoryName?.fr ?? "").localeCompare(b.categoryName?.fr ?? "", "fr"));
  }
}
