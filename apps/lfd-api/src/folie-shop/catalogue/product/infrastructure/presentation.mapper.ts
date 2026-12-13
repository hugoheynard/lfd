import {
  Prisma,
  type FolieShopProduct as ProductRow,
  type FolieShopProductMedia as ProductMediaRow,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import { ProductGalleries, type GalleryEntry } from "../domain/entities/product-galleries.js";
import type { Fitting, GarmentSheet } from "../domain/entities/product-presentation.js";
import type { GarmentView, FittingView } from "../domain/ports/product.reader.js";
import { CareInstructions } from "../domain/value-objects/care-instructions.js";
import { Composition, type CompositionLineInput } from "../domain/value-objects/composition.js";
import { ModelWearing } from "../domain/value-objects/fit.js";
import { Traceability } from "../domain/value-objects/traceability.js";

/**
 * Ligne ↔ fiche textile, coupe et galeries d'un produit. Chaque valeur relue
 * repasse par son value object : une ligne qu'il refuse est corrompue, et
 * l'écran le dit plutôt que de montrer une étiquette fausse.
 */

const COMPOSITION_FIELD = "folie_shop.product.composition";

export function garmentOf(row: ProductRow): GarmentSheet {
  return {
    composition:
      row.composition === null ? null : Composition.of(compositionLines(row.composition)),
    care: CareInstructions.of(row.careInstructions),
    traceability: Traceability.of({
      weavingCountry: row.weavingCountry,
      dyeingCountry: row.dyeingCountry,
      makingCountry: row.makingCountry,
      recycledPercent: row.recycledPercent,
    }),
  };
}

export function fittingOf(row: ProductRow): Fitting {
  const { modelSizeId, modelHeightCm } = row;
  if ((modelSizeId === null) !== (modelHeightCm === null)) {
    throw new CorruptedRecordError("folie_shop.product.model");
  }
  return {
    fit: row.fit,
    model:
      modelSizeId === null || modelHeightCm === null
        ? null
        : ModelWearing.rehydrate(modelSizeId, modelHeightCm),
  };
}

/** Les lignes d'images, par galerie puis par rang. */
export function galleriesOf(rows: readonly ProductMediaRow[]): ProductGalleries {
  const byGallery = new Map<string | null, ProductMediaRow[]>();
  for (const row of rows) {
    byGallery.set(row.colourId, [...(byGallery.get(row.colourId) ?? []), row]);
  }
  const entries: GalleryEntry[] = [...byGallery].map(([colourId, lines]) => ({
    colourId,
    urls: [...lines].sort((a, b) => a.position - b.position).map((line) => line.url),
  }));
  return ProductGalleries.rehydrate(entries);
}

function compositionLines(value: unknown): CompositionLineInput[] {
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(COMPOSITION_FIELD);
  }
  return value.map((line) => {
    if (!isJsonRecord(line)) {
      throw new CorruptedRecordError(COMPOSITION_FIELD);
    }
    const { fibre, percent } = line;
    if (typeof fibre !== "string" || typeof percent !== "number") {
      throw new CorruptedRecordError(COMPOSITION_FIELD);
    }
    return { fibre, percent };
  });
}

/** Agrégat → colonnes de la fiche et de la coupe, sur la ligne du produit. */
export function presentationColumns(garment: GarmentSheet, fitting: Fitting) {
  const trace = garment.traceability;
  return {
    composition:
      garment.composition === null
        ? Prisma.DbNull
        : garment.composition.lines.map((line) => ({ fibre: line.fibre, percent: line.percent })),
    careInstructions: [...garment.care.symbols],
    weavingCountry: trace?.weavingCountry?.value ?? null,
    dyeingCountry: trace?.dyeingCountry?.value ?? null,
    makingCountry: trace?.makingCountry?.value ?? null,
    recycledPercent: trace?.recycledPercent ?? null,
    fit: fitting.fit,
    modelSizeId: fitting.model?.sizeId ?? null,
    modelHeightCm: fitting.model?.heightCm ?? null,
  };
}

/** Agrégat → lignes d'images : une par place, galerie générale comprise. */
export function mediaColumns(productId: string, galleries: ProductGalleries) {
  return galleries.entries.flatMap(({ colourId, urls }) =>
    urls.map((url, position) => ({ productId, colourId, url, position })),
  );
}

/** La fiche telle que l'écran la lit : des codes, que le vocabulaire nomme. */
export function garmentView(garment: GarmentSheet): GarmentView {
  const trace = garment.traceability;
  return {
    composition:
      garment.composition?.lines.map((line) => ({ fibre: line.fibre, percent: line.percent })) ??
      null,
    careInstructions: garment.care.symbols,
    traceability:
      trace === null
        ? null
        : {
            weavingCountry: trace.weavingCountry?.value ?? null,
            dyeingCountry: trace.dyeingCountry?.value ?? null,
            makingCountry: trace.makingCountry?.value ?? null,
            recycledPercent: trace.recycledPercent,
          },
  };
}

export function fittingView(fitting: Fitting): FittingView {
  const { model } = fitting;
  return {
    fit: fitting.fit,
    model: model === null ? null : { sizeId: model.sizeId, heightCm: model.heightCm },
  };
}
