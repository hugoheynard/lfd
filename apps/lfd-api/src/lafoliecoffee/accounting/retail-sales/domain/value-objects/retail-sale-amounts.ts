import { prorateRefund, type VatShare } from "@lfd/money";

import type { OrderRateAmounts } from "../../../../orders/domain/value-objects/order-rate-amounts.js";
import { InvalidRetailSaleAmountsError } from "../errors/retail-sale-errors.js";

/**
 * **Des montants par taux** — ceux d'une vente, ou d'un de ses mouvements :
 * toujours positifs, HT + TVA = TTC sur chaque taux, un taux une seule fois, du
 * plus bas au plus haut. Les totaux en sont la somme : ils ne peuvent pas en
 * diverger.
 */
export class RetailSaleAmounts {
  private constructor(readonly rates: readonly OrderRateAmounts[]) {}

  /**
   * Un taux qui ne porte rien se tait.
   *
   * @throws {InvalidRetailSaleAmountsError} montants négatifs, non entiers, qui
   *   ne s'additionnent pas, ou taux en double.
   */
  static of(rates: readonly OrderRateAmounts[]): RetailSaleAmounts {
    const seen = new Set<number>();
    for (const part of rates) {
      const amounts = [part.htCents, part.vatCents, part.ttcCents];
      if (
        !Number.isFinite(part.rate) ||
        part.rate < 0 ||
        seen.has(part.rate) ||
        amounts.some((cents) => !Number.isSafeInteger(cents) || cents < 0) ||
        part.htCents + part.vatCents !== part.ttcCents
      ) {
        throw new InvalidRetailSaleAmountsError(part.rate);
      }
      seen.add(part.rate);
    }
    return new RetailSaleAmounts(
      rates
        .filter((part) => part.ttcCents > 0)
        .map(({ rate, htCents, vatCents, ttcCents }) => ({ rate, htCents, vatCents, ttcCents }))
        .sort((a, b) => a.rate - b.rate),
    );
  }

  /** La somme de plusieurs détails, taux par taux — celle des bons remis. */
  static sumOf(details: readonly (readonly OrderRateAmounts[])[]): RetailSaleAmounts {
    const byRate = new Map<number, OrderRateAmounts>();
    for (const part of details.flat()) {
      const known = byRate.get(part.rate);
      byRate.set(part.rate, {
        rate: part.rate,
        htCents: (known?.htCents ?? 0) + part.htCents,
        vatCents: (known?.vatCents ?? 0) + part.vatCents,
        ttcCents: (known?.ttcCents ?? 0) + part.ttcCents,
      });
    }
    return RetailSaleAmounts.of([...byRate.values()]);
  }

  get htCents(): number {
    return this.rates.reduce((sum, part) => sum + part.htCents, 0);
  }

  get vatCents(): number {
    return this.rates.reduce((sum, part) => sum + part.vatCents, 0);
  }

  get ttcCents(): number {
    return this.rates.reduce((sum, part) => sum + part.ttcCents, 0);
  }

  /** La TVA d'un taux ; zéro quand il n'y est pas. */
  vatOf(rate: number): number {
    return this.rates.find((part) => part.rate === rate)?.vatCents ?? 0;
  }

  /**
   * Le premier taux dont la TVA n'est pas celle de ces parts ; `null` : la même
   * partout. Un solde tait les taux sans TVA : un taux absent y vaut zéro.
   */
  vatDifferingFrom(shares: readonly VatShare[]): number | null {
    const rates = new Set([...this.rates, ...shares].map((part) => part.rate));
    for (const rate of rates) {
      const settled = shares
        .filter((share) => share.rate === rate)
        .reduce((sum, share) => sum + share.amountCents, 0);
      if (settled !== this.vatOf(rate)) {
        return rate;
      }
    }
    return null;
  }

  /** Ce qui reste après d'autres montants, taux par taux. */
  minus(others: readonly RetailSaleAmounts[]): RetailSaleAmounts {
    return RetailSaleAmounts.of(
      this.rates.map((part) => {
        const taken = others.flatMap((one) => one.rates.filter((o) => o.rate === part.rate));
        return {
          rate: part.rate,
          htCents: part.htCents - taken.reduce((sum, one) => sum + one.htCents, 0),
          vatCents: part.vatCents - taken.reduce((sum, one) => sum + one.vatCents, 0),
          ttcCents: part.ttcCents - taken.reduce((sum, one) => sum + one.ttcCents, 0),
        };
      }),
    );
  }

  /**
   * La part que prend un remboursement : chaque taux à l'identique s'il solde,
   * au prorata sinon — le partage même de l'avoir (`prorateRefund`).
   *
   * @returns `null` : le montant est nul, ou dépasse ces montants.
   */
  shareOf(refundCents: number): RetailSaleAmounts | null {
    const parts = prorateRefund(
      this.rates.map((part) => ({
        rate: part.rate,
        baseCents: part.htCents,
        vatCents: part.vatCents,
      })),
      refundCents,
    );
    return parts === null
      ? null
      : RetailSaleAmounts.of(
          parts.map((part) => ({
            rate: part.rate,
            htCents: part.baseCents,
            vatCents: part.vatCents,
            ttcCents: part.baseCents + part.vatCents,
          })),
        );
  }
}
