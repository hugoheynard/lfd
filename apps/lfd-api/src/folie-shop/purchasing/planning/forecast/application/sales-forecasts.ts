import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../../platform/time/clock.js";
import {
  ActiveVariantsReader,
  VariantClassificationReader,
  type VariantClassification,
} from "../../../../catalogue/channels/index.js";
import { WeeklySalesReader, type LocationSales } from "../../../../stock/channels/index.js";
import { finishedWeeks } from "../../shared/domain/iso-week.js";
import {
  companyVelocity,
  referenceVelocity,
  type Velocity,
} from "../domain/services/sales-velocity.js";
import { SeasonalIndex } from "../domain/services/seasonality.js";

/** Cinquante-trois semaines finies : chaque numéro de semaine y passe, même la 53. */
const HISTORY_WEEKS = 53;
/** Au plus autant d'articles par lecture. */
const ARTICLES_MAX = 2_000;

/** Un article et ce qu'il a vendu, par point de vente où il a été. */
export interface ForecastArticle {
  readonly sku: string;
  readonly classification: VariantClassification;
  readonly locations: readonly {
    readonly sales: LocationSales;
    /** Celle dont les prévisions se servent. */
    readonly reference: Velocity;
  }[];
  /** Millièmes de pièce par semaine, tous points de vente ; `null` : rien d'observé. */
  readonly perWeekMilli: number | null;
  /** Les semaines observées du point de vente qui en a le plus. */
  readonly observedWeeks: number;
  /** Les semaines où la vitesse a été mesurée. */
  readonly measuredOver: readonly string[];
}

export interface Forecasts {
  /** Le jour de Paris. */
  readonly today: string;
  /** Par SKU. */
  readonly articles: readonly ForecastArticle[];
  /** Par catégorie : apprise sur ses articles en service. */
  readonly seasonality: (categoryId: string) => SeasonalIndex;
  /** D'autres articles existent au-delà de ceux-ci : filtrez par catégorie. */
  readonly truncated: boolean;
}

/**
 * **Les ventes passées, prêtes à prévoir** (`plan-stock.md`, § 10.3). Hors d'un
 * handler : l'écran des prévisions et la proposition de commande partent de la
 * même vitesse. Trois lectures, quel que soit le nombre d'articles.
 */
@Injectable()
export class SalesForecasts {
  constructor(
    private readonly variants: ActiveVariantsReader,
    private readonly catalogue: VariantClassificationReader,
    private readonly sales: WeeklySalesReader,
    private readonly clock: Clock,
  ) {}

  /** @param categoryId `null` : toutes. */
  async of(categoryId: string | null): Promise<Forecasts> {
    const today = instantToLocal(this.clock.now()).day;
    const mondays = finishedWeeks(today, HISTORY_WEEKS);
    const active = (await this.variants.all()).map(({ sku }) => sku);
    const known = await this.catalogue.classificationsOf(active);
    const wanted = active.filter(
      (sku) => known.has(sku) && (categoryId === null || known.get(sku)?.categoryId === categoryId),
    );
    const skus = wanted.slice(0, ARTICLES_MAX);
    const history = await this.sales.weeksOf(skus, {
      first: mondays[0] ?? today,
      last: mondays.at(-1) ?? today,
    });
    const bySku = groupBySku(history);
    const articles = skus.flatMap((sku) => {
      const classification = known.get(sku);
      return classification === undefined
        ? []
        : [articleOf(classification, bySku.get(sku) ?? [], mondays)];
    });
    return {
      ...{ today, articles, truncated: wanted.length > skus.length },
      seasonality: seasonalities(articles, mondays),
    };
  }
}

function articleOf(
  classification: VariantClassification,
  history: readonly LocationSales[],
  mondays: readonly string[],
): ForecastArticle {
  const locations = history.map((sales) => ({ sales, reference: referenceVelocity(sales.weeks) }));
  const references = locations.map(({ reference }) => reference);
  const window = Math.max(0, ...references.map((velocity) => velocity.window));
  return {
    ...{ sku: classification.sku, classification, locations },
    perWeekMilli: companyVelocity(references),
    observedWeeks: Math.max(0, ...references.map(({ weeks }) => weeks)),
    measuredOver: window === 0 ? [] : mondays.slice(-window),
  };
}

function seasonalities(
  articles: readonly ForecastArticle[],
  mondays: readonly string[],
): (categoryId: string) => SeasonalIndex {
  const sold = new Map<string, Map<string, number>>();
  const firstOnSale = new Map<string, string>();
  for (const { classification, locations } of articles) {
    const { categoryId } = classification;
    const weeks = sold.get(categoryId) ?? new Map<string, number>();
    sold.set(categoryId, weeks);
    for (const week of locations.flatMap(({ sales }) => sales.weeks)) {
      weeks.set(week.monday, (weeks.get(week.monday) ?? 0) + week.sold);
      const first = firstOnSale.get(categoryId);
      if ((!week.stockedOut || week.sold > 0) && (first === undefined || week.monday < first)) {
        firstOnSale.set(categoryId, week.monday);
      }
    }
  }
  const indexes = new Map<string, SeasonalIndex>();
  return (categoryId) => {
    const index =
      indexes.get(categoryId) ??
      SeasonalIndex.learn(
        {
          soldByMonday: sold.get(categoryId) ?? new Map<string, number>(),
          firstOnSale: firstOnSale.get(categoryId) ?? null,
        },
        mondays,
      );
    indexes.set(categoryId, index);
    return index;
  };
}

function groupBySku(history: readonly LocationSales[]): ReadonlyMap<string, LocationSales[]> {
  const groups = new Map<string, LocationSales[]>();
  for (const sales of history) {
    const group = groups.get(sales.sku);
    if (group === undefined) {
      groups.set(sales.sku, [sales]);
    } else {
      group.push(sales);
    }
  }
  return groups;
}
