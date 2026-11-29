import type { VatBasketDiscount } from "@lfd/money";
import { chainBasketDiscounts, roundToCents } from "@lfd/money";

import { InvalidOrderPaymentError } from "../errors/order-errors.js";
import {
  assertBasketDiscountCount,
  type OrderBasketDiscount,
} from "../services/basket-discounts.js";
import { ensureDiscountMatches } from "./order-amount-guards.js";
import type { BasketDiscountStepAmounts } from "./order-basket-discounts.js";
import { ensureCumulatedShape } from "./order-cumulated-discounts.js";
import type { CeilingDiscount, DraftOrderInput } from "./order-shapes.js";

/**
 * **La remise de plafond dans la composition `line_ht`**
 * (`plan-pointage-avant-facture.md`, § 36, B2) — la dernière étape de la
 * chaîne, après les remises de promotion, sur toutes les lignes.
 *
 * L'agrégat ne fait confiance à aucun appelant : les remises de promotion
 * gardent leurs gardes (la remise unique reproduit son ajustement, des
 * remises cumulées ont leur forme), puis la chaîne entière est rejouée sur
 * SES lignes, et elle doit redonner la remise de plafond reçue et le total
 * de `discountCents`, au centime.
 */

/** Une ligne telle que la chaîne la voit : HT, taux, et sa couverture par une promotion. */
interface CeilingLine {
  readonly amountCents: number;
  readonly vatRate: number;
  readonly eligible: boolean;
}

/** Ce que `ventilateVat` et `order_discounts` reçoivent : les étapes, plafond compris. */
export interface CeilingSteps {
  readonly steps: readonly BasketDiscountStepAmounts[];
  readonly eligibleDiscounts: readonly VatBasketDiscount[];
}

/** Ce que la remise de plafond lit de la commande. */
export type CeilingInput = Pick<
  DraftOrderInput,
  "discountAdjustment" | "discountPromotionId" | "discountCents" | "basketDiscounts"
>;

/**
 * @throws {InvalidOrderPaymentError} un plafond nul, des remises de promotion
 *   qui ne découlent pas de leur ajustement, ou une chaîne qui ne redonne pas
 *   les montants reçus.
 * @throws {TooManyBasketDiscountsError} au-delà du plafond des promotions.
 */
export function lineHtCeilingStepsOf(
  input: CeilingInput,
  lines: readonly CeilingLine[],
  eligibleSubtotalCents: number,
  ceiling: CeilingDiscount,
): CeilingSteps {
  if (!Number.isInteger(ceiling.cents) || ceiling.cents <= 0) {
    throw refused("une remise de plafond retire un montant entier positif");
  }
  const promotions = promotionStepsOf(input, lines, eligibleSubtotalCents, ceiling);
  assertBasketDiscountCount(promotions);
  const all: readonly OrderBasketDiscount[] = [
    ...promotions,
    {
      adjustment: { mode: "amount", cents: ceiling.cents },
      coveredLines: lines.map((_, index) => index),
    },
  ];
  const chain = chainBasketDiscounts(
    lines.map((line) => ({ amountCents: line.amountCents, vatRate: line.vatRate })),
    all,
    "line_ht",
  );
  ensureChainHolds(
    chain.steps.map((step) => step.amountCents),
    ceiling.cents,
    input.discountCents,
  );
  return {
    steps: chain.steps.map((step, index) => ({
      baseCents: roundToCents(step.base),
      amountCents: step.amountCents,
      amountTtcCents: null,
      vatShares: [...step.parts]
        .sort(([left], [right]) => left - right)
        .map(([rate, htCents]) => ({ rate, htCents })),
      coveredLines: all[index]?.coveredLines ?? [],
    })),
    eligibleDiscounts: chain.steps.map((step, index) => ({
      cents: step.amountCents,
      coveredLines: all[index]?.coveredLines ?? [],
    })),
  };
}

/** La part des promotions dans `discountCents` : la remise reçue moins le plafond. */
export function promotionCentsOf(input: CeilingInput, ceiling: CeilingDiscount): number {
  return input.discountCents - ceiling.cents;
}

/**
 * Les étapes de promotion avant le plafond : les remises cumulées, ou la
 * remise unique — qui n'a d'étape que si elle retire quelque chose, comme
 * sans plafond.
 */
function promotionStepsOf(
  input: CeilingInput,
  lines: readonly CeilingLine[],
  eligibleSubtotalCents: number,
  ceiling: CeilingDiscount,
): readonly OrderBasketDiscount[] {
  const promotionCents = promotionCentsOf(input, ceiling);
  const cumulated = input.basketDiscounts;
  if (cumulated !== undefined) {
    ensureCumulatedShape(input, cumulated, lines);
    return cumulated.map(({ adjustment, coveredLines }) => ({ adjustment, coveredLines }));
  }
  if (input.discountAdjustment === null || promotionCents === 0) {
    if (promotionCents !== 0) {
      throw refused("une remise sans ajustement ne retire rien");
    }
    return [];
  }
  ensureDiscountMatches(
    { discountAdjustment: input.discountAdjustment, discountCents: promotionCents },
    eligibleSubtotalCents,
  );
  return [
    {
      adjustment: input.discountAdjustment,
      coveredLines: lines.flatMap((line, index) => (line.eligible ? [index] : [])),
    },
  ];
}

/** Chaque étape retire quelque chose, la dernière est le plafond reçu, la somme la remise. */
function ensureChainHolds(
  amounts: readonly number[],
  ceilingCents: number,
  receivedCents: number,
): void {
  if (amounts.some((amount) => amount <= 0)) {
    throw refused("une étape de la chaîne ne retire rien à cette commande");
  }
  if (amounts.at(-1) !== ceilingCents) {
    throw refused(
      `la chaîne retire ${String(amounts.at(-1) ?? 0)} c au plafond, non ${String(ceilingCents)} c`,
    );
  }
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  if (total !== receivedCents) {
    throw refused(
      `la chaîne retire ${String(total)} c, la commande en annonce ${String(receivedCents)} c`,
    );
  }
}

function refused(reason: string): InvalidOrderPaymentError {
  return new InvalidOrderPaymentError(
    `Remise de plafond incohérente : ${reason}. La commande n'est pas enregistrée ; prévenir l'équipe technique.`,
  );
}
