import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ArticleLabel } from "../../../../catalogue/channels/index.js";
import { StockOnHandReader, type StockOnHand } from "../../../../stock/channels/index.js";
import {
  coverageTenths,
  reliabilityOf,
  VELOCITY_WINDOWS,
  velocityOver,
  type Reliability,
  type Velocity,
  type VelocityWindow,
} from "../domain/services/sales-velocity.js";
import { SalesForecasts, type ForecastArticle } from "./sales-forecasts.js";

const MILLI = 1_000;
const TENTHS = 10;

/** Une vitesse ; `piecesPerWeek` à `null` : aucune semaine observée. */
export interface VelocityView {
  readonly window: VelocityWindow;
  readonly weeks: number;
  readonly pieces: number;
  readonly piecesPerWeek: number | null;
}

export interface LocationForecast {
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: "shop" | "online";
  readonly available: number;
  /** Sur 4, 12 et 52 semaines finies, sans les ruptures. */
  readonly velocities: readonly VelocityView[];
  /** La fenêtre dont les prévisions se servent : 12, ou 52 quand elle a trop peu de semaines. */
  readonly referenceWindow: VelocityWindow;
  /** Semaines de disponible à ce rythme, au dixième ; `null` : rien ne se vend, ou on ne le sait pas. */
  readonly coverageWeeks: number | null;
  readonly reliability: Reliability;
}

export interface ArticleForecastView {
  readonly sku: string;
  readonly article: ArticleLabel;
  readonly categoryId: string;
  /** Tous points de vente ; `null` : pas d'historique, donc pas de chiffre. */
  readonly piecesPerWeek: number | null;
  readonly reliability: Reliability;
  /** `false` : moins d'un an de ventes dans la catégorie, l'indice vaut 1. */
  readonly seasonalityLearned: boolean;
  /** Vide : l'article n'a encore été à aucun point de vente. */
  readonly locations: readonly LocationForecast[];
}

export interface ForecastsView {
  readonly today: string;
  /** Les articles en service de la sélection, cette page comprise. */
  readonly total: number;
  readonly truncated: boolean;
  readonly articles: readonly ArticleForecastView[];
}

export class ListForecastsQuery {
  constructor(
    readonly categoryId: string | null,
    readonly page: { readonly offset: number; readonly limit: number },
  ) {}
}

/**
 * **À quelle vitesse chaque article se vend, et combien de temps il tient**
 * (`plan-stock.md`, § 10.3), par SKU et par point de vente.
 */
@QueryHandler(ListForecastsQuery)
export class ListForecastsHandler implements IQueryHandler<ListForecastsQuery, ForecastsView> {
  constructor(
    private readonly forecasts: SalesForecasts,
    private readonly onHand: StockOnHandReader,
  ) {}

  async execute({ categoryId, page }: ListForecastsQuery): Promise<ForecastsView> {
    const { today, articles, truncated, seasonality } = await this.forecasts.of(categoryId);
    const shown = articles.slice(page.offset, page.offset + page.limit);
    const held = await this.onHand.onHandOf(shown.map(({ sku }) => sku));
    return {
      ...{ today, truncated, total: articles.length },
      articles: shown.map((one) =>
        viewOf(one, held.get(one.sku) ?? [], seasonality(one.classification.categoryId).learned),
      ),
    };
  }
}

function viewOf(
  { sku, classification, locations, perWeekMilli, observedWeeks }: ForecastArticle,
  held: readonly StockOnHand[],
  seasonalityLearned: boolean,
): ArticleForecastView {
  const { productId, productName, sizeCode, colourName, categoryId } = classification;
  return {
    ...{ sku, categoryId, seasonalityLearned },
    article: { productId, productName, sizeCode, colourName },
    piecesPerWeek: perWeekMilli === null ? null : perWeekMilli / MILLI,
    reliability: reliabilityOf(observedWeeks),
    locations: locations.map(({ sales, reference }) => {
      const { locationId, locationName, locationKind, weeks } = sales;
      const available = held.find((stock) => stock.locationId === locationId)?.available ?? 0;
      const tenths = coverageTenths(available, reference.perWeekMilli);
      return {
        ...{ locationId, locationName, locationKind, available },
        velocities: VELOCITY_WINDOWS.map((window) => velocityView(velocityOver(weeks, window))),
        referenceWindow: reference.window,
        coverageWeeks: tenths === null ? null : tenths / TENTHS,
        reliability: reliabilityOf(reference.weeks),
      };
    }),
  };
}

function velocityView({ perWeekMilli, ...velocity }: Velocity): VelocityView {
  return { ...velocity, piecesPerWeek: perWeekMilli === null ? null : perWeekMilli / MILLI };
}
