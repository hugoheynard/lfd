import { inject } from '@angular/core';
import { formatCents } from '@lfd/b2b-ui/order';
import type { Observable } from 'rxjs';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';

import { itemLimitReasonPayloadOf } from '../commandes/nouvelle-commande/item-limits';
import type { DraftStore } from '../commandes/nouvelle-commande/draft.store';
import { CounterParticularsService } from './counter-particulars.service';
import { OfferedParticularOrdersService } from './offered-particular-orders.service';
import type { ParticularEstimateBody } from './particular-offer-draft';
import type { PlacedParticularOrder } from './particular-placed/particular-placed';

/**
 * **Estimer puis passer la commande d'un particulier**, chacune par la route de son corps :
 * notée au comptoir, ou offerte. À créer dans un contexte d'injection.
 */
export class ParticularSending {
  private readonly counter = inject(CounterParticularsService);
  private readonly offered = inject(OfferedParticularOrdersService);

  constructor(private readonly route: DraftStore) {}

  estimate(body: ParticularEstimateBody): Observable<AdminOrderEstimateView> {
    return body.offered ? this.offered.estimate(body.payload) : this.counter.estimate(body.payload);
  }

  place(
    body: ParticularEstimateBody,
    expectedTotalCents: number,
    key: string,
  ): Promise<PlacedParticularOrder> | null {
    const limits = itemLimitReasonPayloadOf(
      this.route.itemLimitOverriding(),
      this.route.itemLimitReason(),
    );
    if (!body.offered) {
      return this.counter.place({ ...body.payload, ...limits, expectedTotalCents }, key);
    }
    const { offer } = body.payload;
    // Sans motif complet, rien ne part : le panier le dit déjà.
    return offer === undefined
      ? null
      : this.offered.place({ ...body.payload, ...limits, offer, expectedTotalCents }, key);
  }
}

/** Le total seul, en TTC : le détail du devis est en HT, que ce client ne lit pas. */
export function particularChangeText(
  refused: { readonly totalCents: number },
  current: { readonly totalCents: number },
): string {
  return refused.totalCents === current.totalCents
    ? 'Les prix ont été vérifiés : validez à nouveau.'
    : `Le total TTC est passé de ${formatCents(refused.totalCents)} à ${formatCents(current.totalCents)} : les prix ont été mis à jour.`;
}
