import { orderTotalRows, type TotalRow } from '@lfd/b2b-ui/order';
import type { PickupAddressView } from '@lfd/contracts';
import type { AdminOrderEstimateAmountsView } from '@lfd/backoffice-contracts';

import {
  estimateRowsOf,
  estimateTotalsSource,
} from '../../commandes/nouvelle-commande/order-estimate';
import { asInternalValue } from '../event-supply-draft';
import type { ParticularSettlementMode } from '../particular-settlement-draft';

/** Ce que la saisie a décidé et que le récapitulatif lit. */
export interface ParticularTotalsContext {
  readonly offering: boolean;
  readonly mode: ParticularSettlementMode;
  readonly delivered: boolean;
  readonly pickup: PickupAddressView | null;
}

/**
 * Le détail du devis d'un particulier, par la règle de toute commande et jamais
 * recalculé : TVA et TTC au régime `shop_till` ; offert, le total nul et la valeur
 * offerte ; facturé ailleurs, une valeur interne que personne ne doit.
 */
export function particularTotalRowsOf(
  amounts: AdminOrderEstimateAmountsView | null,
  { offering, mode, delivered, pickup }: ParticularTotalsContext,
): readonly TotalRow[] | null {
  if (amounts === null) {
    return null;
  }
  const method = delivered ? 'delivery' : 'pickup';
  if (offering) {
    return estimateRowsOf(amounts, {
      settlement: 'offered',
      method,
      pickupAddressId: pickup?.id ?? null,
      pickups: pickup === null ? [] : [pickup],
    });
  }
  const rows = orderTotalRows({
    ...estimateTotalsSource(amounts, 'link', method, delivered ? null : pickup),
    settlement: 'shop_till',
  });
  return mode === 'billed_outside' ? asInternalValue(rows) : rows;
}
