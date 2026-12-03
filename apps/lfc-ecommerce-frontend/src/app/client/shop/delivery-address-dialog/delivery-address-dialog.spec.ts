import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { instantToLocal } from '@lfd/contracts';
import type {
  AudienceDeliveryZoneView,
  DeliveryAddressView,
  DeliveryDayWindowsView,
  DeliverySpecs,
  Weekday,
} from '@lfd/contracts';
import { FoldPanelRef } from 'fold-ng';
import { type Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { ClientAddresses } from '../../client-addresses.service';
import { ClientCompany } from '../../client-company.service';
import type { ServiceChoice } from '../../order-context.store';
import { ServicePoints, zoneFeeLabel } from '../pickup-points.store';
import { DeliveryDayWindowsGateway } from '../delivery-day-windows.gateway';
import { CHANGE_DAY } from '../slot-picker-dialog/slot-picker-dialog';
import { weekdayOfIsoDate } from '../delivery-window';
import { DeliveryAddressDialog } from './delivery-address-dialog';
import { ShopCopyOverrides } from '../../copy/shop-copy-overrides';

/** Le jour du panneau — relatif à maintenant, jamais un jour du calendrier. */
const DAY = instantToLocal(new Date()).day;

/** Une zone à 6,90 € — un MONTANT, la forme la plus simple à assurer. */
const ZONE: AudienceDeliveryZoneView = {
  id: 'z1',
  label: 'Val d’Isère',
  postalPrefixes: ['73150'],
  fee: { mode: 'amount', cents: 690 },
  audience: 'b2c',
  freeDeliveryThresholdCents: null,
};

function address(over: Partial<DeliveryAddressView> & { id: string }): DeliveryAddressView {
  return {
    label: 'Chalet',
    ligne1: '12 chemin des Barmettes',
    ligne2: '',
    codePostal: '73150',
    ville: "Val d'Isère",
    pays: 'France',
    isDefault: false,
    specs: {
      note: '',
      slotList: { mode: 'everyday', slots: [] },
      deliveryContact: null,
      gps: null,
      signatureRequired: null,
    },
    ...over,
  } as DeliveryAddressView;
}

/** Un carnet qui déclare un créneau tous les jours : le serveur le lira. */
const SLOTTED: DeliverySpecs = {
  note: '',
  slotList: { mode: 'everyday', slots: [{ start: '09:00', end: '11:00' }] },
  deliveryContact: null,
  gps: null,
  signatureRequired: null,
};

/** Une adresse en échéance, qui en inscrit deux tous les jours. */
const TWO_DEADLINES: DeliverySpecs = {
  ...SLOTTED,
  windowMode: 'deadline',
  deadlines: { mode: 'everyday', times: ['06:00', '11:00'] },
};

/** La zone de toute adresse existante : elle laisse les heures au carnet. */
const COMMERCIAL: DeliveryDayWindowsView = { zoneId: 'z1', source: 'commercial' };

/**
 * Les heures de zone, en mémoire : la même réponse pour toute question, rendue
 * tout de suite, et la trace des questions (`code@jour`).
 */
class FixedDayWindows {
  readonly asked: string[] = [];

  constructor(private readonly answer: DeliveryDayWindowsView) {}

  read(postalCode: string, day: string): Observable<DeliveryDayWindowsView> {
    this.asked.push(`${postalCode}@${day}`);
    return of(this.answer);
  }
}

/** Le payeur servi au montage suivant est-il un de nos restaurants ? */
let inHousePayer = false;

function boot(
  book: readonly DeliveryAddressView[],
  currentId: string | null = null,
  windowMode: 'slot' | 'deadline' = 'slot',
  allowFreeEntry = false,
  day: string = DAY,
  dayWindows: FixedDayWindows = new FixedDayWindows(COMMERCIAL),
) {
  const closed: (ServiceChoice | typeof CHANGE_DAY | undefined)[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DeliveryAddressDialog],
    providers: [
      { provide: ClientAddresses, useValue: { deliveries: signal(book) } },
      {
        provide: ClientCompany,
        useValue: { company: signal(inHousePayer ? { payerIsInHouse: true } : null) },
      },
      {
        provide: ServicePoints,
        useValue: {
          hydrate: (): Promise<void> => Promise.resolve(),
          // Une seule zone servie : tout ce qui n'est pas en 73150 est dehors.
          zoneFor: (code: string): AudienceDeliveryZoneView | null =>
            code === '73150' ? ZONE : null,
          nextDayFor: (): string | null => '2026-09-21',
          lastDay: signal<string | null>(null),
          deliveryAvailability: signal({ openToB2b: true, openToB2c: true, windowMode }),
        },
      },
      { provide: DeliveryDayWindowsGateway, useValue: dayWindows },
      {
        provide: FoldPanelRef,
        useValue: { close: (v: ServiceChoice | typeof CHANGE_DAY | undefined) => closed.push(v) },
      },
    ],
  });
  const fixture = TestBed.createComponent(DeliveryAddressDialog);
  fixture.componentRef.setInput('data', { currentId, allowFreeEntry, day });
  fixture.detectChanges();
  return { fixture, closed };
}

const rows = (fixture: ComponentFixture<DeliveryAddressDialog>): readonly HTMLElement[] => [
  ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.entry'),
];

const cta = (fixture: ComponentFixture<DeliveryAddressDialog>): HTMLButtonElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector('.cta');

describe('DeliveryAddressDialog', () => {
  it('coche l’adresse par défaut quand le carnet arrive', () => {
    const { fixture } = boot([address({ id: 'a' }), address({ id: 'b', isDefault: true })]);

    expect(rows(fixture)[1]?.getAttribute('aria-checked')).toBe('true');
    expect(rows(fixture)[0]?.getAttribute('aria-checked')).toBe('false');
  });

  /**
   * L'action PORTE le montant : on sait ce qu'on paie avant d'avoir composé le
   * panier. Les frais viennent de la ZONE, jamais du contenu.
   */
  /**
   * Défaut de production (2026-11-05, doc `frais-et-livraison-offerte.md`) :
   * la rangée disait « 0 € », l'ancien frais de zone. Elle dit le frais que
   * `ServicePoints` a lu pour la clientèle montrée — celui que le devis facture.
   */
  it('la rangée dit le frais servi pour la clientèle, par le gabarit partagé', () => {
    const { fixture } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

    expect(rows(fixture)[0]?.textContent).toContain(zoneFeeLabel(ZONE.fee));
    expect(rows(fixture)[0]?.textContent).toContain('6,90');
  });

  /**
   * Régression : un de nos restaurants lisait « Frais · 5,00 € » sur son
   * adresse, alors que sa commande interne ne porte aucun montant.
   */
  it('ne cite aucun frais à un de nos restaurants', () => {
    inHousePayer = true;
    const { fixture } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);
    inHousePayer = false;

    expect(rows(fixture)[0]?.textContent).not.toContain(zoneFeeLabel(ZONE.fee));
  });

  /** L'action dit le geste, sans montant (Hugo, 2026-10-27). */
  it('l’action dit « Composer mon panier », sans le tarif', () => {
    const { fixture } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

    expect(cta(fixture)?.textContent).toContain('Composer mon panier');
    expect(cta(fixture)?.textContent).not.toContain('6,90');
  });

  /**
   * 🔴 HORS ZONE : la rangée reste LISIBLE et dit pourquoi, mais ne se retient
   * pas. Le refus précède l'effort — il n'attend pas le clic sur l'action.
   */
  it('refuse une adresse hors zone, et le dit', () => {
    const { fixture, closed } = boot([address({ id: 'a', codePostal: '75002' })]);

    rows(fixture)[0]?.click();
    fixture.detectChanges();

    expect(rows(fixture)[0]?.textContent).toContain('Hors zone');
    expect(cta(fixture)?.disabled).toBe(true);
    expect(closed).toEqual([]);
  });

  /**
   * 🔴 Hugo, 2026-10-14 : « pas de commande sans créneau ». Le SEUL créneau du
   * carnet partait à `null` (« le serveur le reprend ») sans que le client ait
   * rien choisi ; il se choisit maintenant dans la liste, et c'est lui qui part.
   */
  it('n’envoie rien tant que le seul créneau du carnet n’est pas choisi', () => {
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

    expect(cta(fixture)?.disabled).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-book-slot]')).not.toBeNull();
    fixture.componentInstance['slotPick'].set('09:00-11:00');
    fixture.detectChanges();
    cta(fixture)?.click();

    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({
      mode: 'delivery',
      window: { start: '09:00', end: '11:00' },
      codePostal: '73150',
      date: DAY,
      // L'identité du carnet part avec le choix (2026-09-29).
      deliveryAddressId: 'a',
    });
  });

  /**
   * ⚠️ La fenêtre du carnet se MONTRE quand elle est globale, et seulement
   * alors : un carnet peut en déclarer une par jour, et la journée de livraison
   * ne se choisit pas ici — en nommer une reviendrait à tirer un jour au sort.
   */
  it('montre la fenêtre du carnet quand elle vaut tous les jours', () => {
    const { fixture } = boot([
      address({
        id: 'a',
        isDefault: true,
        specs: {
          note: '',
          slotList: { mode: 'everyday', slots: [{ start: '09:00', end: '11:00' }] },
          deliveryContact: null,
          gps: null,
          signatureRequired: null,
        },
      } as Partial<DeliveryAddressView> & { id: string }),
    ]);

    expect(rows(fixture)[0]?.textContent).toContain('9');
  });

  it('ne montre AUCUNE fenêtre quand le carnet n’en déclare pas', () => {
    const { fixture } = boot([address({ id: 'a', isDefault: true })]);

    expect(rows(fixture)[0]?.querySelector('.window')).toBeNull();
  });

  /** Carnet vide : on dit où il se remplit, on n'ouvre pas un formulaire. */
  it('dit où les adresses se règlent quand le carnet est vide', () => {
    const { fixture } = boot([]);

    expect(rows(fixture)).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Mon compte');
    expect(cta(fixture)?.disabled).toBe(true);
  });

  /**
   * CA1b (2026-10-03) : une livraison ne part plus sans heure. Depuis le
   * 2026-10-12, une adresse du carnet sans créneau inscrit ce jour-là ne fait
   * plus TAPER d'heure : seules les heures inscrites sont valides.
   */
  it('🔴 sans créneau inscrit au carnet, ne demande aucune heure tapée et ne part pas', () => {
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true })]);

    cta(fixture)?.click();

    const host = fixture.nativeElement as HTMLElement;
    expect(cta(fixture)?.disabled).toBe(true);
    expect(host.querySelector('[data-slot-start]')).toBeNull();
    expect(host.querySelector('[data-slot-end]')).toBeNull();
    expect(host.textContent).toContain('Aucune heure de livraison n’est inscrite');
    expect(host.textContent).toContain('« Mon compte »');
    expect(closed).toEqual([]);
  });

  it('🔴 un créneau tapé à la main ne part pas depuis le carnet', () => {
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true })]);
    fixture.componentInstance['slotStart'].set('07:00');
    fixture.componentInstance['slotEnd'].set('08:00');
    fixture.detectChanges();

    cta(fixture)?.click();

    expect(cta(fixture)?.disabled).toBe(true);
    expect(closed).toEqual([]);
  });

  it('en saisie libre (visiteur sans carnet), envoie le créneau tapé', () => {
    const { fixture, closed } = boot([], null, 'slot', true);
    fixture.componentInstance['ligne1'].set('3 rue du Lac');
    fixture.componentInstance['codePostal'].set('73150');
    fixture.componentInstance['ville'].set("Val d'Isère");
    fixture.componentInstance['slotStart'].set('07:00');
    fixture.componentInstance['slotEnd'].set('08:00');
    fixture.detectChanges();

    cta(fixture)?.click();

    expect(closed[0]).toMatchObject({ window: { start: '07:00', end: '08:00' } });
  });

  /** CA3b : plusieurs créneaux au carnet — la commande en porte un, choisi. */
  it('🔴 plusieurs créneaux au carnet : on en choisit un, et c’est lui qui part', () => {
    const specs: DeliverySpecs = {
      ...SLOTTED,
      slotList: {
        mode: 'everyday',
        slots: [
          { start: '07:00', end: '08:00' },
          { start: '18:00', end: '19:00' },
        ],
      },
    };
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs })]);
    expect(cta(fixture)?.disabled).toBe(true);

    fixture.componentInstance['slotPick'].set('18:00-19:00');
    fixture.detectChanges();
    cta(fixture)?.click();

    expect(closed[0]).toMatchObject({ window: { start: '18:00', end: '19:00' } });
  });

  /** CA3 : en échéance, on choisit une heure limite, et aucun début ne part. */
  it('🔴 en échéance, envoie l’heure choisie SANS début', () => {
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs: TWO_DEADLINES })]);
    expect(cta(fixture)?.disabled).toBe(true);

    fixture.componentInstance['deadlinePick'].set('06:00');
    fixture.detectChanges();
    cta(fixture)?.click();

    expect(closed[0]).toMatchObject({ window: { start: null, end: '06:00' } });
  });

  /** Décision Hugo du 2026-10-12 : plus d'« autre heure », seules les échéances inscrites. */
  it('🔴 en échéance, ne propose QUE les échéances inscrites de l’adresse', () => {
    const { fixture } = boot([address({ id: 'a', isDefault: true, specs: TWO_DEADLINES })]);

    const values = fixture.componentInstance['deadlineOptions']().map((option) => option.value);
    expect(values).toEqual(['06:00', '11:00']);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-deadline-typed]')).toBeNull();
    expect(host.textContent).not.toContain('Une autre heure');
  });

  it('🔴 en échéance sans échéance inscrite ce jour-là : ni liste, ni heure tapée, et le dit', () => {
    const { fixture, closed } = boot([address({ id: 'a', isDefault: true })], null, 'deadline');

    cta(fixture)?.click();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-deadline]')).toBeNull();
    expect(host.querySelector('[data-deadline-typed]')).toBeNull();
    expect(host.textContent).toContain('Aucune heure de livraison n’est inscrite');
    expect(cta(fixture)?.disabled).toBe(true);
    expect(closed).toEqual([]);
  });

  it('en saisie libre (visiteur sans carnet), en échéance, envoie l’heure tapée', () => {
    const { fixture, closed } = boot([], null, 'deadline', true);
    fixture.componentInstance['ligne1'].set('3 rue du Lac');
    fixture.componentInstance['codePostal'].set('73150');
    fixture.componentInstance['ville'].set("Val d'Isère");
    fixture.componentInstance['typedDeadline'].set('05:30');
    fixture.detectChanges();

    cta(fixture)?.click();

    expect(closed[0]).toMatchObject({ window: { start: null, end: '05:30' } });
  });

  /** Lot T4 des textes : un remplacement reçu redessine l'écran, sans rechargement. */
  it('se redessine quand un remplacement de son texte arrive', () => {
    const { fixture } = boot([]);
    TestBed.inject(ShopCopyOverrides).receive('fr', { 'deliveryAddress.title': 'Livrer où ?' });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.screen')?.textContent).toBe(
      'Livrer où ?',
    );
  });

  describe('le jour de livraison — un fait, choisi au panneau du jour', () => {
    const host = (fixture: ComponentFixture<DeliveryAddressDialog>): HTMLElement =>
      fixture.nativeElement as HTMLElement;

    /** Hugo, 2026-10-27 : « le jour se choisit à un seul endroit ». */
    it('affiche le jour reçu, et c’est lui qui part avec la commande', () => {
      const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

      expect(host(fixture).querySelector('[data-delivery-day] .day-value')?.textContent).toContain(
        'Aujourd’hui',
      );
      fixture.componentInstance['slotPick'].set('09:00-11:00');
      fixture.detectChanges();
      cta(fixture)?.click();

      expect(closed[0]).toMatchObject({ date: DAY });
    });

    it('« Je change de date » ferme sur CHANGE_DAY', () => {
      const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

      host(fixture).querySelector<HTMLButtonElement>('.change-day')?.click();

      expect(closed).toEqual([CHANGE_DAY]);
    });

    /**
     * 🔴 Régression (Hugo, 2026-10-27) : la liste de journées glissait en
     * silence vers une journée où l'adresse avait une heure inscrite. Le jour
     * reçu reste le jour, et le refus le dit.
     */
    it('🔴 sans heure inscrite CE jour-là, montre le refus et ne change pas de jour', () => {
      // Une échéance inscrite tous les jours SAUF celui du panneau.
      const weekday = weekdayOfIsoDate(DAY);
      const at = (day: Weekday): string[] | null => (day === weekday ? null : ['06:00']);
      const specs: DeliverySpecs = {
        ...SLOTTED,
        windowMode: 'deadline',
        deadlines: {
          mode: 'perDay',
          byDay: {
            mon: at('mon'),
            tue: at('tue'),
            wed: at('wed'),
            thu: at('thu'),
            fri: at('fri'),
            sat: at('sat'),
            sun: at('sun'),
          },
        },
      };
      const { fixture, closed } = boot([address({ id: 'a', isDefault: true, specs })]);

      expect(host(fixture).textContent).toContain('Aucune heure de livraison n’est inscrite');
      expect(host(fixture).querySelector('[data-deadline]')).toBeNull();
      expect(fixture.componentInstance['date']()).toBe(DAY);
      expect(cta(fixture)?.disabled).toBe(true);
      cta(fixture)?.click();
      expect(closed).toEqual([]);
    });
  });

  /**
   * Lot Z3 (`plan-fenetres-par-zone.md`) : en zone générée, la passation
   * refuse toute heure hors de la grille, pour le pro comme pour le
   * particulier. L'écran ne propose donc QUE la grille servie, liste fermée.
   */
  describe('zone qui génère ses heures', () => {
    const GRID: DeliveryDayWindowsView = {
      zoneId: 'z1',
      source: 'generated',
      slots: [
        { start: '06:00', end: '07:00' },
        { start: '07:00', end: '08:00' },
      ],
      deadlines: ['06:00', '07:00', '08:00'],
    };
    const EMPTY_DAY: DeliveryDayWindowsView = {
      zoneId: 'z1',
      source: 'generated',
      slots: [],
      deadlines: [],
    };
    const host = (fixture: ComponentFixture<DeliveryAddressDialog>): HTMLElement =>
      fixture.nativeElement as HTMLElement;

    it('au carnet, la grille remplace les échéances de l’adresse, et c’est elle qui part', () => {
      const windows = new FixedDayWindows(GRID);
      const { fixture, closed } = boot(
        [address({ id: 'a', isDefault: true, specs: TWO_DEADLINES })],
        null,
        'slot',
        false,
        DAY,
        windows,
      );

      expect(windows.asked).toEqual([`73150@${DAY}`]);
      const values = fixture.componentInstance['deadlineOptions']().map((option) => option.value);
      expect(values).toEqual(['06:00', '07:00', '08:00']);
      // L'échéance inscrite sur l'adresse n'est plus proposée, ni acceptée.
      fixture.componentInstance['deadlinePick'].set('11:00');
      fixture.detectChanges();
      expect(cta(fixture)?.disabled).toBe(true);

      fixture.componentInstance['deadlinePick'].set('08:00');
      fixture.detectChanges();
      cta(fixture)?.click();
      expect(closed[0]).toMatchObject({ window: { start: null, end: '08:00' } });
    });

    it('en saisie libre, le particulier choisit un créneau de la grille — plus d’heure tapée', () => {
      const windows = new FixedDayWindows(GRID);
      const { fixture, closed } = boot([], null, 'slot', true, DAY, windows);
      fixture.componentInstance['ligne1'].set('3 rue du Lac');
      fixture.componentInstance['codePostal'].set('73150');
      fixture.componentInstance['ville'].set("Val d'Isère");
      fixture.detectChanges();

      expect(windows.asked).toEqual([`73150@${DAY}`]);
      expect(host(fixture).querySelector('[data-book-slot]')).not.toBeNull();
      expect(host(fixture).querySelector('[data-slot-start]')).toBeNull();
      // Un créneau tapé ne part pas : seule la liste compte.
      fixture.componentInstance['slotStart'].set('07:15');
      fixture.componentInstance['slotEnd'].set('08:15');
      fixture.detectChanges();
      expect(cta(fixture)?.disabled).toBe(true);

      fixture.componentInstance['slotPick'].set('07:00-08:00');
      fixture.detectChanges();
      cta(fixture)?.click();
      expect(closed[0]).toMatchObject({ window: { start: '07:00', end: '08:00' } });
    });

    it('en saisie libre et en échéance, une liste au lieu de l’heure tapée', () => {
      const { fixture } = boot([], null, 'deadline', true, DAY, new FixedDayWindows(GRID));
      fixture.componentInstance['ligne1'].set('3 rue du Lac');
      fixture.componentInstance['codePostal'].set('73150');
      fixture.componentInstance['ville'].set("Val d'Isère");
      fixture.detectChanges();

      expect(host(fixture).querySelector('[data-deadline]')).not.toBeNull();
      expect(host(fixture).querySelector('[data-deadline-typed]')).toBeNull();
    });

    it('sans heure générée ce jour-là : rien à choisir, et le dit', () => {
      const { fixture, closed } = boot(
        [address({ id: 'a', isDefault: true, specs: TWO_DEADLINES })],
        null,
        'deadline',
        false,
        DAY,
        new FixedDayWindows(EMPTY_DAY),
      );

      expect(host(fixture).querySelector('[data-deadline]')).toBeNull();
      expect(host(fixture).textContent).toContain('Nous ne livrons pas cette adresse ce jour-là');
      cta(fixture)?.click();
      expect(closed).toEqual([]);
    });

    it('la rangée tait la fenêtre du commercial que la zone remplace', () => {
      const { fixture } = boot(
        [address({ id: 'a', isDefault: true, specs: SLOTTED })],
        null,
        'slot',
        false,
        DAY,
        new FixedDayWindows(GRID),
      );

      expect(rows(fixture)[0]?.querySelector('.window')).toBeNull();
    });

    it('hors zone générée, la rangée garde la fenêtre du commercial', () => {
      const { fixture } = boot([address({ id: 'a', isDefault: true, specs: SLOTTED })]);

      expect(rows(fixture)[0]?.querySelector('.window')).not.toBeNull();
    });

    it('lit la zone de chaque code postal du carnet une seule fois', () => {
      const windows = new FixedDayWindows(COMMERCIAL);
      boot(
        [
          address({ id: 'a', isDefault: true, specs: SLOTTED }),
          address({ id: 'b', isDefault: false, specs: SLOTTED }),
        ],
        null,
        'slot',
        false,
        DAY,
        windows,
      );

      expect(windows.asked).toEqual([`73150@${DAY}`]);
    });

    it('n’interroge pas la zone tant que le code postal tapé est incomplet', () => {
      const windows = new FixedDayWindows(GRID);
      const { fixture } = boot([], null, 'slot', true, DAY, windows);
      fixture.componentInstance['codePostal'].set('731');
      fixture.detectChanges();

      expect(windows.asked).toEqual([]);
    });
  });
});
