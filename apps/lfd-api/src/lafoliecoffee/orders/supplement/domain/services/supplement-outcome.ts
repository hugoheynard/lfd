import type { WithoutMoneyRegime } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";
import { orderPretaxCents } from "@lfd/money";

import { Order } from "../../../domain/entities/order.js";
import type {
  SupplementDraftInput,
  SupplementOrigin,
} from "../../../domain/entities/order-supplement.js";

/** Une ligne du complément, au prix de la passation de l'origine. */
export interface SupplementLine {
  readonly sku: string;
  readonly productName: string;
  readonly saleUnit: SaleUnit;
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  readonly lineTotalCents: number;
  /** Le prix de la chaîne avant un geste commercial ; absent sans geste. */
  readonly chainUnitMillicents?: number;
}

/**
 * **Ce que l'auteur a vu** — les deux totaux du complément et le prix unitaire
 * de chaque article. Comparé avant toute écriture : une fenêtre de mercuriale
 * corrigée depuis, ou une origine qui a changé, refusent.
 */
export interface SupplementSeen {
  readonly totalHtCents: number;
  readonly totalCents: number;
  readonly unitPrices: readonly {
    readonly sku: string;
    readonly unitPriceMillicents: number;
  }[];
}

/** Le complément composé en mémoire : l'agrégat, ses lignes, sa remise, et `seen`. */
export interface SupplementOutcome {
  readonly order: Order;
  readonly lines: readonly SupplementLine[];
  /** Les remises de panier de l'origine, rejouées, HT. */
  readonly discountCents: number;
  readonly seen: SupplementSeen;
}

/**
 * **L'issue d'un complément, par une seule fonction pure**
 * (`le-pointage-et-les-rattrapages.md`, « `seen`, par une seule fonction
 * pure ») : l'aperçu, la proposition et le geste sous verrou l'appellent
 * tous. Elle compose le complément par `Order.supplement` — ou
 * `Order.offeredSupplement` quand l'origine est offerte ou interne —,
 * synchrone, sans port, et lit ses montants (`order.amounts()`), les valeurs
 * mêmes que la persistance écrira : à zéro pour un complément offert.
 *
 * @throws les refus de `Order.supplement` et de `Order.offeredSupplement`.
 */
export function supplementOutcomeOf(
  origin: SupplementOrigin,
  input: SupplementDraftInput,
): SupplementOutcome {
  return outcomeOf(
    origin.offer === undefined
      ? Order.supplement(input, origin)
      : Order.offeredSupplement(input, origin, origin.offer),
  );
}

/**
 * **L'issue du complément « geste »** d'une revue du bon remis
 * (`plan-geste-commercial.md`, § 2.3) : composé par `Order.gestureSupplement`,
 * il peut valoir zéro (un « offert »). L'origine n'est jamais offerte ni
 * interne : la revue refuse un geste sur elle avant de composer.
 *
 * @throws les refus de `Order.gestureSupplement`.
 */
export function gestureSupplementOutcomeOf(
  origin: SupplementOrigin,
  input: SupplementDraftInput,
): SupplementOutcome {
  return outcomeOf(Order.gestureSupplement(input, origin));
}

function outcomeOf(order: Order): SupplementOutcome {
  const amounts = order.amounts();
  // Le prix de la chaîne avant un geste : seul le complément « geste » en porte.
  const chains = new Map(
    order
      .toPersistence()
      .lines.flatMap((line) =>
        line.pricing?.gesture == null
          ? []
          : [[line.sku, line.pricing.gesture.chainUnitMillicents] as const],
      ),
  );
  const lines = amounts.lines.map((line) => ({
    sku: line.sku,
    productName: line.productName,
    saleUnit: line.saleUnit,
    quantity: line.quantity,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    lineTotalCents: line.lineTotalCents,
    ...chainOf(chains, line.sku),
  }));
  return {
    order,
    lines,
    discountCents: amounts.discountCents,
    seen: {
      totalHtCents: orderPretaxCents(amounts),
      totalCents: amounts.totalCents,
      unitPrices: lines.map(({ sku, unitPriceMillicents }) => ({ sku, unitPriceMillicents })),
    },
  };
}

/** Les deux totaux et chaque prix unitaire, article par article, quel que soit l'ordre. */
export function sameSupplementSeen(actual: SupplementSeen, seen: SupplementSeen): boolean {
  if (actual.totalHtCents !== seen.totalHtCents || actual.totalCents !== seen.totalCents) {
    return false;
  }
  if (actual.unitPrices.length !== seen.unitPrices.length) {
    return false;
  }
  const expected = new Map(seen.unitPrices.map((line) => [line.sku, line.unitPriceMillicents]));
  return actual.unitPrices.every((line) => expected.get(line.sku) === line.unitPriceMillicents);
}

/** Ce que vaut un complément offert, TTC en centimes, et le régime qu'il recopie de l'origine. */
export interface SupplementOfferedValue {
  readonly regime: WithoutMoneyRegime;
  readonly valueCents: number;
}

/**
 * La valeur d'un complément offert ou interne — son total est nul, ce qu'il
 * vaut est dans son offre. `null` pour un complément qui se paie.
 */
export function supplementOfferedValueOf(
  outcome: SupplementOutcome,
): SupplementOfferedValue | null {
  const offer = outcome.order.offer;
  if (offer === null) {
    return null;
  }
  return {
    regime: outcome.order.isInHouse ? "in_house" : "offered",
    valueCents: offer.value.totalCents,
  };
}

function chainOf(
  chains: ReadonlyMap<string, number>,
  sku: string,
): { readonly chainUnitMillicents?: number } {
  const chain = chains.get(sku);
  return chain === undefined ? {} : { chainUnitMillicents: chain };
}
