import type { DeliveredReviewPricing, SubstitutionPricing } from "@lfd/contracts";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";
import type {
  DeliveredReviewRequest,
  DeliveredReviewSaid,
  ReviewReplacement,
  SaidReplacement,
} from "./delivered-review-lines.js";

/** Les remplacements d'une revue, dite ou résolue, et son prix. */
interface ReplacementsOf<R extends SaidReplacement> {
  readonly replacements: readonly R[];
  readonly replacementPricing: DeliveredReviewSaid["replacementPricing"];
}
import type { SubstitutedLine } from "./substitution-lines.js";

/**
 * **Les remplacements d'une revue, triés par ce qu'ils font du bon et du
 * prix** : repris ou laissés au client, et pour les repris, « au prix
 * d'origine » (sous le plafond) ou au prix du remplaçant. En pur.
 */

/** Les remplacements dont l'article d'origine est repris : le bon le perd. */
export function takenBackOf<R extends Pick<ReviewReplacement, "originalKept">>(
  replacements: readonly R[],
): readonly R[] {
  return replacements.filter((line) => !line.originalKept);
}

/** Les remplacements dont l'article d'origine est laissé au client : le bon le garde. */
export function keptOf<R extends Pick<ReviewReplacement, "originalKept">>(
  replacements: readonly R[],
): readonly R[] {
  return replacements.filter((line) => line.originalKept);
}

/**
 * Le prix des remplaçants, jugé, remplacement par remplacement : le sien,
 * sinon celui de la revue — l'un des deux dès qu'il y a un remplacement, et
 * celui de la revue jamais sans remplacement ; jamais `offered` — le geste
 * commercial n'est pas en service ; jamais « au prix d'origine » pour un
 * article laissé au client, puisque rien n'est perdu à compenser. Le prix de
 * la revue « au prix d'origine » ne vise que les repris.
 *
 * Rend le prix du complément des remplaçants : « au prix d'origine » dès
 * qu'un repris l'est, sinon celui du remplaçant ; `null` sans remplacement.
 */
export function reviewPricingOf(
  reference: string,
  request: Pick<DeliveredReviewSaid, "replacements" | "replacementPricing">,
): SubstitutionPricing | null {
  const { replacements, replacementPricing } = request;
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) =>
    new DeliveredReviewInputInvalidError(reference, problem);
  if (replacementPricing === "offered") {
    throw refuse({ kind: "offered_not_yet" });
  }
  if (replacements.length === 0) {
    if (replacementPricing !== null) {
      throw refuse({ kind: "pricing_without_replacement" });
    }
    return null;
  }
  if (replacements.some((line) => (line.pricing ?? replacementPricing) === null)) {
    throw refuse({ kind: "pricing_missing" });
  }
  const keptAsOrdered = keptOf(replacements).find((line) => line.pricing === "as_ordered");
  if (keptAsOrdered !== undefined) {
    throw refuse({ kind: "kept_as_ordered", sku: keptAsOrdered.replaced.sku });
  }
  if (replacementPricing === "as_ordered" && takenBackOf(replacements).length === 0) {
    const [kept] = replacements;
    throw refuse({ kind: "kept_as_ordered", sku: kept?.replaced.sku ?? "" });
  }
  return ceiledOf(request).length > 0 ? "as_ordered" : "replacement";
}

/** Le prix d'un remplacement : le sien, sinon celui de la revue. */
export function pricingOfReplacement(
  line: Pick<ReviewReplacement, "pricing">,
  replacementPricing: DeliveredReviewPricing | null,
): DeliveredReviewPricing | null {
  return line.pricing ?? replacementPricing;
}

/**
 * Les repris « au prix d'origine » : eux seuls portent la cible du plafond,
 * et le verrou du prix d'origine.
 */
export function ceiledOf<R extends SaidReplacement>(request: ReplacementsOf<R>): readonly R[] {
  return takenBackOf(request.replacements).filter(
    (line) => pricingOfReplacement(line, request.replacementPricing) === "as_ordered",
  );
}

/**
 * Les repris qui entrent au complément des remplaçants, avec leur paire : les
 * repris « au prix d'origine » s'il y en a, sinon tous les repris (au prix du
 * remplaçant).
 */
export function substitutedOf<R extends SaidReplacement>(request: ReplacementsOf<R>): readonly R[] {
  const ceiled = ceiledOf(request);
  return ceiled.length > 0 ? ceiled : takenBackOf(request.replacements);
}

/**
 * Les repris au prix du remplaçant dans une revue qui en ramène d'autres au
 * prix d'origine : tarifés comme un article en plus, jamais ramenés.
 */
export function freedOf<R extends SaidReplacement>(request: ReplacementsOf<R>): readonly R[] {
  const substituted = new Set(substitutedOf(request));
  return takenBackOf(request.replacements).filter((line) => !substituted.has(line));
}

/**
 * Les repris du complément des remplaçants, et le bon « avant » de leur cible.
 * Des repris au prix du remplaçant aux côtés de repris au prix d'origine
 * (`freedOf`) quittent aussi le bon, mais la cible ne vise que les seconds :
 * l'état « avant » est alors le livré final, les seconds rendus — la
 * différence avec le bon final est exactement ce qu'ils font perdre. Les gestes
 * commerciaux du bon n'y entrent pas : ils changent un prix, pas un livré, et la
 * cible se compare sans eux des deux côtés.
 */
export function ceilingBaselineOf(
  review: DeliveredReviewRequest,
  corrected: readonly DepartingQuantity[] | null,
  departing: readonly DepartingQuantity[] | null,
  lines: readonly SubstitutedLine[],
): {
  readonly baseline: readonly DepartingQuantity[] | null;
  readonly substituted: readonly SubstitutedLine[];
} {
  const freed = new Set(freedOf(review).map((line) => line.replaced.sku));
  if (freed.size === 0 || departing === null) {
    return { baseline: corrected, substituted: lines };
  }
  const substituted = lines.filter((line) => !freed.has(line.replaced.sku));
  const given = new Map(substituted.map((line) => [line.replaced.sku, line.replaced]));
  return {
    baseline: departing.map(({ sku, quantity, offered }) => ({
      sku,
      quantity: quantity + (given.get(sku)?.quantity ?? 0),
      ...(offered === undefined ? {} : { offered: offered + (given.get(sku)?.offered ?? 0) }),
    })),
    substituted,
  };
}
