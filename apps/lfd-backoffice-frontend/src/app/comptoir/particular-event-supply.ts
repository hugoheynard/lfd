import { computed, inject, Injectable, signal, type WritableSignal } from '@angular/core';
import type { CatalogItemView, DeliveryContact, PickupAddressView } from '@lfd/contracts';
import type {
  CounterParticularOrderEstimatePayload,
  CustomerShelfPricesView,
  EventSupplyDraftView,
  EventSupplyLeftOutView,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';

import type { CartStore } from '../commandes/nouvelle-commande/cart.store';
import {
  contactStateOf,
  NO_CONTACT,
  onSiteContactOf,
  prefillOf,
  supplyAddressOf,
  supplyCartOf,
  supplyTimeLabel,
} from './event-supply-draft';
import { EventSupplyService } from './event-supply.service';
import type { ParticularOfferDraft } from './particular-offer-draft';
import type { ParticularSettlementDraft } from './particular-settlement-draft';

/** La saisie que le bon préremplit : celle de la page, que l'équipe corrige ensuite. */
export interface SuppliedEntry {
  readonly cart: CartStore;
  readonly route: ParticularOfferDraft;
  readonly settlement: ParticularSettlementDraft;
  readonly pickupId: WritableSignal<string | null>;
  readonly requestedDate: WritableSignal<string>;
  readonly note: WritableSignal<string>;
}

/** Ce que la page a lu : le rayon des particuliers, ses prix, ses points ouverts. */
export interface SupplyShelf {
  readonly catalogue: readonly CatalogItemView[];
  readonly prices: CustomerShelfPricesView;
  readonly pickups: readonly PickupAddressView[];
}

/**
 * **La reprise d'un bon de l'atelier dans la saisie d'un particulier**
 * (`documentation/evenements/plan-bons-de-commande.md`, § 5), fournie par la page
 * et à elle seule. Sans bon dans l'adresse, `draft` reste `null` et rien ne change
 * à la saisie ordinaire.
 */
@Injectable()
export class ParticularEventSupply {
  private readonly api = inject(EventSupplyService);

  readonly draft = signal<EventSupplyDraftView | null>(null);
  /** Pourquoi le bon n'a pas pu être lu (`''` : il l'a été), dans les mots du serveur. */
  readonly refusal = signal('');
  /** Ce qui se transmet au fournil à la main. */
  readonly leftOut = signal<readonly EventSupplyLeftOutView[]>([]);
  /** Qui reçoit la livraison, repris du client de l'événement. */
  readonly contact = signal<DeliveryContact>(NO_CONTACT);

  readonly prefill = computed(() => prefillOf(this.draft()?.contact ?? null));
  readonly timeHint = computed(() => {
    const draft = this.draft();
    return draft === null ? null : `Heure de remise écrite sur le bon : ${supplyTimeLabel(draft)}.`;
  });

  /** Sans événement ni bon dans l'adresse, rien ne se lit. */
  async open(eventId: string | undefined, purchaseOrderId: string | undefined): Promise<void> {
    if (!eventId || !purchaseOrderId) {
      return;
    }
    this.refusal.set('');
    try {
      this.draft.set(await this.api.draft(eventId, purchaseOrderId));
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'Le bon de commande n’a pas pu être lu.'));
      throw error;
    }
  }

  /** Le créneau et la personne restent à choisir : le bon ne les connaît pas. */
  fill(entry: SuppliedEntry, shelf: SupplyShelf): void {
    const draft = this.draft();
    if (draft === null) {
      return;
    }
    const { lines, leftOut } = supplyCartOf(draft, shelf.catalogue, shelf.prices);
    entry.cart.restore(lines);
    this.leftOut.set(leftOut);
    entry.settlement.billOutside({
      eventId: draft.eventId,
      eventPurchaseOrderId: draft.purchaseOrderId,
    });
    entry.requestedDate.set(draft.day);
    entry.note.set(draft.orderNote);
    entry.route.method.set(draft.fulfillment.method);
    const address = supplyAddressOf(draft);
    if (address !== null) {
      entry.route.address.set(address);
    }
    this.contact.set(onSiteContactOf(draft.contact));
    const { fulfillment } = draft;
    // Un point fermé aux particuliers se rechoisit : jamais celui du comptoir à sa place.
    const planned = fulfillment.method === 'pickup' ? fulfillment.pickupAddressId : null;
    entry.pickupId.set(shelf.pickups.find(({ id }) => id === planned)?.id ?? null);
  }

  /** Ce qui empêche de valider en plus des règles du panier. */
  blockersOf(delivered: boolean): readonly string[] {
    return this.draft() !== null && delivered && contactStateOf(this.contact()) === 'partial'
      ? ['Contact sur place à compléter : prénom, nom et téléphone. Sinon, videz les trois.']
      : [];
  }

  /** Le contact sur place part avec une livraison ; une commande ordinaire sort inchangée. */
  complete(payload: CounterParticularOrderEstimatePayload): CounterParticularOrderEstimatePayload {
    return this.draft() !== null &&
      payload.fulfillmentMethod === 'delivery' &&
      contactStateOf(this.contact()) === 'complete'
      ? { ...payload, deliveryContact: this.contact() }
      : payload;
  }
}
