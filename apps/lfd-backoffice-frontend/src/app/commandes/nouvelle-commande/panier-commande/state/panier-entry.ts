import { computed } from '@angular/core';

import type { FulfillmentChoice } from '../../acheminement-commande/fulfillment-choice';
import { buyerOf, composedDraftOf, type OrderDraft } from '../../draft-payload';
import { entryKindOf } from '../../immediate-pickup';
import type { PanierInputs } from './panier-inputs';

/** L'acheminement tant que le sélecteur n'a rien émis — le temps d'un rendu. */
const NO_FULFILLMENT: FulfillmentChoice = {
  method: 'pickup',
  pickupAddressId: null,
  deliveryAddress: null,
  saveToBook: false,
  window: null,
  issue: 'Acheminement non déterminé.',
};

/** **La commande que le panier compose** : pour qui, de quelle nature, et comment elle part. */
export class PanierEntry {
  constructor(
    private readonly inputs: Pick<PanierInputs, 'cart' | 'draft' | 'buyers' | 'counterPlaceId'>,
  ) {}

  /** Le choix par défaut : le détenteur, sinon le premier membre venu. */
  readonly buyer = computed<string | null>(() =>
    buyerOf(this.inputs.draft().buyerUserId(), this.inputs.buyers()),
  );

  /** La nature que la saisie applique — chaque raccourci à sa porte. */
  readonly kind = computed(() =>
    entryKindOf(this.inputs.draft().entry(), this.inputs.counterPlaceId() !== null),
  );

  /** Le raccourci du comptoir est-il choisi ? */
  readonly immediate = computed(() => this.kind() === 'immediate');

  /** La « Commande sur stock », retrait ou livraison : le jour est aujourd'hui, imposé. */
  readonly shelfEntry = computed(() => this.kind() === 'shelf');

  readonly fulfillment = computed<FulfillmentChoice>(
    () => this.inputs.draft().fulfillment() ?? NO_FULFILLMENT,
  );

  /** La saisie complète, ou `null` tant qu'elle ne compose pas une commande. */
  composed(): OrderDraft | null {
    const draft = this.inputs.draft();
    return composedDraftOf({
      buyerUserId: this.buyer(),
      fulfillment: draft.fulfillment(),
      requestedDate: draft.requestedDate(),
      note: draft.note(),
      settlement: draft.settlement(),
      offerNature: draft.offerNature(),
      offerNote: draft.offerNote(),
      offerNotifiesCustomer: draft.offerNotifiesCustomer(),
      entry: this.kind(),
      empty: this.inputs.cart().isEmpty(),
    });
  }
}
