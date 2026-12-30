import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NO_PICKUP_DISCOUNTS, type PickupAddressView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { AcheminementCommande } from '../../commandes/nouvelle-commande/acheminement-commande/acheminement-commande';
import { CartStore } from '../../commandes/nouvelle-commande/cart.store';
import { DraftStore } from '../../commandes/nouvelle-commande/draft.store';
import { ParticularOfferDraft } from '../particular-offer-draft';
import { OFFERED_MENTION, ParticularCart, SHOP_TILL_MENTION } from './particular-cart';

const POINT: PickupAddressView = {
  id: 'p1',
  label: 'Boutique',
  ligne1: '1 rue',
  ligne2: '',
  codePostal: '73000',
  ville: 'Chambéry',
  pays: 'FR',
  discounts: NO_PICKUP_DISCOUNTS,
  opening: { publicOpening: { start: '08:00', end: '10:00' }, proPickup: null },
};

function mount(withLine = true): ComponentFixture<ParticularCart> {
  TestBed.resetTestingModule();
  const cart = new CartStore();
  if (withLine) {
    cart.add({ sku: 'S1', name: 'Baguette', unitPriceMillicents: 100_000 }, 2);
  }
  const fixture = TestBed.createComponent(ParticularCart);
  fixture.componentRef.setInput('cart', cart);
  fixture.componentRef.setInput('pickups', [POINT]);
  const route = new DraftStore();
  route.pickupId.set('p1');
  route.requestedDate.set('2026-12-01');
  fixture.componentRef.setInput('route', route);
  fixture.componentRef.setInput('deliveryAvailability', {
    openToB2b: false,
    openToB2c: false,
    openToB2cStaff: true,
    windowMode: 'slot',
  });
  fixture.detectChanges();
  return fixture;
}

const el = (f: ComponentFixture<ParticularCart>) => f.nativeElement as HTMLElement;

describe('ParticularCart — le panier du particulier', () => {
  it('dit la caisse de la boutique, et ne propose aucun champ de règlement', () => {
    const fixture = mount();
    expect(el(fixture).querySelector('[data-shop-till-mention]')?.textContent).toContain(
      SHOP_TILL_MENTION,
    );
    expect(el(fixture).textContent).not.toContain('Règlement');
  });

  it('propose le premier créneau du point, et dit qu’il reste à confirmer', () => {
    const fixture = mount();
    expect(fixture.componentInstance.route().window()).toEqual({ start: '08:00', end: '09:00' });
    expect(el(fixture).textContent).toContain('À confirmer avec le client');
    expect(el(fixture).textContent).not.toContain('Créneau de retrait à choisir.');
  });

  it('sans créneau proposé, retient la validation tant qu’il n’est pas choisi', () => {
    const fixture = mount();
    fixture.componentRef.setInput('proposesSlot', false);
    fixture.componentInstance.route().window.set(null);
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('Créneau de retrait à choisir.');
    expect(el(fixture).querySelector('[data-validate]')).toBeNull();
  });

  it('remet le créneau à choisir quand le point change', () => {
    const fixture = mount();
    fixture.componentInstance.route().window.set({ start: '08:00', end: '09:00' });
    fixture.debugElement
      .query(By.directive(AcheminementCommande))
      .componentInstance['onPickup']('p1');
    expect(fixture.componentInstance.route().window()).toBeNull();
  });

  it('valide après confirmation, une fois le devis à jour', () => {
    const fixture = mount();
    fixture.componentInstance.route().window.set({ start: '08:00', end: '09:00' });
    fixture.componentRef.setInput('estimateReady', true);
    let placed = 0;
    fixture.componentInstance.place.subscribe(() => (placed += 1));
    fixture.detectChanges();

    el(fixture).querySelector<HTMLButtonElement>('[data-validate]')?.click();
    fixture.detectChanges();
    el(fixture).querySelector<HTMLButtonElement>('[data-confirm]')?.click();
    expect(placed).toBe(1);
  });

  it('dit que la commande entre au plan quand il attend d’être arrêté', () => {
    const fixture = mount();
    const estimate = (cutoff: object) => ({ amounts: null, cutoff, refusal: null, warnings: [] });
    const open = { status: 'open', until: null, exceeded: [], closedByItemLimit: [] };
    fixture.componentRef.setInput('estimate', estimate(open));
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-plan-arrest-note]')).toBeNull();

    fixture.componentRef.setInput('estimate', estimate({ ...open, awaitingPlanArrest: true }));
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-plan-arrest-note]')?.textContent).toContain(
      'La commande entre au plan',
    );
  });
});

/** Comme pour un pro (Hugo, 2026-11-23) : il fallait défiler pour valider. */
describe('ParticularCart — la validation', () => {
  it('🔴 vient en tête, avant le règlement et les lignes', () => {
    const host = el(mount());
    const actions = host.querySelector('[data-panier-actions]');
    const lines = host.querySelector('app-acheminement-commande, app-panier-lines');
    expect(
      (actions?.compareDocumentPosition(lines as Node) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('« trop tard » nomme le produit qui ferme, et « Changer la date » mène au jour', () => {
    const fixture = mount();
    fixture.componentInstance.cart().add({ sku: 'S2', name: 'Bûche', unitPriceMillicents: 1 }, 1);
    fixture.componentRef.setInput('estimate', {
      amounts: null,
      cutoff: {
        status: 'closed',
        until: null,
        exceeded: [],
        closedByItemLimit: [{ sku: 'S2', exceedable: false }],
      },
      refusal: { code: 'orders.cutoff.past', message: 'Trop tard.' },
      warnings: [],
    });
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-blocker]')?.textContent).toContain('« Bûche »');

    document.body.append(el(fixture));
    el(fixture).querySelector<HTMLButtonElement>('[data-change-date]')?.click();
    expect(document.activeElement?.closest('[data-requested-date]')).not.toBeNull();
    el(fixture).remove();
  });
});

describe('ParticularCart — offrir la commande (O7c)', () => {
  function offering(): { fixture: ComponentFixture<ParticularCart>; offer: ParticularOfferDraft } {
    const fixture = mount();
    const offer = new ParticularOfferDraft();
    fixture.componentRef.setInput('offer', offer);
    // La page ouvre la livraison dès que la commande est offerte.
    fixture.componentRef.setInput('canDeliver', true);
    fixture.detectChanges();
    return { fixture, offer };
  }

  it('sans offre (pas le droit), pas de choix « Offrir cette commande »', () => {
    expect(el(mount()).querySelector('[data-offering]')).toBeNull();
  });

  it('coché, ouvre le motif, le mode d’acheminement, et change la mention', () => {
    const { fixture } = offering();
    expect(el(fixture).querySelector('[data-offer]')).toBeNull();

    fixture.componentInstance['onOffering'](true);
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-offer]')).not.toBeNull();
    expect(el(fixture).querySelector('[data-method]')).not.toBeNull();
    expect(el(fixture).querySelector('[data-shop-till-mention]')?.textContent).toContain(
      OFFERED_MENTION,
    );
  });

  it('en livraison : l’adresse dictée remplace le point de retrait', () => {
    const { fixture } = offering();
    fixture.componentInstance['onOffering'](true);
    fixture.componentInstance.route().method.set('delivery');
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-delivery-street]')).not.toBeNull();
    expect(el(fixture).querySelector('[data-pickup]')).toBeNull();
    expect(el(fixture).textContent).toContain('Adresse de livraison incomplète');
  });

  it('livraison fermée aux particuliers : le choix est grisé, et dit pourquoi', () => {
    const { fixture } = offering();
    fixture.componentInstance['onOffering'](true);
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-delivery-closed]')).toBeNull();

    fixture.componentRef.setInput('deliveryClosedReason', 'Livraison fermée.');
    fixture.detectChanges();

    const delivery = [
      ...el(fixture).querySelectorAll<HTMLButtonElement>('[data-method] button'),
    ].find((button) => button.textContent?.includes('Livraison'));
    expect(delivery?.disabled).toBe(true);
    expect(el(fixture).querySelector('[data-delivery-closed]')?.textContent).toContain(
      'Livraison fermée.',
    );
  });

  it('montre la valeur offerte que le devis rend', () => {
    const { fixture, offer } = offering();
    offer.offering.set(true);
    fixture.componentRef.setInput('estimate', {
      amounts: {
        vatMethod: 'line_ht',
        lines: [],
        subtotalCents: 200,
        discountCents: 0,
        discountTtcCents: null,
        discounts: [],
        deliveryFeeCents: 0,
        deliveryFeeTtcCents: null,
        lateFeeCents: 0,
        lateFeeVatRatePercent: null,
        vatCents: 0,
        vatShares: [],
        pretaxCents: 0,
        totalCents: 0,
        offeredTotalCents: 211,
      },
      cutoff: null,
      refusal: null,
      warnings: [],
    });
    fixture.detectChanges();

    expect(el(fixture).textContent).toContain('Valeur offerte');
    expect(el(fixture).textContent).toContain('2,11');
  });
});

/** Régression (2026-12-30) : la limite d'un produit bloquait le particulier, sans recours. */
describe('ParticularCart — passer outre la limite d’un produit', () => {
  function limited(): ComponentFixture<ParticularCart> {
    const fixture = mount();
    fixture.componentInstance.route().window.set({ start: '08:00', end: '09:00' });
    fixture.componentRef.setInput('estimateReady', true);
    fixture.componentRef.setInput('estimate', {
      amounts: null,
      cutoff: {
        status: 'open',
        until: null,
        exceeded: [{ sku: 'S1', daysBefore: 2, time: '12:00' }],
        closedByItemLimit: [{ sku: 'S1', exceedable: true }],
      },
      refusal: null,
      warnings: [],
    });
    fixture.detectChanges();
    return fixture;
  }

  it('nomme le produit et retient, puis laisse valider avec un motif', () => {
    const fixture = limited();
    expect(el(fixture).querySelector('[data-item-limit-summary]')?.textContent).toContain(
      'Baguette',
    );
    expect(el(fixture).querySelector('[data-validate]')).toBeNull();

    el(fixture).querySelector<HTMLButtonElement>('[data-item-limit-override]')?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.route().itemLimitOverriding()).toBe(true);
    expect(el(fixture).querySelector('[data-item-limit-reason]')).not.toBeNull();
    expect(el(fixture).querySelector('[data-validate]')).toBeNull();

    fixture.componentInstance.route().itemLimitReason.set('Accord de l’atelier');
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-validate]')).not.toBeNull();
  });
});
