import { signal } from '@angular/core';
import type { OrderLineInput, OrderOffer, OrderOfferNature } from '@lfd/contracts';
import type {
  CounterParticularOrderEstimatePayload,
  OfferedParticularOrderEstimatePayload,
} from '@lfd/backoffice-contracts';

import type { FulfillmentChoice } from '../commandes/nouvelle-commande/acheminement-commande/acheminement-commande';
import { offerOf } from '../commandes/nouvelle-commande/order-composition';
import type { OrderEntryOrigin } from '../commandes/nouvelle-commande/order-entry-origin';
import type { ParticularSettlementMode } from './particular-settlement-draft';

/**
 * Pourquoi l'équipe ne peut pas livrer un particulier, en clair — `null` quand
 * elle le peut. Le réglage « Équipe, pour un particulier » en décide, comme au
 * serveur (`CartAdjustments.deliveryRoute`). Non lu (`null`), il ne propose pas
 * la livraison, et se dit tel : jamais « fermée », qu'on n'en sait rien.
 */
export function particularDeliveryClosedReasonOf(open: boolean | null): string | null {
  if (open === null) {
    return 'Le réglage de la livraison n’a pas pu être lu : seul le retrait est proposé. Rechargez la page pour réessayer.';
  }
  return open
    ? null
    : 'La livraison d’un particulier n’est pas ouverte à l’équipe (Réglages › Commandes › Qui commande).';
}

/** Offerte ou déjà réglée, elle se livre ; à payer au retrait, elle se retire. */
export function mayDeliverParticular(offering: boolean, mode: ParticularSettlementMode): boolean {
  return offering || mode !== 'shop_till';
}

/**
 * **Offrir la commande d'un particulier** (`la-commande-offerte.md`, § 2.10) : le
 * motif, et « offrir la livraison » d'une commande déjà réglée. L'acheminement,
 * lui, est celui de toute saisie (`DraftStore`).
 */
export class ParticularOfferDraft {
  readonly offering = signal(false);
  readonly nature = signal<OrderOfferNature | null>(null);
  readonly note = signal('');
  readonly notifyCustomer = signal(false);
  /** « Offrir la livraison » d'une commande déjà réglée (Hugo, 2026-12-29). */
  readonly offerDelivery = signal(false);

  /** Le client suivant : rien de l'offre précédente ne reste. */
  clear(): void {
    this.offering.set(false);
    this.nature.set(null);
    this.note.set('');
    this.notifyCustomer.set(false);
    this.offerDelivery.set(false);
  }

  /** Le motif, quand il est complet : incomplet, le serveur chiffre la valeur pleine. */
  reason(): OrderOffer | null {
    return offerOf('offered', this.nature(), this.note(), this.notifyCustomer());
  }
}

/** Ce que la saisie a décidé, hors articles et règlement. */
export interface ParticularOrderChoice {
  readonly buyerUserId: string;
  /** L'acheminement résolu par le sélecteur ; `null` tant qu'il n'a rien rendu. */
  readonly fulfillment: FulfillmentChoice | null;
  readonly requestedDate: string;
  readonly note: string;
  /** Une offerte saisie au comptoir se note « comptoir » ; les autres routes le savent déjà. */
  readonly origin: OrderEntryOrigin;
}

/** Ce que la saisie offre : toute la commande, ou la livraison d'une commande déjà réglée. */
export type ParticularGift =
  | { readonly kind: 'order'; readonly reason: OrderOffer | null }
  | { readonly kind: 'delivery' }
  | null;

/**
 * Ce que la saisie demande au devis : la commande notée au comptoir, ou la
 * commande offerte — chacune par sa route.
 */
export type ParticularEstimateBody =
  | { readonly offered: false; readonly payload: CounterParticularOrderEstimatePayload }
  | { readonly offered: true; readonly payload: OfferedParticularOrderEstimatePayload };

/** Le corps du devis, ou `null` tant que la saisie ne compose pas une commande. */
export function particularEstimateBodyOf(
  choice: ParticularOrderChoice,
  gift: ParticularGift,
  lines: readonly OrderLineInput[],
): ParticularEstimateBody | null {
  const { fulfillment } = choice;
  if (
    lines.length === 0 ||
    choice.requestedDate === '' ||
    fulfillment === null ||
    fulfillment.issue !== null
  ) {
    return null;
  }
  const payload: CounterParticularOrderEstimatePayload = {
    buyerUserId: choice.buyerUserId,
    fulfillmentMethod: fulfillment.method,
    deliveryAddress: fulfillment.deliveryAddress,
    deliveryAddressId: null,
    pickupAddressId: fulfillment.pickupAddressId,
    requestedDeliveryDate: choice.requestedDate,
    requestedWindow: fulfillment.window,
    note: choice.note,
    lines: [...lines],
  };
  if (gift?.kind === 'order') {
    return {
      offered: true,
      payload: {
        ...payload,
        ...(gift.reason === null ? {} : { offer: gift.reason }),
        ...(choice.origin === 'counter' ? { entryOrigin: 'counter' as const } : {}),
      },
    };
  }
  return {
    offered: false,
    payload:
      gift?.kind === 'delivery' && fulfillment.method === 'delivery'
        ? { ...payload, offerDelivery: true }
        : payload,
  };
}
