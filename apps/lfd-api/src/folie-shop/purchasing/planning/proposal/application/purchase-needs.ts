import { Injectable } from "@nestjs/common";

import { VariantClassificationReader } from "../../../../catalogue/channels/index.js";
import { ActiveWarehousesReader, VirtualKitsReader } from "../../../../stock/channels/index.js";
import { SupplierReader } from "../../../supplier/domain/ports/supplier.reader.js";
import {
  SalesForecasts,
  type ForecastArticle,
  type Forecasts,
} from "../../forecast/application/sales-forecasts.js";
import { PurchaseCoverageReader } from "../../forecast/domain/ports/purchase-coverages.js";
import { NEUTRAL_MILLI } from "../../forecast/domain/services/seasonality.js";
import {
  SeasonPlanBoard,
  type PlannedProduct,
} from "../../sales-plan/application/season-plan-board.js";
import { SeasonNotFoundError } from "../../season/domain/errors/season-errors.js";
import { SeasonReader } from "../../season/domain/ports/season.reader.js";
import { SupplyPositions, type SupplyPosition } from "../../shared/application/supply-positions.js";
import { mondayOf, weeksFrom } from "../../shared/domain/iso-week.js";
import { SourcingReader, type PackOffer } from "../domain/ports/sourcing.reader.js";
import { sourceOf, type ArticleSource, type Sourcing } from "../domain/services/article-source.js";
import type { PurchaseNeed } from "../domain/services/purchase-groups.js";
import { forecastDemand, horizonWeeks } from "../domain/services/purchase-need.js";

/** Un article dont on ne peut pas dire le besoin, et ce qui manque pour le dire. */
export interface UndeterminedArticle {
  readonly sku: string;
  readonly categoryId: string;
  readonly missing: readonly ("history" | "coverage")[];
}

/** Un produit de la saison dont le plan ne se répartit pas. */
export interface UndeterminedProduct extends Pick<PlannedProduct, "productId" | "productName"> {
  readonly missing: NonNullable<PlannedProduct["missing"]>;
}

export interface PurchaseNeeds {
  readonly needs: readonly PurchaseNeed[];
  /** Les cartons commandables qui contiennent un de ces articles. */
  readonly packs: readonly PackOffer[];
  readonly undeterminedArticles: readonly UndeterminedArticle[];
  readonly undeterminedProducts: readonly UndeterminedProduct[];
  readonly truncated: boolean;
}

/** Le fournisseur et l'entrepôt que l'équipe a choisis, à la place de ce que les achats savent. */
export interface ChosenSource {
  readonly supplierId: string;
  readonly warehouseId: string;
}

type SourceFor = (sku: string) => ArticleSource;

/**
 * **Ce qu'il faudrait commander** (`plan-stock.md`, § 10.3, § 10.3 bis) : les
 * permanents à leur vitesse de vente, les produits de saison à leur plan. Un
 * produit n'est jamais des deux côtés. Un brouillon de commande compte déjà
 * comme couvert : la même pièce ne se propose pas deux fois.
 *
 * Un kit virtuel n'y est pas : il se monte à la vente, ses composants
 * s'achètent (§ 7.5), et leurs sorties portent déjà ses ventes.
 *
 * Hors d'un handler : la proposition lue et le geste qui la prend comptent
 * pareil.
 */
@Injectable()
export class PurchaseNeedsBoard {
  constructor(
    private readonly forecasts: SalesForecasts,
    private readonly coverages: PurchaseCoverageReader,
    private readonly seasons: SeasonReader,
    private readonly plans: SeasonPlanBoard,
    private readonly positions: SupplyPositions,
    private readonly sourcing: SourcingReader,
    private readonly suppliers: SupplierReader,
    private readonly warehouses: ActiveWarehousesReader,
    private readonly catalogue: VariantClassificationReader,
    private readonly kits: VirtualKitsReader,
  ) {}

  /** @param seasonId `null` : les permanents. @throws {SeasonNotFoundError} */
  of(seasonId: string | null, chosen: ChosenSource | null): Promise<PurchaseNeeds> {
    return seasonId === null ? this.permanent(chosen) : this.seasonal(seasonId, chosen);
  }

  private async permanent(chosen: ChosenSource | null): Promise<PurchaseNeeds> {
    const [forecasts, coverages, seasonal] = await Promise.all([
      this.forecasts.of(null),
      this.coverages.all(),
      this.seasons.seasonalProductIds(),
    ]);
    const candidates = forecasts.articles.filter(
      ({ classification }) => !seasonal.has(classification.productId),
    );
    const virtual = await this.kits.among(candidates.map(({ sku }) => sku));
    const articles = candidates.filter(({ sku }) => !virtual.has(sku));
    const missing = articles.map((one) => ({ one, missing: missingFor(one, coverages) }));
    const ready = missing.filter((entry) => entry.missing.length === 0).map(({ one }) => one);
    const skus = ready.map(({ sku }) => sku);
    const [{ sourceFor, packs }, position] = await Promise.all([
      this.sourcesOf(skus, chosen),
      this.positions.of(skus),
    ]);
    return {
      needs: ready
        .map((one) => permanentNeed(one, forecasts, coverages, sourceFor(one.sku), position))
        .filter(({ need }) => need > 0),
      packs,
      undeterminedArticles: missing
        .filter((entry) => entry.missing.length > 0)
        .map((entry) => ({
          sku: entry.one.sku,
          categoryId: entry.one.classification.categoryId,
          missing: entry.missing,
        })),
      undeterminedProducts: [],
      truncated: forecasts.truncated,
    };
  }

  private async seasonal(seasonId: string, chosen: ChosenSource | null): Promise<PurchaseNeeds> {
    const season = await this.seasons.one(seasonId);
    if (season === null) {
      throw new SeasonNotFoundError(seasonId);
    }
    const planned = (await this.plans.of(season)).filter(({ carryOver }) => !carryOver);
    const lines = planned.flatMap((product) => product.lines);
    const virtual = await this.kits.among(lines.map(({ sku }) => sku));
    const short = lines
      .filter(({ sku }) => !virtual.has(sku))
      .map((line) => ({ line, need: Math.max(0, line.need - line.drafted) }))
      .filter(({ need }) => need > 0);
    const { sourceFor, packs } = await this.sourcesOf(
      short.map(({ line }) => line.sku),
      chosen,
    );
    return {
      needs: short.map(({ need, line }) => {
        const { sku, planned: share, sold, available, incoming, drafted } = line;
        const basis = { planned: share, sold, available, incoming, drafted };
        return { sku, need, source: sourceFor(sku), basis: { kind: "season", ...basis } };
      }),
      packs,
      undeterminedArticles: [],
      undeterminedProducts: planned.flatMap(({ productId, productName, missing }) =>
        missing === null ? [] : [{ productId, productName, missing }],
      ),
      truncated: false,
    };
  }

  private async sourcesOf(
    skus: readonly string[],
    chosen: ChosenSource | null,
  ): Promise<{ readonly sourceFor: SourceFor; readonly packs: readonly PackOffer[] }> {
    const [lastOrders, offers, suppliers, warehouses] = await Promise.all([
      this.sourcing.lastOrdersOf(skus),
      this.sourcing.packsWith(skus),
      this.suppliers.list("active"),
      this.warehouses.all(),
    ]);
    const packs = await this.orderable(offers);
    const known: Sourcing = {
      ...{ lastOrders, packs, warehouses },
      suppliers: new Map(
        suppliers.map(({ id, name, manufacturingLeadDays, transitLeadDays }) => [
          id,
          { id, name, leadDays: manufacturingLeadDays + transitLeadDays },
        ]),
      ),
    };
    if (chosen === null) {
      return { packs, sourceFor: (sku) => sourceOf(sku, known) };
    }
    const source: ArticleSource = {
      supplier: known.suppliers.get(chosen.supplierId) ?? null,
      warehouse: warehouses.find(({ id }) => id === chosen.warehouseId) ?? null,
    };
    return { packs, sourceFor: () => source };
  }

  /** Un carton qui contient une déclinaison arrêtée, ou un kit virtuel, ne se commande plus (§ 4.3). */
  private async orderable(offers: readonly PackOffer[]): Promise<readonly PackOffer[]> {
    const skus = [...new Set(offers.flatMap(({ lines }) => lines.map(({ sku }) => sku)))];
    const [known, virtual] = await Promise.all([
      this.catalogue.classificationsOf(skus),
      this.kits.among(skus),
    ]);
    return offers.filter(({ lines }) =>
      lines.every(({ sku }) => known.get(sku)?.active === true && !virtual.has(sku)),
    );
  }
}

function missingFor(
  { perWeekMilli, classification }: ForecastArticle,
  coverages: ReadonlyMap<string, number>,
): UndeterminedArticle["missing"] {
  return [
    ...(perWeekMilli === null ? (["history"] as const) : []),
    ...(coverages.has(classification.categoryId) ? [] : (["coverage"] as const)),
  ];
}

function permanentNeed(
  one: ForecastArticle,
  { today, seasonality }: Forecasts,
  coverages: ReadonlyMap<string, number>,
  source: ArticleSource,
  position: (sku: string) => SupplyPosition,
): PurchaseNeed {
  const perWeekMilli = one.perWeekMilli ?? 0;
  const { categoryId } = one.classification;
  const coverageWeeks = coverages.get(categoryId) ?? 0;
  const leadDays = source.supplier?.leadDays ?? null;
  const coming = weeksFrom(mondayOf(today), horizonWeeks(leadDays, coverageWeeks));
  const seasonalityMilli = seasonality(categoryId).factor(one.measuredOver, coming);
  const demand = forecastDemand({ perWeekMilli, leadDays, coverageWeeks, seasonalityMilli });
  const held = position(one.sku);
  return {
    sku: one.sku,
    need: Math.max(0, demand - held.available - held.incoming - held.drafted),
    source,
    basis: {
      kind: "permanent",
      piecesPerWeek: perWeekMilli / NEUTRAL_MILLI,
      observedWeeks: one.observedWeeks,
      ...{ leadDays, coverageWeeks, demand, ...held },
      seasonality: seasonalityMilli / NEUTRAL_MILLI,
    },
  };
}
