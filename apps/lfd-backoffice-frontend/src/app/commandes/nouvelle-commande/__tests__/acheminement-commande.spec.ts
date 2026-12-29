import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type {
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../acheminement-commande/acheminement-commande';
import { DraftStore } from '../draft.store';
import { isoDayOf } from '../immediate-pickup';

const LABO: PickupAddressView = {
  id: 'pick_1',
  label: 'Labo',
  ligne1: '3 rue du Four',
  ligne2: '',
  codePostal: '75011',
  ville: 'Paris',
  pays: 'France',
  discounts: { b2b: null, b2c: null },
  // Aucune heure déclarée : le point n'oppose rien à la tranche demandée.
  opening: { publicOpening: null, proPickup: null },
};

const ADRESSE: DeliveryAddressView = {
  id: 'addr_1',
  label: 'Boutique',
  ligne1: '12 avenue Foch',
  ligne2: '',
  codePostal: '92100',
  ville: 'Boulogne',
  pays: 'France',
  isDefault: true,
  procedureStepCount: 0,
  depositAllowed: false,
  specs: {
    note: '',
    // Un créneau au carnet : en mode créneau, c'est lui que le serveur lit.
    slotList: { mode: 'everyday', slots: [{ start: '07:00', end: '08:00' }] },
    deliveryContact: null,
    gps: null,
    signatureRequired: false,
  },
};

const ZONE_92: DeliveryZoneView = {
  id: 'zone_1',
  label: 'Ouest',
  postalPrefixes: ['92'],
  fee: { mode: 'amount', cents: 800 },
};

/** La livraison ouverte aux deux : l'existant, et le défaut du réglage. */
const OPEN_TO_ALL: DeliveryAvailabilityView = {
  openToB2b: true,
  openToB2c: true,
  windowMode: 'slot',
  updatedAt: null,
  updatedBy: null,
};

/** Monte le sélecteur sur ces points, sans rien toucher d'autre. */
function mount(
  pickups: readonly PickupAddressView[],
  preferredPickupId: string | null = null,
): ComponentFixture<AcheminementCommande> {
  const fixture = TestBed.createComponent(AcheminementCommande);
  fixture.componentRef.setInput('draft', new DraftStore());
  fixture.componentRef.setInput('pickups', pickups);
  fixture.componentRef.setInput('preferredPickupId', preferredPickupId);
  fixture.componentRef.setInput('addresses', [ADRESSE]);
  fixture.componentRef.setInput('zones', [ZONE_92]);
  fixture.componentRef.setInput('deliveryAvailability', OPEN_TO_ALL);
  fixture.componentRef.setInput('audience', 'b2b');
  fixture.detectChanges();
  return fixture;
}

/** Monte le sélecteur et rend le dernier choix émis. */
function choiceOf(options: {
  pickups?: readonly PickupAddressView[];
  addresses?: readonly DeliveryAddressView[];
  zones?: readonly DeliveryZoneView[];
  courier?: boolean;
  dictate?: { ligne1: string; codePostal: string; ville: string };
  keep?: boolean;
  settings?: DeliveryAvailabilityView;
  audience?: CustomerAudience;
}): FulfillmentChoice {
  const fixture = TestBed.createComponent(AcheminementCommande);
  // Le brouillon de l'écran : c'est lui qui garde le choix, le composant n'en
  // est qu'une vue (cf. `DraftStore`).
  fixture.componentRef.setInput('draft', new DraftStore());
  fixture.componentRef.setInput('pickups', options.pickups ?? [LABO]);
  fixture.componentRef.setInput('addresses', options.addresses ?? [ADRESSE]);
  fixture.componentRef.setInput('zones', options.zones ?? [ZONE_92]);
  fixture.componentRef.setInput('deliveryAvailability', options.settings ?? OPEN_TO_ALL);
  fixture.componentRef.setInput('audience', options.audience ?? 'b2b');

  let last: FulfillmentChoice | null = null;
  fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
  fixture.detectChanges();
  if (options.courier === true) {
    fixture.componentInstance['onMethod']('delivery');
    fixture.detectChanges();
  }
  const dictated = options.dictate;
  if (dictated !== undefined) {
    fixture.componentInstance['onAddress']('__new__');
    type Field = 'ligne1' | 'codePostal' | 'ville';
    const fields: readonly Field[] = ['ligne1', 'codePostal', 'ville'];
    for (const field of fields) {
      // Un vrai élément et un vrai événement : `onField` lit `event.target`, et le
      // simuler par un littéral aurait demandé un cast que le dépôt interdit.
      const input = document.createElement('input');
      input.value = dictated[field];
      input.addEventListener('input', (event) =>
        fixture.componentInstance['onField'](field, event),
      );
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  }
  if (options.keep === true) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    box.addEventListener('change', (event) => fixture.componentInstance['onKeep'](event));
    box.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }
  if (last === null) {
    throw new Error("Le sélecteur n'a émis aucun acheminement.");
  }
  return last;
}

describe("le sélecteur d'acheminement de la saisie staff", () => {
  it('émet un acheminement dès l’ouverture, sans rien toucher', () => {
    // Le cas le plus courant : le commercial ne touche pas au sélecteur. Émettre
    // sur les seules interactions aurait laissé le panier sans acheminement.
    expect(choiceOf({})).toEqual({
      method: 'pickup',
      pickupAddressId: 'pick_1',
      deliveryAddress: null,
      saveToBook: false,
      // Ce point n'a aucune heure déclarée : aucun créneau ne peut être
      // convenu, et le créneau est obligatoire — donc l'acheminement refuse, en
      // nommant le réglage. Le parcours CLIENT refuse déjà sur un tel point.
      window: null,
      issue:
        'Ce point n’a aucune heure d’ouverture déclarée — impossible de convenir d’un créneau (Réglages › Sites).',
    });
  });

  it('fige l’adresse du carnet quand on livre', () => {
    const choice = choiceOf({ courier: true });

    expect(choice.method).toBe('delivery');
    expect(choice.pickupAddressId).toBeNull();
    expect(choice.deliveryAddress).toEqual({
      // Pas de nom d'usage : le carnet le tient pour ses entrées, une adresse de
      // commande est une adresse, pas une fiche.
      label: '',
      ligne1: '12 avenue Foch',
      ligne2: '',
      codePostal: '92100',
      ville: 'Boulogne',
      pays: 'France',
    });
    // Le seul créneau du carnet se choisit (2026-10-14) : l'adresse est figée,
    // l'heure reste à prendre.
    expect(choice.issue).toContain('Créneau de livraison à choisir');
  });

  it('bloque quand aucune tournée ne dessert le code postal', () => {
    // Le serveur refuserait la commande : autant le dire avant que le panier ne
    // soit rempli et le client au téléphone.
    const choice = choiceOf({ courier: true, zones: [] });

    expect(choice.issue).toContain('92100');
  });

  it('ouvre la saisie quand le carnet est vide, et bloque tant qu’elle est incomplète', () => {
    // Un carnet vide ne doit pas immobiliser l'appel : la saisie s'ouvre d'
    // elle-même, et c'est l'adresse manquante — pas le carnet — qui bloque.
    const choice = choiceOf({ courier: true, addresses: [] });

    expect(choice.deliveryAddress).toBeNull();
    expect(choice.issue).toContain('incomplète');
  });

  it('accepte une adresse dictée au téléphone', () => {
    const choice = choiceOf({
      courier: true,
      addresses: [],
      dictate: { ligne1: '5 rue Neuve', codePostal: '92200', ville: 'Neuilly' },
    });

    expect(choice.deliveryAddress).toEqual({
      label: '',
      ligne1: '5 rue Neuve',
      ligne2: '',
      codePostal: '92200',
      ville: 'Neuilly',
      pays: 'France',
    });
    // CA1b : une adresse dictée n'a pas de carnet, donc pas de créneau — il
    // reste à convenir, et la commande ne part pas sans.
    expect(choice.issue).toContain('Créneau de livraison à convenir');
  });

  /**
   * Hugo, 2026-10-15 : la liste arrive filtrée par le serveur (la clientèle du
   * client), et il n'y a plus de point par défaut — la présélection est celle
   * de la boutique, `preselectedPickupId`.
   */
  describe('la présélection du point', () => {
    const VILLAGE: PickupAddressView = { ...LABO, id: 'pick_2', label: 'Village' };

    it('retient le seul point proposé', () => {
      expect(choiceOf({ pickups: [VILLAGE] }).pickupAddressId).toBe('pick_2');
    });

    it('🔴 n’en retient AUCUN à plusieurs, et demande de choisir', () => {
      const fixture = mount([LABO, VILLAGE]);

      expect(fixture.componentInstance['pickup']()).toBeNull();
      expect(fixture.componentInstance['choice']().pickupAddressId).toBeNull();
      expect(fixture.componentInstance['choice']().issue).toContain(
        'Choisissez le point de retrait',
      );
    });

    it('retient le point préféré du client parmi plusieurs', () => {
      const fixture = mount([LABO, VILLAGE], 'pick_2');

      expect(fixture.componentInstance['pickup']()?.id).toBe('pick_2');
    });

    it('ignore un point préféré absent de la liste servie', () => {
      expect(mount([VILLAGE], 'pick_1').componentInstance['pickup']()?.id).toBe('pick_2');
    });

    it('ne filtre plus lui-même : il propose ce que le serveur sert', () => {
      const shop: PickupAddressView = { ...VILLAGE, pickupAudiences: { b2b: false, b2c: true } };
      const fixture = mount([LABO, shop]);

      expect(fixture.componentInstance['pickupOptions']().map((o) => o.value)).toEqual([
        'pick_1',
        'pick_2',
      ]);
    });
  });

  it('dit pourquoi aucun point quand aucun n’est ouvert à la clientèle', () => {
    const choice = choiceOf({ pickups: [], audience: 'b2c' });

    expect(choice.pickupAddressId).toBeNull();
    expect(choice.issue).toContain('aux particuliers');
    expect(choice.issue).toContain('Réglages');
  });

  it('ne garde l’adresse au carnet que si la case est cochée', () => {
    // Une commande peut livrer une adresse de passage : l'enregistrer d'office
    // remplirait le carnet du compte de lieux où l'on ne retournera jamais.
    const dictate = { ligne1: '5 rue Neuve', codePostal: '92200', ville: 'Neuilly' };

    expect(choiceOf({ courier: true, addresses: [], dictate }).saveToBook).toBe(false);
    expect(choiceOf({ courier: true, addresses: [], dictate, keep: true }).saveToBook).toBe(true);
  });

  /**
   * Régression : la passation partait sans l'adresse du carnet, et le serveur
   * jugeait une adresse réglée en créneau au réglage général (échéance).
   */
  it('transmet l’entrée du carnet livrée, et rien pour une adresse dictée', () => {
    const dictate = { ligne1: '5 rue Neuve', codePostal: '92200', ville: 'Neuilly' };

    expect(choiceOf({ courier: true }).bookAddressId).toBe(ADRESSE.id);
    expect(choiceOf({ courier: true, addresses: [], dictate }).bookAddressId).toBeUndefined();
  });

  it('ne propose pas de garder une adresse qui vient déjà du carnet', () => {
    // La case n'est pas rendue dans ce cas ; le choix le redit, pour que le jour
    // où le gabarit changerait, le carnet ne se duplique pas en silence.
    expect(choiceOf({ courier: true, keep: true }).saveToBook).toBe(false);
  });

  /**
   * **Le coursier suit le réglage de l'e-commerce** (plan « remise et livraison
   * par clientèle », Q1) : le staff n'a pas de passe-droit, et le serveur
   * refuse de toute façon une livraison fermée (409).
   */
  describe('la livraison fermée à la clientèle', () => {
    const CLOSED_TO_PROS: DeliveryAvailabilityView = { ...OPEN_TO_ALL, openToB2b: false };
    const CLOSED_TO_PUBLIC: DeliveryAvailabilityView = { ...OPEN_TO_ALL, openToB2c: false };

    function mountWith(
      settings: DeliveryAvailabilityView,
      audience: CustomerAudience,
    ): ComponentFixture<AcheminementCommande> {
      const fixture = TestBed.createComponent(AcheminementCommande);
      fixture.componentRef.setInput('draft', new DraftStore());
      fixture.componentRef.setInput('pickups', [LABO]);
      fixture.componentRef.setInput('addresses', [ADRESSE]);
      fixture.componentRef.setInput('zones', [ZONE_92]);
      fixture.componentRef.setInput('deliveryAvailability', settings);
      fixture.componentRef.setInput('audience', audience);
      fixture.detectChanges();
      return fixture;
    }

    const courierDisabled = (fixture: ComponentFixture<AcheminementCommande>): boolean =>
      fixture.componentInstance['methods']().find((option) => option.value === 'delivery')
        ?.disabled === true;

    it('propose le coursier quand la livraison est ouverte à la clientèle', () => {
      const fixture = mountWith(CLOSED_TO_PUBLIC, 'b2b');

      expect(courierDisabled(fixture)).toBe(false);
      expect(fixture.nativeElement.textContent).not.toContain('n’est pas proposée');
    });

    it('désactive le coursier fermé aux pros, et écrit la raison', () => {
      const fixture = mountWith(CLOSED_TO_PROS, 'b2b');

      expect(courierDisabled(fixture)).toBe(true);
      expect(fixture.nativeElement.textContent).toContain(
        'La livraison n’est pas proposée aux pros',
      );
    });

    it('suit les règles des particuliers pour un compte qui n’est pas actif', () => {
      // Pros ouverts, particuliers fermés : un compte en attente d'activation
      // est un particulier pour la livraison (Q3), et la phrase le dit.
      const fixture = mountWith(CLOSED_TO_PUBLIC, 'b2c');

      expect(courierDisabled(fixture)).toBe(true);
      expect(fixture.nativeElement.textContent).toContain(
        'Ce client suit les règles des particuliers',
      );
    });

    it('🔴 un brouillon repris en coursier ne part pas quand la livraison est fermée', () => {
      const choice = choiceOf({ courier: true, settings: CLOSED_TO_PROS, audience: 'b2b' });

      expect(choice.method).toBe('delivery');
      expect(choice.deliveryAddress).toBeNull();
      expect(choice.issue).toContain('La livraison n’est pas proposée aux pros');
    });
  });

  /**
   * 🔴 **Le créneau de retrait, ajouté le 2026-09-11.** L'écran n'en proposait
   * aucun, donc toute commande prise au téléphone arrivait au comptoir sans
   * heure : la file ne pouvait pas juger son retard, et l'équipe ne savait pas
   * quand attendre le client.
   */
  describe('le créneau de retrait', () => {
    const OUVERT: PickupAddressView = {
      ...LABO,
      opening: {
        proPickup: { start: '05:00', end: '06:30' },
        publicOpening: { start: '07:00', end: '09:00' },
      },
    };

    it('propose le premier créneau du point : la commande s’estime sans attendre', () => {
      // Décidé par Hugo le 2026-11-21 : le créneau ne change pas le prix, et
      // l'attendre laissait le panier sans montant.
      const choice = choiceOf({ pickups: [OUVERT] });

      expect(choice.window).toEqual({ start: '05:00', end: '06:00' });
      expect(choice.issue).toBeNull();
    });

    it('à un particulier, ne propose pas un créneau réservé aux pros', () => {
      const choice = choiceOf({ pickups: [OUVERT], audience: 'b2c' });

      expect(choice.window).toEqual({ start: '07:00', end: '08:00' });
    });

    it('dit que le créneau pré-rempli n’est qu’une proposition, jusqu’au choix', () => {
      const fixture = mount([OUVERT]);
      expect(fixture.componentInstance['slotHint']()).toContain('Proposé');

      fixture.componentInstance['onSlot']('06:00-06:30');
      fixture.detectChanges();

      expect(fixture.componentInstance['slotHint']()).toBeUndefined();
    });

    it('retient la tranche choisie, bornes comprises', () => {
      const fixture = mount([OUVERT]);
      fixture.componentInstance['onSlot']('05:00-06:00');
      fixture.detectChanges();

      expect(fixture.componentInstance['choice']().window).toEqual({
        start: '05:00',
        end: '06:00',
      });
      expect(fixture.componentInstance['choice']().issue).toBeNull();
    });

    it('🔴 il n’existe AUCUNE option « aucune heure convenue »', () => {
      // Elle a existé une heure le 2026-09-11, et elle rendait acceptable
      // précisément ce qu'on voulait faire disparaître. Un retard se gère ; une
      // commande sans heure n'a pas de rang dans la file et ne peut être en
      // retard de rien.
      const fixture = mount([OUVERT]);

      const values = fixture.componentInstance['slotOptions']().map((option) => option.value);
      expect(values).toEqual(['05:00-06:00', '06:00-06:30', '07:00-08:00', '08:00-09:00']);
    });

    it('🔴 une valeur qui n’est pas un créneau du point ne s’écrit pas', () => {
      // La sentinelle disparue traînerait dans un gabarit ou un brouillon ; la
      // laisser remettre la tranche à `null` rouvrirait l'échappatoire.
      const fixture = mount([OUVERT]);
      fixture.componentInstance['onSlot']('05:00-06:00');
      fixture.detectChanges();
      fixture.componentInstance['onSlot']('__none__');
      fixture.detectChanges();

      expect(fixture.componentInstance['choice']().window).toEqual({
        start: '05:00',
        end: '06:00',
      });
    });

    it('🔴 changer de point remplace la tranche par le premier créneau du nouveau point', () => {
      // Les créneaux d'un point ne valent pas pour un autre : garder l'heure
      // promettrait une porte close, et le serveur refuserait à la passation —
      // une fois le client raccroché.
      const village: PickupAddressView = {
        ...OUVERT,
        id: 'pick_2',
        label: 'Village',
        opening: { proPickup: null, publicOpening: { start: '07:00', end: '09:00' } },
      };
      const fixture = mount([OUVERT, village]);
      fixture.componentInstance['onPickup'](OUVERT.id);
      fixture.detectChanges();
      fixture.componentInstance['onSlot']('05:00-06:00');
      fixture.detectChanges();

      fixture.componentInstance['onPickup']('pick_2');
      fixture.detectChanges();

      expect(fixture.componentInstance['choice']().window).toEqual({
        start: '07:00',
        end: '08:00',
      });
    });

    it('🔴 le coursier n’en porte JAMAIS', () => {
      // La fenêtre qui vaut en livraison est celle du CARNET, que le serveur
      // lit à partir de l'adresse. En poser une ici l'écraserait.
      expect(choiceOf({ pickups: [OUVERT], courier: true }).window).toBeNull();
    });

    it('🔴 un point sans heure déclarée REFUSE, et nomme le réglage', () => {
      // Ce n'est pas un durcissement : le dialogue du parcours client n'émet
      // que si une tranche est choisie, et un point sans ouverture n'en offre
      // aucune — personne ne peut y commander. Laisser passer la saisie staff
      // ferait de l'écran du commercial la seule porte d'entrée de la donnée
      // qu'on vient de bannir.
      expect(choiceOf({ pickups: [LABO] }).issue).toContain('Réglages');
    });
  });

  /**
   * **Créneau ou échéance, et jamais sans heure** (plan composition
   * automatique, CA3 et CA1b — 2026-10-03).
   */
  describe('l’heure d’une livraison', () => {
    const DEADLINES: DeliveryAddressView = {
      ...ADRESSE,
      specs: {
        ...ADRESSE.specs,
        windowMode: 'deadline',
        deadlines: { mode: 'everyday', times: ['06:00', '11:00'] },
      },
    };

    function courier(
      addresses: readonly DeliveryAddressView[],
      settings: DeliveryAvailabilityView = OPEN_TO_ALL,
    ): ComponentFixture<AcheminementCommande> {
      const fixture = TestBed.createComponent(AcheminementCommande);
      fixture.componentRef.setInput('draft', new DraftStore());
      fixture.componentRef.setInput('pickups', [LABO]);
      fixture.componentRef.setInput('addresses', addresses);
      fixture.componentRef.setInput('zones', [ZONE_92]);
      fixture.componentRef.setInput('deliveryAvailability', settings);
      fixture.componentRef.setInput('audience', 'b2b');
      fixture.detectChanges();
      fixture.componentInstance['onMethod']('delivery');
      fixture.detectChanges();
      return fixture;
    }

    const choice = (fixture: ComponentFixture<AcheminementCommande>): FulfillmentChoice =>
      fixture.componentInstance['choice']();

    it('en échéance, réclame une heure tant que rien n’est choisi', () => {
      const fixture = courier([DEADLINES]);

      expect(choice(fixture).window).toBeNull();
      expect(choice(fixture).issue).toContain('Échéance de livraison à choisir');
    });

    it('propose les échéances de l’adresse, puis une autre heure', () => {
      const fixture = courier([DEADLINES]);

      expect(fixture.componentInstance['deadlineOptions']()).toEqual([
        { value: '06:00', label: 'avant 6 h 00' },
        { value: '11:00', label: 'avant 11 h 00' },
        { value: '__other__', label: 'Une autre heure…' },
      ]);
    });

    it('🔴 une échéance choisie part SANS début', () => {
      const fixture = courier([DEADLINES]);
      fixture.componentInstance['onDeadline']('11:00');
      fixture.detectChanges();

      expect(choice(fixture).window).toEqual({ start: null, end: '11:00' });
      expect(choice(fixture).issue).toBeNull();
    });

    it('accepte une autre heure que celles de l’adresse', () => {
      const fixture = courier([DEADLINES]);
      fixture.componentInstance['onDeadline']('__other__');
      fixture.componentInstance['onTypedDeadline']('09:15');
      fixture.detectChanges();

      expect(fixture.componentInstance['deadlineChoice']()).toBe('__other__');
      expect(choice(fixture).window).toEqual({ start: null, end: '09:15' });
    });

    it('suit le réglage général quand l’adresse en hérite', () => {
      const fixture = courier([ADRESSE], { ...OPEN_TO_ALL, windowMode: 'deadline' });

      expect(fixture.componentInstance['windowMode']()).toBe('deadline');
      expect(choice(fixture).issue).toContain('Échéance de livraison à choisir');
    });

    /** Hugo, 2026-10-14 : le créneau du carnet partait sans être choisi, repris par le serveur. */
    it('🔴 en créneau, fait CHOISIR celui du carnet, puis l’envoie', () => {
      const fixture = courier([ADRESSE]);

      expect(choice(fixture).window).toBeNull();
      expect(choice(fixture).issue).toContain('Créneau de livraison à choisir');
      const [only] = fixture.componentInstance['bookSlotOptions']();
      fixture.componentInstance['onBookSlot'](only?.value ?? '');
      fixture.detectChanges();
      expect(choice(fixture).window).not.toBeNull();
      expect(choice(fixture).issue).toBeNull();
    });

    it('en créneau sans carnet, retient un créneau tapé complet', () => {
      const bare: DeliveryAddressView = {
        ...ADRESSE,
        specs: { ...ADRESSE.specs, slotList: { mode: 'everyday', slots: [] } },
      };
      const fixture = courier([bare]);
      fixture.componentInstance['onTypedSlot']('start', '07:00');
      fixture.detectChanges();
      expect(choice(fixture).issue).toContain('Créneau de livraison à convenir');

      fixture.componentInstance['onTypedSlot']('end', '08:30');
      fixture.detectChanges();
      expect(choice(fixture).window).toEqual({ start: '07:00', end: '08:30' });
      expect(choice(fixture).issue).toBeNull();
    });

    describe('plusieurs créneaux au carnet (CA3b)', () => {
      const MANY: DeliveryAddressView = {
        ...ADRESSE,
        specs: {
          ...ADRESSE.specs,
          slotList: {
            mode: 'everyday',
            slots: [
              { start: '07:00', end: '08:00' },
              { start: '18:00', end: '19:00' },
            ],
          },
        },
      };

      it('réclame un choix parmi les créneaux de l’adresse', () => {
        const fixture = courier([MANY]);

        expect(fixture.componentInstance['bookSlotOptions']().map((o) => o.value)).toEqual([
          '07:00-08:00',
          '18:00-19:00',
        ]);
        expect(choice(fixture).window).toBeNull();
        expect(choice(fixture).issue).toContain('Créneau de livraison à choisir');
      });

      it('envoie le créneau choisi, bornes comprises', () => {
        const fixture = courier([MANY]);
        fixture.componentInstance['onBookSlot']('18:00-19:00');
        fixture.detectChanges();

        expect(choice(fixture).window).toEqual({ start: '18:00', end: '19:00' });
        expect(choice(fixture).issue).toBeNull();
      });

      /** Hugo, 2026-10-14 : « pas de commande sans créneau » — même seul, il se choisit. */
      it('🔴 une liste d’un seul créneau se choisit aussi', () => {
        const one: DeliveryAddressView = {
          ...ADRESSE,
          specs: {
            ...ADRESSE.specs,
            slotList: { mode: 'everyday', slots: [{ start: '18:00', end: '19:00' }] },
          },
        };
        const fixture = courier([one]);

        expect(fixture.componentInstance['bookSlotOptions']().map((o) => o.value)).toEqual([
          '18:00-19:00',
        ]);
        expect(choice(fixture).window).toBeNull();
        expect(choice(fixture).issue).toContain('Créneau de livraison à choisir');
        fixture.componentInstance['onBookSlot']('18:00-19:00');
        fixture.detectChanges();
        expect(choice(fixture).window).toEqual({ start: '18:00', end: '19:00' });
      });

      it('une liste vide fait taper début et fin', () => {
        const none: DeliveryAddressView = {
          ...ADRESSE,
          specs: { ...ADRESSE.specs, slotList: { mode: 'everyday', slots: [] } },
        };
        const fixture = courier([none]);

        expect(choice(fixture).issue).toContain('Créneau de livraison à convenir');
      });
    });

    /** Hugo, 2026-10-14 : la seule échéance n'est plus présélectionnée ni reprise. */
    it('🔴 la seule échéance du jour se choisit aussi', () => {
      const single: DeliveryAddressView = {
        ...DEADLINES,
        specs: { ...DEADLINES.specs, deadlines: { mode: 'everyday', times: ['06:00'] } },
      };
      const fixture = courier([single]);

      expect(fixture.componentInstance['deadlineChoice']()).toBe('');
      expect(choice(fixture).window).toBeNull();
      expect(choice(fixture).issue).toContain('Échéance de livraison à choisir');
      fixture.componentInstance['onDeadline']('06:00');
      fixture.detectChanges();
      expect(choice(fixture).window).toEqual({ start: null, end: '06:00' });
    });

    it('changer d’adresse efface l’échéance choisie', () => {
      const other: DeliveryAddressView = { ...DEADLINES, id: 'addr_2', isDefault: false };
      const fixture = courier([DEADLINES, other]);
      fixture.componentInstance['onDeadline']('06:00');
      fixture.componentInstance['onAddress']('addr_2');
      fixture.detectChanges();

      expect(choice(fixture).window).toBeNull();
    });
  });
});

/** Lot L6 (plan du jour J) : le « Retrait immédiat » du comptoir. */
describe('AcheminementCommande — retrait immédiat', () => {
  const VILLAGE: PickupAddressView = {
    ...LABO,
    id: 'pick_village',
    label: 'Village',
    opening: { publicOpening: { start: '00:00', end: '23:59' }, proPickup: null },
  };

  function mountCounter(placeId: string | null): {
    fixture: ComponentFixture<AcheminementCommande>;
    draft: DraftStore;
    last: () => FulfillmentChoice | null;
  } {
    const draft = new DraftStore();
    const fixture = TestBed.createComponent(AcheminementCommande);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('pickups', [LABO, VILLAGE]);
    fixture.componentRef.setInput('addresses', [ADRESSE]);
    fixture.componentRef.setInput('zones', [ZONE_92]);
    fixture.componentRef.setInput('deliveryAvailability', OPEN_TO_ALL);
    fixture.componentRef.setInput('audience', 'b2b');
    fixture.componentRef.setInput('counterPlaceId', placeId);
    let last: FulfillmentChoice | null = null;
    fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
    fixture.detectChanges();
    return { fixture, draft, last: () => last };
  }

  it('ne propose le raccourci qu’au comptoir', () => {
    const outside = mountCounter(null).fixture.nativeElement as HTMLElement;
    expect(outside.querySelector('[data-immediate]')).toBeNull();
    const counter = mountCounter('pick_village').fixture.nativeElement as HTMLElement;
    expect(counter.querySelector('[data-immediate]')).not.toBeNull();
    expect(counter.textContent).toContain('Commande programmée');
  });

  it('pré-règle retrait, aujourd’hui, point du comptoir et créneau en cours', () => {
    const { fixture, draft, last } = mountCounter('pick_village');
    fixture.componentInstance['onImmediate']();
    fixture.detectChanges();

    expect(draft.entry()).toBe('immediate');
    expect(draft.method()).toBe('pickup');
    expect(draft.pickupId()).toBe('pick_village');
    expect(draft.requestedDate()).toBe(isoDayOf(new Date()));
    expect(draft.window()).not.toBeNull();
    expect(last()).toMatchObject({
      method: 'pickup',
      pickupAddressId: 'pick_village',
      issue: null,
    });
  });

  /** Hugo, 2026-11-03 : au comptoir, le point où l'on est se choisit par défaut, et reste changeable. */
  it('🔴 en commande programmée, propose le point du comptoir par défaut, dans une liste', () => {
    const { fixture, last } = mountCounter('pick_village');
    fixture.componentInstance['onMethod']('pickup');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('fold-listbox[label="Point de retrait"]')).not.toBeNull();
    expect(last()).toMatchObject({ method: 'pickup', pickupAddressId: 'pick_village' });
    expect(host.textContent).toContain('Retrait boutique');
    expect(host.textContent).toContain('Livraison coursier');
  });

  it('revient à une commande programmée pour demain en choisissant un mode', () => {
    const { fixture, draft } = mountCounter('pick_village');
    fixture.componentInstance['onImmediate']();
    fixture.componentInstance['onMethod']('pickup');
    fixture.detectChanges();

    expect(draft.entry()).toBe('scheduled');
    expect(draft.requestedDate()).not.toBe(isoDayOf(new Date()));
    // La tranche du retrait immédiat est effacée ; le premier créneau du point
    // la remplace aussitôt, comme pour toute commande programmée.
    expect(draft.window()).not.toBeNull();
  });

  it('refuse quand le point du comptoir n’est pas ouvert à ce client', () => {
    const { fixture, last } = mountCounter('pick_ailleurs');
    fixture.componentInstance['onImmediate']();
    fixture.detectChanges();
    expect(last()?.issue).toContain('Le point du comptoir n’est pas ouvert');
  });
});

describe('AcheminementCommande — le port offert d’office', () => {
  function sectorText(deliveryOffered: boolean | undefined): string {
    const fixture = mount([LABO]);
    if (deliveryOffered !== undefined) {
      fixture.componentRef.setInput('deliveryOffered', deliveryOffered);
    }
    fixture.componentInstance['onMethod']('delivery');
    fixture.detectChanges();
    return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/gu, ' ');
  }

  it('la saisie ordinaire montre le frais du secteur', () => {
    const text = sectorText(undefined);
    expect(text).toContain('Secteur Ouest — livraison');
    expect(text).toContain('8,00');
    expect(text).not.toContain('livraison offerte');
  });

  it('offerte (commande issue d’un reliquat) : le secteur reste, le frais devient « livraison offerte »', () => {
    const text = sectorText(true);
    expect(text).toContain('Secteur Ouest — livraison offerte');
    expect(text).not.toContain('8,00');
  });
});

describe('AcheminementCommande — commande sur stock, en retrait', () => {
  /** Ouvert toute la journée : « à partir de » trouve toujours sa fermeture. */
  const ALL_DAY: PickupAddressView = {
    ...LABO,
    id: 'pick_all_day',
    label: 'Village',
    opening: { publicOpening: { start: '00:00', end: '23:59' }, proPickup: null },
  };
  /** Fermé le soir : une heure tardive ne trouve aucune fenêtre. */
  const DAYTIME: PickupAddressView = {
    ...LABO,
    id: 'pick_daytime',
    label: 'Labo',
    opening: { publicOpening: { start: '07:00', end: '19:00' }, proPickup: null },
  };

  function mountShelf(options: { counterPlaceId?: string | null; shelfOffered?: boolean } = {}): {
    fixture: ComponentFixture<AcheminementCommande>;
    draft: DraftStore;
    last: () => FulfillmentChoice | null;
  } {
    const draft = new DraftStore();
    const fixture = TestBed.createComponent(AcheminementCommande);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('pickups', [ALL_DAY, DAYTIME]);
    fixture.componentRef.setInput('addresses', [ADRESSE]);
    fixture.componentRef.setInput('zones', [ZONE_92]);
    fixture.componentRef.setInput('deliveryAvailability', OPEN_TO_ALL);
    fixture.componentRef.setInput('audience', 'b2b');
    fixture.componentRef.setInput('counterPlaceId', options.counterPlaceId ?? null);
    fixture.componentRef.setInput('shelfOffered', options.shelfOffered ?? true);
    let last: FulfillmentChoice | null = null;
    fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
    fixture.detectChanges();
    return { fixture, draft, last: () => last };
  }

  function enterShelf(fixture: ComponentFixture<AcheminementCommande>, pointId: string): void {
    fixture.componentInstance['onMethod']('shelf');
    fixture.componentInstance['onPickup'](pointId);
    fixture.detectChanges();
  }

  it('n’est proposé qu’à la saisie d’une commande neuve, hors du comptoir', () => {
    const offered = mountShelf().fixture.nativeElement as HTMLElement;
    expect(offered.textContent).toContain('Commande sur stock');

    const notOffered = mountShelf({ shelfOffered: false }).fixture.nativeElement as HTMLElement;
    expect(notOffered.textContent).not.toContain('Commande sur stock');

    const counter = mountShelf({ counterPlaceId: 'pick_all_day' }).fixture
      .nativeElement as HTMLElement;
    expect(counter.textContent).not.toContain('Commande sur stock');
  });

  it('impose aujourd’hui, garde le retrait, et demande l’heure sans en proposer', () => {
    const { fixture, draft, last } = mountShelf();
    enterShelf(fixture, 'pick_all_day');

    expect(draft.entry()).toBe('shelf');
    expect(draft.method()).toBe('pickup');
    expect(draft.requestedDate()).toBe(isoDayOf(new Date()));
    expect(draft.dateProposed()).toBe(false);
    expect(draft.window()).toBeNull();
    expect(last()?.issue).toContain('Heure de retrait à choisir');
  });

  it('« à partir de » va de l’heure tapée à la fermeture du point', () => {
    const { fixture, draft, last } = mountShelf();
    enterShelf(fixture, 'pick_all_day');
    fixture.componentInstance['onShelfTiming']('from');
    fixture.componentInstance['onFromTime']('23:00');
    fixture.detectChanges();

    expect(draft.window()).toEqual({ start: '23:00', end: '23:59' });
    expect(last()).toMatchObject({
      method: 'pickup',
      pickupAddressId: 'pick_all_day',
      window: { start: '23:00', end: '23:59' },
      issue: null,
    });
  });

  it('refuse une heure où le point est fermé, en la nommant', () => {
    const { fixture, draft, last } = mountShelf();
    enterShelf(fixture, 'pick_daytime');
    fixture.componentInstance['onShelfTiming']('from');
    fixture.componentInstance['onFromTime']('21:00');
    fixture.detectChanges();

    expect(draft.window()).toBeNull();
    expect(last()?.issue).toBe('Le point est fermé à 21:00 : choisissez une heure d’ouverture.');
  });

  it('« à partir de » se rejuge quand on change de point', () => {
    const { fixture, draft } = mountShelf();
    enterShelf(fixture, 'pick_all_day');
    fixture.componentInstance['onShelfTiming']('from');
    fixture.componentInstance['onFromTime']('21:00');
    fixture.componentInstance['onPickup']('pick_daytime');
    fixture.detectChanges();

    expect(draft.window()).toBeNull();
  });

  it('revient à une commande programmée pour demain, en gardant le point choisi', () => {
    const { fixture, draft } = mountShelf();
    enterShelf(fixture, 'pick_daytime');
    fixture.componentInstance['onMethod']('pickup');
    fixture.detectChanges();

    expect(draft.entry()).toBe('scheduled');
    expect(draft.requestedDate()).not.toBe(isoDayOf(new Date()));
    expect(draft.pickupId()).toBe('pick_daytime');
  });
});

describe('AcheminementCommande — commande sur stock, en livraison', () => {
  /** Échéances du matin et du soir : à 14 h, seule celle du soir est encore à venir. */
  const DEADLINES: DeliveryAddressView = {
    ...ADRESSE,
    specs: {
      ...ADRESSE.specs,
      windowMode: 'deadline',
      deadlines: { mode: 'everyday', times: ['11:00', '18:00'] },
    },
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  /** À 14 h, un jour ordinaire : l'heure du jour est le sujet de ces tests. */
  function atTwoPm(): void {
    const now = new Date();
    now.setHours(14, 0, 0, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
  }

  function mountDelivery(
    options: { audience?: CustomerAudience; sourceLabel?: string | null } = {},
  ): {
    fixture: ComponentFixture<AcheminementCommande>;
    draft: DraftStore;
    last: () => FulfillmentChoice | null;
  } {
    const draft = new DraftStore();
    const fixture = TestBed.createComponent(AcheminementCommande);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('pickups', [LABO]);
    fixture.componentRef.setInput('addresses', [DEADLINES]);
    fixture.componentRef.setInput('zones', [ZONE_92]);
    fixture.componentRef.setInput('deliveryAvailability', OPEN_TO_ALL);
    fixture.componentRef.setInput('audience', options.audience ?? 'b2b');
    fixture.componentRef.setInput('shelfOffered', true);
    fixture.componentRef.setInput('shelfSourceLabel', options.sourceLabel ?? null);
    let last: FulfillmentChoice | null = null;
    fixture.componentInstance.choiceChange.subscribe((choice) => (last = choice));
    fixture.detectChanges();
    fixture.componentInstance['onMethod']('shelf');
    fixture.componentInstance['onShelfMode']('delivery');
    fixture.detectChanges();
    return { fixture, draft, last: () => last };
  }

  it('propose retrait ou livraison une fois la commande sur stock choisie', () => {
    const { fixture } = mountDelivery();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-shelf-mode]')).not.toBeNull();
    expect(host.textContent).toContain('Livraison');
  });

  it('livre aujourd’hui, sur stock, depuis la vitrine du départ nommée', () => {
    atTwoPm();
    const { fixture, draft, last } = mountDelivery({ sourceLabel: 'Labo' });
    const host = fixture.nativeElement as HTMLElement;

    expect(draft.entry()).toBe('shelf');
    expect(draft.method()).toBe('delivery');
    expect(draft.requestedDate()).toBe(isoDayOf(new Date()));
    expect(host.querySelector('[data-shelf-source]')?.textContent).toContain(
      'Prise sur la vitrine de Labo',
    );
    expect(last()?.method).toBe('delivery');
  });

  it('dit la vitrine sans nom quand le départ n’est pas lu, sans en inventer un', () => {
    const { fixture } = mountDelivery({ sourceLabel: null });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-shelf-source]')?.textContent).toContain(
      'Prise sur la vitrine du point de départ des tournées',
    );
  });

  it('🔴 pour un pro, ne propose que les échéances de l’adresse encore à venir, sans autre heure', () => {
    atTwoPm();
    const { fixture, last } = mountDelivery();

    expect(fixture.componentInstance['deadlineOptions']().map((option) => option.value)).toEqual([
      '18:00',
    ]);
    fixture.componentInstance['onDeadline']('18:00');
    fixture.detectChanges();
    expect(last()).toMatchObject({ window: { start: null, end: '18:00' }, issue: null });
  });

  it('🔴 pour un pro, plus aucune échéance à venir retient la saisie et le dit', () => {
    const late = new Date();
    late.setHours(19, 0, 0, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(late);
    const { last } = mountDelivery();

    expect(last()?.window).toBeNull();
    expect(last()?.issue).toContain('Plus aucune heure à venir');
  });

  it('pour un particulier, une autre heure reste possible, mais pas une heure passée', () => {
    atTwoPm();
    const { fixture, last } = mountDelivery({ audience: 'b2c' });

    expect(fixture.componentInstance['deadlineOptions']().map((option) => option.value)).toEqual([
      '18:00',
      '__other__',
    ]);
    fixture.componentInstance['onDeadline']('__other__');
    fixture.componentInstance['onTypedDeadline']('13:00');
    fixture.detectChanges();
    expect(last()?.window).toBeNull();
    expect(last()?.issue).toContain('déjà passée');

    fixture.componentInstance['onTypedDeadline']('16:30');
    fixture.detectChanges();
    expect(last()).toMatchObject({ window: { start: null, end: '16:30' }, issue: null });
  });

  it('revenir au retrait garde la commande sur stock et efface l’heure de livraison', () => {
    atTwoPm();
    const { fixture, draft } = mountDelivery();
    fixture.componentInstance['onDeadline']('18:00');
    fixture.componentInstance['onShelfMode']('pickup');
    fixture.detectChanges();

    expect(draft.entry()).toBe('shelf');
    expect(draft.method()).toBe('pickup');
    expect(draft.window()).toBeNull();
    expect(draft.requestedDate()).toBe(isoDayOf(new Date()));
  });
});
