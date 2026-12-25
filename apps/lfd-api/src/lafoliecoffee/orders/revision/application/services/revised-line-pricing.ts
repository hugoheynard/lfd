import type { PricedArticle } from "../../../../pricing/domain/loaded-pricer.js";
import {
  lineSealingOf,
  type LineSealing,
} from "../../../domain/services/basket-promotion-choice.js";
import type { OrderLineInput as OrderLineRequest } from "@lfd/contracts";

import type { RevisableDiscount } from "../../../domain/services/basket-discount-replay.js";
import {
  keptLineRefusals,
  type KeptLineRefusal,
} from "../../../domain/services/kept-line-prices.js";
import {
  ensureKeptMinimums,
  ensureKeptMultiples,
  keptQuantityChanges,
  revisedLineRequests,
  type RevisedLineRequests,
} from "../../domain/services/revised-lines.js";
import { freezeOptionChoices } from "../../../domain/services/line-option-choices.js";
import type {
  OrderLineInput,
  OrderLineSnapshot,
} from "../../../domain/value-objects/order-line.js";
import type { OrderGiftLine } from "../../../domain/value-objects/gift-line.js";
import type { OrderVatMethod } from "../../../domain/value-objects/order-vat-method.js";
import type { OrderLinePricing } from "../../../application/services/order-line-pricing.service.js";
import type { OrderParties } from "../../../application/services/order-parties.js";
import type { NegotiatedPayer } from "../../../domain/ports/negotiated-scope.js";

/**
 * **Ce que la composition reçoit d'une commande qu'on révise** : ses lignes
 * figées et ses remises de panier à rejouer
 * (`documentation/promotions/plan-remises-acquises.md`, § 10). `null` à la
 * passation.
 */
export interface RevisedFrom {
  readonly lines: readonly OrderLineSnapshot[];
  /** Le cadeau rangé à part d'un reliquat ; absent : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftLine;
  readonly discounts: readonly RevisableDiscount[];
}

/** Les lignes d'une révision, et les refus de prix que le devis montre et que la révision lève. */
export interface RevisedLines {
  readonly lines: readonly OrderLineInput[];
  readonly refusals: readonly KeptLineRefusal[];
  /**
   * Le scellement des lignes TARIFÉES ICI, par SKU (`plan-la-mercuriale-decide.md`,
   * § 8) — les gardées reprennent leur prix figé, et leurs remises sont rejouées.
   */
  readonly sealing: ReadonlyMap<string, LineSealing>;
}

/**
 * **Les lignes tarifées d'une révision.** Les NOUVELLES passent par la
 * résolution qui facture ; les autres reprennent leur prix figé (R3).
 *
 * Une ligne gardée dont la quantité CHANGE est d'abord tenue au minimum du
 * catalogue (dérogation à R3, Hugo, 2026-10-29), puis **retarifée au moment
 * pour sa quantité révisée** (plan des remises acquises, § 10.1) : égale au
 * figé, elle garde son figé ; différente, ou sortie du catalogue, elle est un
 * refus — que le devis rend et que la révision lève. Dans le devis, la ligne
 * refusée garde son prix figé, pour que le total montré soit celui d'un prix
 * convenu, jamais celui d'un prix substitué.
 *
 * L'équipe n'est pas tenue au minimum (décidé par Hugo le 2026-11-23,
 * `OrderParties.minimumsWaived`) ; le multiple de commande et la
 * retarification, eux, valent pour tous.
 *
 * Seules les lignes NOUVELLES sont tenues au tarif convenu du payeur (QD8) :
 * une ligne gardée a déjà été admise à la passation.
 */
export async function priceRevisedLines(
  linePricing: OrderLinePricing,
  requested: readonly OrderLineRequest[],
  parties: OrderParties,
  revised: RevisedFrom,
  {
    vatMethod,
    negotiated,
  }: { readonly vatMethod: OrderVatMethod; readonly negotiated: NegotiatedPayer },
): Promise<RevisedLines> {
  const split = revisedLineRequests(revised.lines, requested);
  const changes = keptQuantityChanges(revised.lines, split);
  if (parties.minimumsWaived !== true) {
    const minimums = await linePricing.minimumsOf(
      changes.map((change) => change.sku),
      parties,
    );
    ensureKeptMinimums(changes, minimums);
  }
  // Le multiple, lui, tient pour tous (`plan-multiple-de-commande.md`, Q5).
  const skus = changes.map((change) => change.sku);
  ensureKeptMultiples(changes, await linePricing.orderMultiplesOf(skus, parties));
  const repriced = await linePricing.repriceKept(
    changes.map((change) => ({
      sku: change.sku,
      quantity: change.quantity,
      saleUnit: change.saleUnit,
    })),
    parties,
  );
  const refusals = keptLineRefusals(revised.lines, changes, repriced, vatMethod);
  const fresh =
    split.fresh.length === 0
      ? []
      : await linePricing.resolve(split.fresh, { ...parties, negotiated }, "checkout");
  const freshBySku = new Map(fresh.map((entry) => [entry.line.sku, entry.line]));
  const frozen = await withKeptOptions(linePricing, split, revised.lines, parties);
  const lines = split.order
    .map((sku) => frozen.get(sku) ?? freshBySku.get(sku))
    .filter((line): line is OrderLineInput => line !== undefined);
  return { lines, refusals, sealing: sealingBySku(fresh) };
}

/** Le scellement de chaque ligne tarifée, par SKU — absent = aucune mercuriale ne la fixe. */
export function sealingBySku(
  resolved: readonly { readonly line: { readonly sku: string }; readonly priced: PricedArticle }[],
): ReadonlyMap<string, LineSealing> {
  return new Map(
    resolved.flatMap((entry) => {
      const sealing = lineSealingOf(entry.priced);
      return sealing === null ? [] : [[entry.line.sku, sealing] as const];
    }),
  );
}

/**
 * Les lignes gardées, leurs options redites jugées contre le catalogue
 * (`plan-options-de-commande.md`, § 3.3) : à la clientèle du client, un choix
 * déjà figé sur la ligne restant admis sous ses libellés d'alors. Changer les
 * seules options ne juge aucun prix — la quantité, elle, n'a pas bougé.
 *
 * @throws {OptionGroupNotOfferedError} un groupe que l'article ne propose pas.
 * @throws {OptionChoiceNotOfferedError} un choix hors de la clientèle du client.
 * @throws {OptionQuantityAboveLineError} un groupe compte plus que la ligne.
 */
async function withKeptOptions(
  linePricing: OrderLinePricing,
  split: RevisedLineRequests,
  previous: readonly OrderLineSnapshot[],
  parties: OrderParties,
): Promise<ReadonlyMap<string, OrderLineInput>> {
  if (split.keptOptions.size === 0) {
    return split.frozen;
  }
  const offered = await linePricing.keptOptionGroups([...split.keptOptions.keys()], parties);
  const before = new Map(previous.map((line) => [line.sku, line]));
  return new Map(
    [...split.frozen].map(([sku, line]) => {
      const requested = split.keptOptions.get(sku);
      if (requested === undefined) {
        return [sku, line] as const;
      }
      const optionChoices = freezeOptionChoices(
        line,
        requested,
        offered.get(sku) ?? [],
        before.get(sku)?.optionChoices ?? [],
      );
      return [sku, { ...line, optionChoices }] as const;
    }),
  );
}
