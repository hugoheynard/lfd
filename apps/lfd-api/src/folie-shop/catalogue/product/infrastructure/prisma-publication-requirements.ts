import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { CategoryTemplate } from "../../category/domain/value-objects/category-template.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  PublicationRequirements,
  type CategoryRequirements,
} from "../domain/ports/publication-requirements.js";

/**
 * Le gabarit d'une catégorie, lu pour la règle de publication ; une ligne,
 * par clé primaire. Le gabarit revalide par son value object.
 */
@Injectable()
export class PrismaPublicationRequirements extends PublicationRequirements {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(categoryId: string): Promise<CategoryRequirements | null> {
    const row = await this.prisma.folieShopCategory.findUnique({
      where: { id: categoryId },
      select: {
        id: true,
        name: true,
        requiredAxes: true,
        requiresComposition: true,
        parcelLengthMm: true,
        parcelWidthMm: true,
        parcelHeightMm: true,
        parcelWeightGrams: true,
      },
    });
    if (row === null) {
      return null;
    }
    const template = CategoryTemplate.of({
      requiredAxes: row.requiredAxes,
      requiresComposition: row.requiresComposition,
      defaultParcel: parcelColumns(row),
    });
    return {
      id: row.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.category.name").fr,
      requiredAxes: template.requiredAxes,
      requiresComposition: template.requiresComposition,
      defaultParcel: template.defaultParcel,
    };
  }
}

function parcelColumns(row: {
  readonly parcelLengthMm: number | null;
  readonly parcelWidthMm: number | null;
  readonly parcelHeightMm: number | null;
  readonly parcelWeightGrams: number | null;
}) {
  const { parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams } = row;
  if (
    parcelLengthMm === null ||
    parcelWidthMm === null ||
    parcelHeightMm === null ||
    parcelWeightGrams === null
  ) {
    const values = [parcelLengthMm, parcelWidthMm, parcelHeightMm, parcelWeightGrams];
    if (values.some((value) => value !== null)) {
      throw new CorruptedRecordError("folie_shop.category.parcel");
    }
    return null;
  }
  return {
    lengthMm: parcelLengthMm,
    widthMm: parcelWidthMm,
    heightMm: parcelHeightMm,
    weightGrams: parcelWeightGrams,
  };
}
