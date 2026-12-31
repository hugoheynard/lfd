import { computed, type Signal } from '@angular/core';
import type { AdminOrderEstimatePayload } from '@lfd/contracts';

import type { CartStore } from '../cart.store';
import type { DraftStore } from '../draft.store';
import type { OrderEntryKind } from '../immediate-pickup';
import {
  composedDraftOf,
  decisionsOf,
  placePayloadOf,
  type OrderDraft,
} from '../order-composition';
import { estimateKeyOf, type EstimateRequest } from '../order-estimate';
import type { ProEntryContext } from './pro-entry-context';
import type { ProReadings } from './pro-readings';

/** La saisie composée, et le corps que l'estimation en lit. */
export interface ProOrder {
  readonly draft: OrderDraft;
  readonly body: AdminOrderEstimatePayload;
}

/** Ce dont la commande se compose. */
export interface ProOrderInputs {
  readonly companyId: Signal<string>;
  readonly cart: CartStore;
  readonly draft: DraftStore;
  readonly readings: ProReadings;
  readonly context: ProEntryContext;
  readonly entryKind: Signal<OrderEntryKind>;
}

/**
 * **La commande qu'on passerait**, quand la saisie est assez complète pour se composer, et
 * le corps à estimer — celui même de la passation.
 */
export class ProOrderRequest {
  constructor(private readonly inputs: ProOrderInputs) {}

  readonly composed = computed(() => {
    const { draft, cart, readings, context, entryKind } = this.inputs;
    return composedDraftOf(
      decisionsOf(draft, {
        buyers: readings.buyers(),
        entry: entryKind(),
        empty: cart.isEmpty(),
        mayOffer: context.mayOffer() && !readings.payerIsInHouse(),
      }),
    );
  });

  readonly request = computed<EstimateRequest<ProOrder> | null>(() => {
    const draft = this.composed();
    if (draft === null) {
      return null;
    }
    const { companyId, cart, context } = this.inputs;
    const body = placePayloadOf(companyId(), draft, cart.toPayloadLines(), context.origin());
    return { key: estimateKeyOf(body), payload: { draft, body } };
  });
}
