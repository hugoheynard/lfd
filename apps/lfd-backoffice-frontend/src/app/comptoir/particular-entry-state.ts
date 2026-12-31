import { computed, effect, type Signal, untracked } from '@angular/core';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';

import { CartStore } from '../commandes/nouvelle-commande/cart.store';
import { DraftStore } from '../commandes/nouvelle-commande/draft.store';
import { estimateKeyOf, type EstimateRequest } from '../commandes/nouvelle-commande/order-estimate';
import type { OrderEntryOrigin } from '../commandes/nouvelle-commande/order-entry-origin';
import type { ParticularEventSupply } from './particular-event-supply';
import {
  mayDeliverParticular,
  particularEstimateBodyOf,
  ParticularOfferDraft,
  type ParticularEstimateBody,
  type ParticularGift,
} from './particular-offer-draft';
import type { ParticularEntry } from './particular-saved-draft';
import {
  ParticularSettlementDraft,
  settlementChoiceOf,
  settlementPayloadOf,
} from './particular-settlement-draft';

/**
 * **La saisie en cours d'un particulier** : son panier, son acheminement, son offre et son
 * règlement — et la demande de devis qu'ils composent.
 */
export class ParticularEntryState implements ParticularEntry {
  readonly cart = new CartStore();
  /** L'acheminement, le jour, la note et le dépassement d'une limite : l'état de toute saisie. */
  readonly route = new DraftStore();
  readonly offer = new ParticularOfferDraft();
  /** Le mode de règlement : à la caisse au retrait par défaut. */
  readonly settlement = new ParticularSettlementDraft();

  /**
   * @param person la personne servie, ou `null` tant qu'elle n'est pas choisie
   * @param mayOffer l'équipier a-t-il le droit d'offrir ?
   * @param supply le bon de l'atelier, qui complète la demande
   * @param origin le comptoir quand il a passé son point, le commercial sinon
   */
  constructor(
    private readonly person: Signal<CounterParticularCard | null>,
    private readonly mayOffer: Signal<boolean>,
    private readonly supply: ParticularEventSupply,
    private readonly origin: Signal<OrderEntryOrigin>,
  ) {}

  /** La commande entière est-elle offerte ? Jamais sans le droit d'offrir. */
  readonly offering = computed(() => this.mayOffer() && this.offer.offering());

  /** Offerte ou déjà réglée, elle peut se livrer ; à payer au retrait, elle se retire. */
  readonly canDeliver = computed(() =>
    mayDeliverParticular(this.offering(), this.settlement.mode()),
  );

  /** Ce que la saisie demande au devis, ou `null` tant qu'elle n'est pas composable. */
  readonly request = computed<EstimateRequest<ParticularEstimateBody> | null>(() => {
    const composed = this.composed();
    if (composed === null) {
      return null;
    }
    const body = composed.offered ? composed : this.withSettlement(composed);
    return { key: `${String(body.offered)}:${estimateKeyOf(body.payload)}`, payload: body };
  });

  /**
   * « À payer au retrait » choisi après « Livraison » : la commande se retire, et l'heure
   * d'une livraison n'est pas celle d'un retrait. À appeler dans un contexte d'injection.
   */
  keepDeliverable(): void {
    effect(() => {
      if (!this.canDeliver() && this.route.method() === 'delivery') {
        untracked(() => {
          this.route.method.set('pickup');
          this.route.window.set(null);
        });
      }
    });
  }

  /** Une saisie vide, sauf le point du comptoir et le mode de règlement. */
  clear(): void {
    this.cart.clear();
    this.offer.clear();
    this.settlement.nextCustomer();
    const point = this.route.pickupId();
    this.route.reset();
    this.route.pickupId.set(point);
  }

  private composed(): ParticularEstimateBody | null {
    const person = this.person();
    const fulfillment = this.route.fulfillment();
    if (person === null || (fulfillment?.method === 'delivery' && !this.canDeliver())) {
      return null;
    }
    return particularEstimateBodyOf(
      {
        buyerUserId: person.id,
        fulfillment,
        requestedDate: this.route.requestedDate(),
        note: this.route.note(),
        origin: this.origin(),
      },
      this.gift(),
      this.cart.toPayloadLines(),
    );
  }

  private gift(): ParticularGift {
    if (!this.mayOffer()) {
      return null;
    }
    if (this.offer.offering()) {
      return { kind: 'order', reason: this.offer.reason() };
    }
    return this.offer.offerDelivery() ? { kind: 'delivery' } : null;
  }

  /** Le règlement part tel que choisi ; incomplet, il ne part pas et le panier retient. */
  private withSettlement(
    body: Extract<ParticularEstimateBody, { offered: false }>,
  ): ParticularEstimateBody {
    const settlement = settlementPayloadOf(settlementChoiceOf(this.settlement));
    return {
      offered: false,
      payload: this.supply.complete(
        settlement === null ? body.payload : { ...body.payload, settlement },
      ),
    };
  }
}
