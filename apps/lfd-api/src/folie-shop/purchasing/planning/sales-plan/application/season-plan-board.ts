import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../../platform/time/clock.js";
import {
  ProductVariantsReader,
  type LocalizedText,
  type ProductVariants,
} from "../../../../catalogue/channels/index.js";
import { SoldPiecesReader } from "../../../../stock/channels/index.js";
import type { SeasonProduct } from "../../season/domain/entities/season-product.js";
import type { SeasonSnapshot } from "../../season/domain/entities/season.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import { SupplyPositions, type SupplyPosition } from "../../shared/application/supply-positions.js";
import { yearBefore } from "../../shared/domain/shift-year.js";
import type { SizeWeight } from "../domain/entities/size-curve.js";
import { SizeCurveReader } from "../domain/ports/size-curves.js";
import { observedCurves, type ObservedCurve } from "../domain/services/observed-curves.js";
import { seasonNeed } from "../domain/services/season-need.js";
import { splitBySize } from "../domain/services/size-split.js";

/** Les saisons finies dont on tire la courbe de tailles : deux ans, à deux saisons par an. */
const OBSERVED_SEASONS = 4;

/** D'où vient la courbe d'une catégorie. */
export interface PlanCurve {
  readonly source: "observed" | "entered";
  /** Les pièces vendues qui l'ont donnée ; `null` : elle est saisie. */
  readonly observedPieces: number | null;
  readonly weights: readonly SizeWeight[];
}

/** Un article du plan : `need` est ce qu'il reste à acheter, brouillons non déduits ; zéro une fois la vente finie. */
export interface PlanLine extends SupplyPosition {
  readonly sku: string;
  readonly sizeCode: string | null;
  readonly planned: number;
  readonly sold: number;
  readonly need: number;
}

/** Ce que les produits de référence ont vendu aux mêmes dates, un an plus tôt. */
export interface ReferenceEstimate {
  readonly from: string;
  readonly to: string;
  /** La moyenne par produit de référence, arrondie au-dessus ; `null` : aucun n'a rien vendu. */
  readonly pieces: number | null;
}

export interface PlannedProduct extends SeasonProduct {
  readonly productName: LocalizedText | null;
  readonly categoryId: string | null;
  readonly curve: PlanCurve | null;
  readonly sizesWithoutWeight: readonly string[];
  readonly referenceEstimate: ReferenceEstimate | null;
  /** Ce qui empêche de répartir ; `null` : les lignes sont là. */
  readonly missing: "product" | "target" | "size_curve" | "variants" | null;
  readonly lines: readonly PlanLine[];
}

/**
 * **Le plan de ventes d'une saison, calculé** (`plan-stock.md`, § 10.3 bis).
 * Hors d'un handler : la lecture du plan et la proposition de commande comptent
 * le même besoin. Un nombre de requêtes fixe, quel que soit l'assortiment.
 */
@Injectable()
export class SeasonPlanBoard {
  constructor(
    private readonly seasons: SeasonReader,
    private readonly catalogue: ProductVariantsReader,
    private readonly sold: SoldPiecesReader,
    private readonly entered: SizeCurveReader,
    private readonly positions: SupplyPositions,
    private readonly clock: Clock,
  ) {}

  async of(season: SeasonSnapshot): Promise<readonly PlannedProduct[]> {
    const today = instantToLocal(this.clock.now()).day;
    const past = (await this.seasons.lastFinished(today, OBSERVED_SEASONS)).filter(
      ({ id }) => id !== season.id,
    );
    const known = await this.catalogue.variantsOf([
      ...new Set([
        ...season.products.flatMap((one) => [one.productId, ...one.referenceProductIds]),
        ...past.flatMap(({ products }) => products.map(({ productId }) => productId)),
      ]),
    ]);
    const skus = skusOf(
      known,
      season.products.map(({ productId }) => productId),
    );
    const [curves, entered, sold, estimate, position] = await Promise.all([
      this.observed(past, known),
      this.entered.all(),
      this.soldInSeason(season, skus, today),
      this.estimates(season, known),
      this.positions.of(skus),
    ]);
    const facts = { curves, entered, sold, position, finished: season.salesTo < today };
    return season.products.map((product) => ({
      ...planned(product, known.get(product.productId), facts),
      referenceEstimate: estimate(product),
    }));
  }

  private async observed(
    past: readonly SeasonSnapshot[],
    known: ReadonlyMap<string, ProductVariants>,
  ): Promise<ReadonlyMap<string, ObservedCurve>> {
    if (past.length === 0) {
      return new Map();
    }
    const productIds = past.flatMap(({ products }) => products.map(({ productId }) => productId));
    const from = past.map(({ salesFrom }) => salesFrom).sort()[0] ?? "";
    const to =
      past
        .map(({ salesTo }) => salesTo)
        .sort()
        .at(-1) ?? "";
    const sold = await this.sold.soldOver(skusOf(known, productIds), { from, to });
    const variants = [...known.values()].flatMap(({ productId, categoryId, variants: all }) =>
      all.map(({ sku, sizeCode }) => ({ sku, sizeCode, productId, categoryId })),
    );
    return observedCurves(past, variants, sold);
  }

  private async soldInSeason(
    { salesFrom, salesTo }: SeasonSnapshot,
    skus: readonly string[],
    today: string,
  ): Promise<ReadonlyMap<string, number>> {
    const to = today < salesTo ? today : salesTo;
    return piecesBySku(await this.sold.soldOver(skus, { from: salesFrom, to }));
  }

  private async estimates(
    season: SeasonSnapshot,
    known: ReadonlyMap<string, ProductVariants>,
  ): Promise<(product: SeasonProduct) => ReferenceEstimate | null> {
    const days = { from: yearBefore(season.salesFrom), to: yearBefore(season.salesTo) };
    const referenced = season.products.flatMap(({ referenceProductIds }) => referenceProductIds);
    const sold = piecesBySku(await this.sold.soldOver(skusOf(known, referenced), days));
    return ({ referenceProductIds }) => {
      if (referenceProductIds.length === 0) {
        return null;
      }
      const pieces = skusOf(known, referenceProductIds).reduce(
        (sum, sku) => sum + (sold.get(sku) ?? 0),
        0,
      );
      const mean = Math.ceil(pieces / referenceProductIds.length);
      return { ...days, pieces: pieces === 0 ? null : mean };
    };
  }
}

/** Ce qui vaut pour tous les produits de la saison, lu une fois. */
interface PlanFacts {
  readonly curves: ReadonlyMap<string, ObservedCurve>;
  readonly entered: ReadonlyMap<string, readonly SizeWeight[]>;
  readonly sold: ReadonlyMap<string, number>;
  readonly position: (sku: string) => SupplyPosition;
  /** La vente est finie : plus rien n'est à acheter pour elle. */
  readonly finished: boolean;
}

function planned(
  product: SeasonProduct,
  entry: ProductVariants | undefined,
  facts: PlanFacts,
): Omit<PlannedProduct, "referenceEstimate"> {
  const categoryId = entry?.categoryId ?? null;
  const curve = curveFor(categoryId, facts.curves, facts.entered);
  const head = { ...product, productName: entry?.productName ?? null, categoryId, curve };
  const variants = (entry?.variants ?? []).filter(({ active }) => active);
  const reason = missingBefore(entry, product, variants.length);
  if (reason !== null || product.targetPieces === null) {
    return { ...head, sizesWithoutWeight: [], missing: reason ?? "target", lines: [] };
  }
  const weights = curve?.weights ?? null;
  const { pieces, sizesWithoutWeight } = splitBySize(product.targetPieces, variants, weights);
  if (pieces === null) {
    return { ...head, sizesWithoutWeight, missing: "size_curve", lines: [] };
  }
  const lines = variants.map(({ sku, sizeCode }): PlanLine => {
    const line = {
      planned: pieces.get(sku) ?? 0,
      sold: facts.sold.get(sku) ?? 0,
      ...facts.position(sku),
    };
    return { sku, sizeCode, ...line, need: facts.finished ? 0 : seasonNeed(line) };
  });
  return { ...head, sizesWithoutWeight, missing: null, lines };
}

function missingBefore(
  entry: ProductVariants | undefined,
  { targetPieces }: SeasonProduct,
  variants: number,
): PlannedProduct["missing"] {
  if (entry === undefined) {
    return "product";
  }
  if (targetPieces === null) {
    return "target";
  }
  return variants === 0 ? "variants" : null;
}

function curveFor(
  categoryId: string | null,
  observed: ReadonlyMap<string, ObservedCurve>,
  entered: ReadonlyMap<string, readonly SizeWeight[]>,
): PlanCurve | null {
  const seen = observed.get(categoryId ?? "");
  if (seen !== undefined) {
    return { source: "observed", observedPieces: seen.pieces, weights: seen.weights };
  }
  const weights = entered.get(categoryId ?? "");
  return weights === undefined ? null : { source: "entered", observedPieces: null, weights };
}

function skusOf(
  known: ReadonlyMap<string, ProductVariants>,
  productIds: readonly string[],
): readonly string[] {
  return [...new Set(productIds)].flatMap((id) =>
    (known.get(id)?.variants ?? []).map(({ sku }) => sku),
  );
}

function piecesBySku(
  rows: readonly { readonly sku: string; readonly pieces: number }[],
): ReadonlyMap<string, number> {
  const pieces = new Map<string, number>();
  for (const row of rows) {
    pieces.set(row.sku, (pieces.get(row.sku) ?? 0) + row.pieces);
  }
  return pieces;
}
