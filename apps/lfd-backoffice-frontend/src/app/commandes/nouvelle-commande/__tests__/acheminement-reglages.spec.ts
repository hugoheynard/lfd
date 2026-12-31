import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  NO_PICKUP_DISCOUNTS,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type PickupAddressView,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../acheminement-commande/acheminement-commande';
import { DraftStore } from '../draft.store';

/**
 * **Les réglages qu'une clientèle donne à l'acheminement** : ce qu'un client sans
 * carnet, servi aux créneaux publics, ne doit jamais voir ni envoyer
 * (`plan-saisie-pro-et-particulier.md`, L2). Les réglages par défaut, ceux des
 * pros, sont tenus par `acheminement-commande.spec.ts`.
 */

const LABO: PickupAddressView = {
  id: 'labo',
  label: 'Labo',
  ligne1: '1 rue',
  ligne2: '',
  codePostal: '73000',
  ville: 'Chambéry',
  pays: 'France',
  discounts: NO_PICKUP_DISCOUNTS,
  opening: {
    publicOpening: { start: '08:00', end: '10:00' },
    proPickup: { start: '05:00', end: '07:00' },
  },
};
const PRO_ONLY: PickupAddressView = {
  ...LABO,
  opening: { publicOpening: null, proPickup: { start: '05:00', end: '07:00' } },
};
const ZONE: DeliveryZoneView = {
  id: 'z',
  label: 'Tarentaise',
  postalPrefixes: ['73'],
  fee: { mode: 'amount', cents: 800 },
};
const STAFF_ONLY: DeliveryAvailabilityView = {
  openToB2b: false,
  openToB2c: false,
  openToB2cStaff: true,
  windowMode: 'slot',
  updatedAt: null,
  updatedBy: null,
};
/** Les réglages d'une personne sans carnet. */
const PERSON = {
  addresses: [],
  audience: 'b2c',
  deliveryAvailability: STAFF_ONLY,
  timingChoice: true,
  explicitPickup: true,
  publicSlotsOnly: true,
  proposesSlot: false,
  addressBook: false,
  complementAsked: true,
};

function mount(over: Readonly<Record<string, unknown>> = {}, draft = new DraftStore()) {
  const fixture = TestBed.createComponent(AcheminementCommande);
  let last: FulfillmentChoice | null = null;
  fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
  for (const [name, value] of Object.entries({
    draft,
    pickups: [LABO],
    zones: [ZONE],
    ...PERSON,
    ...over,
  })) {
    fixture.componentRef.setInput(name, value);
  }
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, draft, el, last: (): FulfillmentChoice | null => last };
}

function dictate(draft: DraftStore): void {
  draft.method.set('delivery');
  draft.patchAddress({ ligne1: '1 rue', codePostal: '73150', ville: 'Val' });
}

function type(
  fixture: ComponentFixture<AcheminementCommande>,
  bound: 'start' | 'end',
  time: string,
): void {
  fixture.componentInstance['slots'].onTypedSlot(bound, time);
  fixture.detectChanges();
}

describe('AcheminementCommande — le retrait d’une personne', () => {
  it('ne prend jamais d’office le seul point ouvert', () => {
    const { el, last } = mount();
    expect(last()?.pickupAddressId).toBeNull();
    expect(last()?.issue).not.toBeNull();
    // Et le comptoir ne lui ouvre pas « Retrait immédiat ».
    expect(el.querySelector('[data-immediate]')).toBeNull();
  });

  it('un point choisi : ses créneaux publics seuls, aucun proposé d’office', () => {
    const { fixture, draft, last } = mount();
    draft.pickupId.set('labo');
    fixture.detectChanges();
    expect(fixture.componentInstance['point'].slotOptions().map((slot) => slot.value)).toEqual([
      '08:00-09:00',
      '09:00-10:00',
    ]);
    expect(draft.window()).toBeNull();
    expect(last()?.issue).toBe('Créneau de retrait à choisir.');
  });

  it('une heure réservée aux pros, reprise d’ailleurs, se rechoisit', () => {
    const { fixture, draft, last } = mount();
    draft.pickupId.set('labo');
    draft.window.set({ start: '05:00', end: '06:00' });
    fixture.detectChanges();
    expect(last()?.issue).toBe('Créneau de retrait à choisir.');
  });

  it('un point sans créneau public le dit', () => {
    const { fixture, draft, last } = mount({ pickups: [PRO_ONLY] });
    draft.pickupId.set('labo');
    fixture.detectChanges();
    expect(last()?.issue).toContain('aucun créneau ouvert aux particuliers');
  });

  it('quand elle ne peut que se retirer, aucun mode ne se choisit', () => {
    const { el } = mount({ methodOffered: false, closedReason: 'Fermée.' });
    expect(el.querySelector('[data-method], [data-delivery-closed]')).toBeNull();
    expect(el.querySelector('[data-pickup]')).not.toBeNull();
  });
});

describe('AcheminementCommande — la livraison d’une personne', () => {
  it('l’adresse se dicte, complément compris, sans carnet ; le secteur et ses frais se lisent', () => {
    const { fixture, draft, el, last } = mount();
    dictate(draft);
    draft.patchAddress({ ligne2: ' Bât. B ' });
    draft.window.set({ start: '14:00', end: '16:00' });
    fixture.detectChanges();
    expect(el.textContent).not.toContain('Une autre adresse');
    expect(el.querySelector('[data-delivery-complement]')).not.toBeNull();
    // Régression : le frais se lisait « −8,00 € », comme une remise.
    expect(el.querySelector('[data-zone]')?.textContent?.replace(/\s/gu, ' ')).toBe(
      'Secteur Tarentaise — livraison 8,00 €',
    );
    expect(last()).toMatchObject({
      issue: null,
      deliveryAddress: { ligne1: '1 rue', ligne2: 'Bât. B' },
      window: { start: '14:00', end: '16:00' },
    });
  });

  it('des zones non lues ne disent pas « aucune tournée » : le serveur juge', () => {
    const lost = { zones: [], zonesUnread: true };
    const unread = mount(lost);
    dictate(unread.draft);
    unread.draft.window.set({ start: '14:00', end: '16:00' });
    unread.fixture.detectChanges();
    expect(unread.last()?.issue).toBeNull();
    expect(unread.el.querySelector('[data-zones-unread]')).not.toBeNull();

    const outside = mount({ zones: [] });
    dictate(outside.draft);
    outside.fixture.detectChanges();
    expect(outside.last()?.issue).toContain('Aucune tournée ne dessert');
  });

  it('la raison connue de la page l’emporte sur celle du réglage', () => {
    const { el } = mount({ closedReason: 'Le réglage n’a pas pu être lu.' });
    expect(el.querySelector('[data-delivery-closed]')?.textContent).toContain('pas pu être lu');
  });

  it('en échéance sans rien à lister, l’heure limite se tape directement', () => {
    const { fixture, draft, el, last } = mount({
      deliveryAvailability: { ...STAFF_ONLY, windowMode: 'deadline' },
    });
    dictate(draft);
    fixture.detectChanges();
    expect(el.querySelector('[data-deadline]')).toBeNull();
    expect(last()?.issue).toBe('Heure limite de livraison à saisir.');
    fixture.componentInstance['deadline'].onTypedDeadline('18:30');
    fixture.detectChanges();
    expect(last()?.window).toEqual({ start: null, end: '18:30' });
  });

  /** Sinon l'écran montrerait 14 h – 16 h, et la commande partirait à 10 h – 12 h. */
  it('une saisie remplacée pendant la frappe montre l’heure qui part', () => {
    const { fixture, draft, last } = mount();
    dictate(draft);
    fixture.detectChanges();
    type(fixture, 'start', '14:00');
    type(fixture, 'end', '16:00');
    expect(last()?.window).toEqual({ start: '14:00', end: '16:00' });

    draft.restore({ ...draft.snapshot(), window: { start: '10:00', end: '12:00' } });
    fixture.detectChanges();
    expect(fixture.componentInstance['slots'].typedSlot()).toEqual({
      start: '10:00',
      end: '12:00',
    });

    type(fixture, 'end', '13:00');
    draft.reset();
    dictate(draft);
    fixture.detectChanges();
    expect(fixture.componentInstance['slots'].typedSlot()).toEqual({ start: '', end: '' });
  });
});
