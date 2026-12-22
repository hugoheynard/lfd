import {
  REVENUE_PAYMENT_MODES,
  type RevenuePaymentMode,
  type RevenuePaymentModePeriod,
} from "@lfd/backoffice-contracts";

import type { DaySpan } from "./revenue-periods.js";

/** Ce qu'un compte a commandé dans un mode, sur une des périodes demandées. */
export interface PaymentModeTally {
  /** Le rang de la période dans la liste demandée, depuis zéro. */
  readonly spanIndex: number;
  readonly companyId: string;
  readonly mode: RevenuePaymentMode;
  readonly orders: number;
  readonly revenueHtCents: number;
}

/**
 * **La répartition d'une période par mode de paiement** (pur). Le CA se range
 * commande par commande ; un compte, lui, se range dans son mode principal,
 * pour que les parts des comptes fassent 100 % comme celles du CA.
 */
export function paymentModePeriodOf(
  span: DaySpan,
  tallies: readonly PaymentModeTally[],
): RevenuePaymentModePeriod {
  const mainModes = [...mainModeByCompany(tallies).values()];
  return {
    from: span.from,
    to: span.to,
    accounts: mainModes.length,
    revenueHtCents: sumHt(tallies),
    shares: REVENUE_PAYMENT_MODES.map((mode) => ({
      mode,
      accounts: mainModes.filter((main) => main === mode).length,
      revenueHtCents: sumHt(tallies.filter((tally) => tally.mode === mode)),
    })),
  };
}

/** Le mode qui porte le plus de CA ; à égalité le plus de commandes, puis l'ordre d'affichage. */
function mainModeByCompany(
  tallies: readonly PaymentModeTally[],
): ReadonlyMap<string, RevenuePaymentMode> {
  const best = new Map<string, PaymentModeTally>();
  for (const tally of tallies) {
    const held = best.get(tally.companyId);
    if (held === undefined || outweighs(tally, held)) {
      best.set(tally.companyId, tally);
    }
  }
  return new Map([...best].map(([companyId, tally]) => [companyId, tally.mode]));
}

function outweighs(one: PaymentModeTally, other: PaymentModeTally): boolean {
  if (one.revenueHtCents !== other.revenueHtCents) {
    return one.revenueHtCents > other.revenueHtCents;
  }
  if (one.orders !== other.orders) {
    return one.orders > other.orders;
  }
  return REVENUE_PAYMENT_MODES.indexOf(one.mode) < REVENUE_PAYMENT_MODES.indexOf(other.mode);
}

function sumHt(tallies: readonly PaymentModeTally[]): number {
  return tallies.reduce((sum, tally) => sum + tally.revenueHtCents, 0);
}
