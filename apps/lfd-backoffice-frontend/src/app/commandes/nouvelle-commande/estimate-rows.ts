import type { FulfillmentMethod, PickupAddressView, StaffSettlement } from '@lfd/contracts';
import type { AdminOrderEstimateAmountsView } from '@lfd/backoffice-contracts';
import {
  formatCents,
  orderTotalRows,
  type OrderTotalsSource,
  type TotalRow,
} from '@lfd/b2b-ui/order';

import type { PricedCartLine } from './cart.store';

/** Le régime d'affichage d'un règlement de la saisie. */
function regimeOf(settlement: StaffSettlement): 'account' | 'due' | 'free' {
  switch (settlement) {
    case 'account':
      return 'account';
    case 'link':
      return 'due';
    // Rien n'est dû : TVA et TTC tels que le serveur les rend, nuls une fois
    // le motif écrit, la valeur pleine tant qu'il ne l'est pas.
    case 'offered':
      return 'free';
  }
}

/**
 * **L'estimation, lue comme la commande qu'elle serait** — pour que le panier
 * passe par `orderTotalRows`, la règle d'affichage de toute commande (au
 * compte le seul HT, F5 ; sinon TVA et TTC). Aucune arithmétique : chaque
 * montant est recopié tel que le serveur l'a rendu.
 *
 * Ce que l'estimation ne porte pas est rendu VIDE, jamais deviné :
 * `discountAdjustment`, `lateFeeAdjustment` et `deliveryVatMode` à `null`,
 * aucun bon de fidélité. Le lien de règlement se lit comme une commande en
 * attente de paiement (`due`) : c'est sa seule différence avec le compte, ici.
 * Une commande offerte se lit `free` : rien n'est dû.
 */
export function estimateTotalsSource(
  amounts: AdminOrderEstimateAmountsView,
  settlement: StaffSettlement,
  fulfillmentMethod: FulfillmentMethod,
  pickup: PickupAddressView | null,
): OrderTotalsSource {
  return {
    settlement: regimeOf(settlement),
    fulfillmentMethod,
    pickupAddress:
      pickup === null
        ? null
        : {
            label: pickup.label,
            ligne1: pickup.ligne1,
            ligne2: pickup.ligne2,
            codePostal: pickup.codePostal,
            ville: pickup.ville,
            pays: pickup.pays,
          },
    subtotalCents: amounts.subtotalCents,
    discountCents: amounts.discountCents,
    discountAdjustment: null,
    discounts: amounts.discounts.map((discount) => ({
      ...(discount.label === null
        ? {}
        : { label: { fr: discount.label, en: discount.label, it: discount.label } }),
      adjustment: null,
      amountCents: discount.amountCents,
      amountTtcCents: discount.amountTtcCents,
    })),
    voucherDiscountCents: 0,
    deliveryFeeCents: amounts.deliveryFeeCents,
    deliveryVatMode: null,
    lateFeeCents: amounts.lateFeeCents,
    lateFeeAdjustment: null,
    vatCents: amounts.vatCents,
    // Le HT du bon, calculé au serveur (plan L6) : recopié, jamais refait.
    pretaxCents: amounts.pretaxCents,
    totalCents: amounts.totalCents,
  };
}

/** Ce que la saisie a décidé et que le récapitulatif lit : règlement et acheminement. */
export interface EstimateTotalsContext {
  readonly settlement: StaffSettlement;
  readonly method: FulfillmentMethod;
  readonly pickupAddressId: string | null;
  readonly pickups: readonly PickupAddressView[];
}

/**
 * **Le récapitulatif de l'estimation, par la règle partagée** — `null` sans
 * estimation : le panier retombe alors sur son sous-total.
 */
export function estimateRowsOf(
  amounts: AdminOrderEstimateAmountsView | null,
  context: EstimateTotalsContext,
): readonly TotalRow[] | null {
  if (amounts === null) {
    return null;
  }
  const pickup =
    context.method === 'pickup'
      ? (context.pickups.find((point) => point.id === context.pickupAddressId) ?? null)
      : null;
  const rows = orderTotalRows(
    estimateTotalsSource(amounts, context.settlement, context.method, pickup),
  );
  // La valeur d'une commande offerte, calculée au serveur : recopiée, jamais refaite.
  return amounts.offeredTotalCents === undefined
    ? rows
    : [
        ...rows,
        {
          key: 'offered-value',
          label: 'Valeur offerte',
          value: formatCents(amounts.offeredTotalCents),
          hint: 'ni facturée ni prélevée',
          strong: false,
        },
      ];
}

/**
 * Les lignes du panier **au prix de l'estimation** quand elle en porte une :
 * le prix facturé, et le prix barré (`basePriceMillicents`) seulement quand il
 * diffère. Une ligne absente de l'estimation garde le prix du catalogue.
 */
export function estimatedLines(
  lines: readonly PricedCartLine[],
  amounts: AdminOrderEstimateAmountsView | null,
): readonly PricedCartLine[] {
  if (amounts === null) {
    return lines;
  }
  const bySku = new Map(amounts.lines.map((line) => [line.sku, line]));
  return lines.map((line) => {
    const estimated = bySku.get(line.sku);
    if (estimated === undefined) {
      return line;
    }
    const base = estimated.basePriceMillicents;
    return {
      ...line,
      unitPriceMillicents: estimated.unitPriceMillicents,
      canonicalPriceMillicents:
        base !== null && base !== estimated.unitPriceMillicents ? base : null,
    };
  });
}

/** Ce que dit le total tant que l'estimation n'est pas là. */
export const PRICES_PENDING = 'Prix à confirmer';

/**
 * « 7 articles · Total HT 123,45 € » au compte, « … · Total TTC … » au lien :
 * le total est la ligne `total` de `orderTotalRows`, jamais recalculé. Sans
 * estimation, aucun montant : le panier n'en calcule pas (2026-11-04).
 */
export function estimateSummary(count: number, rows: readonly TotalRow[] | null): string {
  const articles = `${String(count)} article${count > 1 ? 's' : ''}`;
  const total = rows?.find((row) => row.key === 'total');
  return total === undefined
    ? `${articles} · ${PRICES_PENDING}`
    : `${articles} · ${total.label} ${total.value}`;
}
