import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  CompanyStatus,
  CartAdjustment,
  CustomerOrderLineView,
  CustomerOrderView,
  AudiencePickupAddressView,
  ShopOperationView,
} from '@lfd/contracts';
import {
  audienceOf,
  pickupAnnouncementOf,
  DEFAULT_DELIVERY_AVAILABILITY,
  type DeliveryAvailabilityView,
} from '@lfd/contracts/shop-values';
import { PERSONAL_WORKSPACE } from '@lfd/contracts/workspace';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthFacade } from '../../auth/auth.facade';
import { ClientAudience } from '../client-audience.service';
import { ClientIdentity } from '../client-identity.service';
import { ClientWorkspace, type WorkspaceSwitching } from '../client-workspace.service';
import { ClientCart } from '../cart/client-cart.service';
import { ACCUEIL_PUBLIC_FR } from '../copy/screens/accueil-public.copy';
import { FR } from '../copy/fr';
import { ClientOrderHistory } from '../mes-commandes/client-order-history.service';
import { LIVE_PICKUP } from '../mes-commandes/order-view.fixture';
import { ServicePoints } from '../shop/pickup-points.store';
import { CartFulfillmentDays } from '../shop/cart-fulfillment-days.service';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { ShopPriceBasis } from '../shop/shop-price-basis.service';
import { ShopWarmup } from '../shop/warmup/shop-warmup';
import type { AudienceContactSettingsView } from '@lfd/contracts/shop-values';
import { ContactSettingsStore, NO_CONTACT_SETTINGS } from '../shop/contact-settings.store';
import type { StorefrontPageState } from '../shop/storefront/shop-storefront.store';
import { ShopStorefront } from '../shop/storefront/shop-storefront.store';
import { NOEL, storefrontObject } from '../shop/storefront/storefront.fixture';
import { AccueilPublic } from './accueil-public';
import { ShopCopyOverrides } from '../copy/shop-copy-overrides';

/**
 * **L'accueil public** — ce que voit un visiteur sans compte.
 *
 * Trois choses s'y jouent, et aucune ne se voit au typecheck : le drapeau « le
 * plus avantageux » ne doit se poser qu'UNE fois, la preuve de remise doit
 * DISPARAÎTRE faute de remise plutôt qu'annoncer un zéro, et l'écran ne doit
 * jamais dire « aucune maison » pendant qu'il charge.
 */

function point(
  over: Partial<Omit<AudiencePickupAddressView, 'discount'>> & {
    id: string;
    discount?: CartAdjustment | null;
  },
): AudiencePickupAddressView {
  const { discount = null, ...rest } = over;
  return {
    label: 'Le Labo',
    ligne1: 'route de la Balme',
    ligne2: '',
    codePostal: '73150',
    ville: "Val d'Isère",
    pays: 'France',
    // La remise servie à qui regarde — une seule (2026-10-31).
    discount:
      discount === null
        ? null
        : { adjustment: discount, scope: 'all_except', categories: [], products: [] },
    opening: { publicOpening: null, proPickup: null },
    gps: null,
    ...rest,
  };
}

/** Deux points à −10 % : le drapeau ne doit en marquer qu'un. */
const DIX = { mode: 'percent', bp: 1000 } as const;

class FakePoints {
  readonly pickups = signal<readonly AudiencePickupAddressView[]>([]);
  /** Aucun premier jour commandable : le choix gardé n'est pas le sujet (lot J4). */
  readonly firstOrderableDay = signal<string | null>(null);
  /**
   * Le réglage « Livraison » à son défaut, ouvert aux deux — ce que le vrai
   * dépôt rend tant que rien n'est lu. La porte du coursier le lit depuis
   * l'audit B5 (2026-10-07) ; ce qui la ferme s'éprouve dans `order-doors.spec.ts`.
   */
  readonly deliveryAvailability = signal(DEFAULT_DELIVERY_AVAILABILITY);
  /**
   * La liste a-t-elle été SERVIE pour qui regarde ? Faux par défaut : une
   * liste vide ne ferme alors pas le retrait (2026-10-16).
   */
  readonly pickupsKnown = signal(false);
  /** Le nombre de points est su (ou sa lecture a échoué) : vrai par défaut, les portes se peignent. */
  readonly pickupsSettled = signal(true);
  hydrate(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * 🔴 QUI REGARDE — et il se DÉCLARE, il ne se subit plus.
 *
 * Ces montages ne posaient ni la session ni l'espace : les vrais services
 * répondaient, et l'écran s'est mis à rendre la page d'un PRO le jour où
 * `/bienvenue` a appris à en servir une (2026-09-20). Trois tests qui
 * parlaient des maisons ont échoué sans qu'aucun ne parle de qui les regarde
 * — c'est le signe qu'ils reposaient sur un état non dit.
 */
type Regard = 'visiteur' | 'perso' | 'pro';

/** La bascule de la doublure du dernier montage — à poser à la main. */
let lastSwitching: WritableSignal<WorkspaceSwitching | null> = signal(null);

/** Le crédit du payeur servi au montage suivant ; aucun par défaut. */
let proCredit: readonly string[] = [];
/** Le payeur servi au montage suivant est-il un de nos restaurants ? */
let proInHouse = false;

function whoProviders(who: Regard, status?: CompanyStatus): readonly unknown[] {
  lastSwitching = signal<WorkspaceSwitching | null>(null);
  // Sans statut, la société n'en dit rien : les cas qui en dépendent le posent.
  const company =
    who === 'pro'
      ? {
          raisonSociale: 'Tommeuses SAS',
          status,
          grantedTerms: proCredit,
          directDebitBlocked: false,
          payerIsInHouse: proInHouse,
        }
      : null;
  // ⚠️ La doublure de l'espace porte TOUTE sa surface de lecture, pas seulement
  // ce que l'écran regarde : d'autres services du même arbre lisent `current`,
  // et une doublure partielle échoue à l'exécution, pas à la compilation.
  return [
    { provide: AuthFacade, useValue: { isAuthenticated: signal(who !== 'visiteur') } },
    {
      provide: ClientWorkspace,
      useValue: {
        current: signal(who === 'pro' ? 'c1' : null),
        company: signal(company),
        companyOf: (workspace: string | null) => (workspace === 'c1' ? company : null),
        reachableSiteOf: () => null,
        isPersonal: signal(who !== 'pro'),
        hasChoice: signal(who === 'pro'),
        options: signal([]),
        switching: lastSwitching,
      },
    },
    { provide: ClientIdentity, useValue: { firstName: signal(null) } },
    // L'assiette des prix des incontournables (`home-featured`) n'est pas le
    // sujet de l'accueil — et la vraie relirait le compte au réseau.
    { provide: ShopPriceBasis, useValue: { showsTtc: signal(who !== 'pro') } },
  ];
}

/**
 * Le panier et la vitrine, doublés ensemble : « refaire » les traverse tous les
 * deux, et c'est leur ACCORD qu'on éprouve — ce que la vitrine ne connaît plus
 * ne doit pas entrer dans le panier.
 *
 * `sold` est la liste des SKU encore au rayon ; tout le reste est retiré.
 */
/** Les opérations datées que le catalogue public sert au montage suivant. */
let servedOperations: readonly ShopOperationView[] = [];

class FakeShop {
  constructor(private readonly sold: readonly string[]) {}
  readonly items = signal<readonly { readonly sku: string }[]>([]);
  operationOf(): null {
    return null;
  }
  quantityOf(): number {
    return 0;
  }
  readonly operations = signal<readonly ShopOperationView[]>(servedOperations);
  readonly posed = new Map<string, number>();
  hydrate(): Promise<void> {
    return Promise.resolve();
  }
  itemOf(sku: string): { readonly sku: string } | null {
    return this.sold.includes(sku) ? { sku } : null;
  }
  clear(): void {
    this.posed.clear();
  }
  /** Hors visite pro : le geste passe. */
  admit(): 'applied' {
    return 'applied';
  }
  setQuantity(sku: string, quantity: number): void {
    this.posed.set(sku, quantity);
  }
}

/**
 * La dernière commande. Écrite depuis le fixture PARTAGÉ et non castée depuis
 * un objet partiel : un champ ajouté demain à `CustomerOrderView` doit faire
 * rougir le fixture, pas passer sous un `as`.
 */
function order(over: Partial<CustomerOrderView> = {}): CustomerOrderView {
  // 🔴 `placedAt` dit une INTENTION relative à maintenant. Une date du
  // calendrier ferait virer ce test au rouge tout seul le jour où elle sort de
  // la fenêtre d'une semaine — sans qu'une ligne de code ait bougé.
  return { ...LIVE_PICKUP, placedAt: new Date().toISOString(), ...over };
}

function line(productName: string, quantity: number, sku = productName): CustomerOrderLineView {
  return { ...LIVE_PICKUP.lines[0]!, sku, productName, quantity };
}

/**
 * La page `home` de la vitrine servie au montage suivant ; `null` : personne
 * ne l'a demandée. Doublée : l'accueil ne lit pas le réseau ici.
 */
let homeState: StorefrontPageState | null = null;

/** Le réglage de contact servi au montage suivant ; le défaut est vide. */
let contactSettings: AudienceContactSettingsView = NO_CONTACT_SETTINGS;

/** Le double des points du dernier montage, pour faire varier son état. */
let lastPoints = new FakePoints();

async function mount(
  points: readonly AudiencePickupAddressView[],
  who: Regard = 'visiteur',
  orders: readonly CustomerOrderView[] = [],
  sold: readonly string[] = [],
): Promise<ComponentFixture<AccueilPublic>> {
  const store = new FakePoints();
  store.pickups.set(points);
  lastPoints = store;
  const boutique = new FakeShop(sold);
  TestBed.configureTestingModule({
    imports: [AccueilPublic],
    providers: [
      provideRouter([]),
      { provide: ServicePoints, useValue: store },
      {
        provide: ClientAudience,
        // L'audience établie d'un pro (société active) : sa carte de contact est celle des pros.
        useValue: {
          shown: signal(who === 'pro' ? ('b2b' as const) : ('b2c' as const)),
          servedAsPro: signal(false),
        },
      },
      { provide: ClientOrderHistory, useValue: { orders: signal(orders) } },
      { provide: ShopCatalogue, useValue: boutique },
      // Les jours bornés par le panier ne sont pas le sujet de l'accueil.
      { provide: CartFulfillmentDays, useValue: {} },
      // L'avance sur la boutique n'est pas le sujet de l'accueil.
      { provide: ShopWarmup, useValue: { start: () => undefined } },
      { provide: ClientCart, useValue: boutique },
      // Le réglage de contact NE SE LIT PAS au réseau ici : sans double, la
      // suite lisait la carte réglée sur l'API de dev du poste (2026-10-09).
      {
        provide: ContactSettingsStore,
        useValue: { settings: signal(contactSettings), hydrate: () => Promise.resolve() },
      },
      {
        provide: ShopStorefront,
        useValue: {
          reader: signal('visiteur'),
          stateOf: (key: string) => (key === 'home' ? homeState : null),
          load: () => Promise.resolve(),
        },
      },
      ...whoProviders(who),
    ],
  });
  const fixture = TestBed.createComponent(AccueilPublic);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('AccueilPublic — ce que les maisons annoncent', () => {
  it('🔴 ne marque QU’UNE maison « le plus avantageux »', async () => {
    // Deux points à la même remise : deux drapeaux ne diraient plus rien.
    const fixture = await mount([
      point({ id: 'a', discount: DIX }),
      point({ id: 'b', label: 'Le Village', discount: DIX }),
    ]);

    const flagged = fixture.componentInstance['houses']().filter((house) => house.best);

    expect(flagged).toHaveLength(1);
  });

  it('dit son tarif à un point sans remise, jamais rien', async () => {
    const fixture = await mount([point({ id: 'a' })]);

    expect(fixture.componentInstance['houses']()[0]?.offer.label).not.toBe('');
    expect(fixture.componentInstance['houses']()[0]?.offer.hasOffer).toBe(false);
  });

  it('🔴 n’annonce AUCUNE remise quand il n’y en a pas', async () => {
    // « −0 % au retrait » serait une promesse vide écrite en gros.
    const fixture = await mount([point({ id: 'a' })]);

    expect(fixture.componentInstance['bestLabel']()).toBeNull();
  });

  it('annonce la meilleure remise quand il y en a une', async () => {
    const fixture = await mount([point({ id: 'a', discount: DIX })]);

    expect(fixture.componentInstance['bestLabel']()).toContain('10');
  });

  /**
   * Hugo, 2026-10-15 : la liste est filtrée AU SERVEUR par la clientèle (« c'est
   * devenu un choix business »). L'accueil montre les maisons servies, sans
   * refiltrer : deux règles finiraient par se contredire.
   */
  it('montre les maisons servies, sans les refiltrer par clientèle', async () => {
    const fixture = await mount([point({ id: 'a' }), point({ id: 'b', label: 'Le Labo' })]);

    const shown = fixture.componentInstance['houses']().map((house) => house.point.id);
    expect(shown).toEqual(['a', 'b']);
  });
});

describe('AccueilPublic — l’heure d’ouverture', () => {
  it('annonce la PLUS MATINALE des ouvertures publiques', async () => {
    const fixture = await mount([
      point({
        id: 'a',
        opening: { publicOpening: { start: '07:00', end: '19:00' }, proPickup: null },
      }),
      point({
        id: 'b',
        opening: { publicOpening: { start: '06:30', end: '19:00' }, proPickup: null },
      }),
    ]);

    expect(fixture.componentInstance['opensAt']()).toContain('6');
    expect(fixture.componentInstance['opensAt']()).toContain('30');
  });

  it('🔴 ne dit rien quand aucun point ne reçoit de public', async () => {
    // `publicOpening: null` = le point ne reçoit pas de public. Afficher une
    // heure prise ailleurs — le créneau PRO, par exemple — ferait venir un
    // visiteur devant une porte qui ne lui est pas ouverte.
    const fixture = await mount([
      point({
        id: 'a',
        opening: { publicOpening: null, proPickup: { start: '05:00', end: '06:00' } },
      }),
    ]);

    expect(fixture.componentInstance['opensAt']()).toBeNull();
  });
});

describe('AccueilPublic — ce qu’il refuse de dire', () => {
  it('🔴 ne dit pas « aucune maison » tant qu’il n’a pas lu', async () => {
    // Le magasin laisse ses listes vides pendant l'attente ET quand il n'y a
    // rien : sans le drapeau, l'écran affirmerait le second pendant le premier.
    const store = new FakePoints();
    TestBed.configureTestingModule({
      imports: [AccueilPublic],
      providers: [
        provideRouter([]),
        { provide: ServicePoints, useValue: store },
        {
          provide: ClientAudience,
          useValue: { shown: signal('b2c' as const), servedAsPro: signal(false) },
        },
        { provide: ClientOrderHistory, useValue: { orders: signal([]) } },
        { provide: ShopCatalogue, useValue: new FakeShop([]) },
        { provide: CartFulfillmentDays, useValue: {} },
        // L'avance sur la boutique n'est pas le sujet de l'accueil.
        { provide: ShopWarmup, useValue: { start: () => undefined } },
        { provide: ClientCart, useValue: new FakeShop([]) },
        ...whoProviders('visiteur'),
      ],
    });
    const fixture = TestBed.createComponent(AccueilPublic);
    fixture.detectChanges();

    expect(fixture.componentInstance['ready']()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Aucune maison');
  });

  /** Le rail des trois étapes est retiré (Hugo, 2026-10-27). */
  it('ne montre plus les trois étapes', async () => {
    const fixture = await mount([point({ id: 'a' })]);

    expect(fixture.nativeElement.querySelectorAll('.step')).toHaveLength(0);
  });

  it('🔴 ne dit pas « faites défiler » quand tout tient à l’écran', async () => {
    // Le rail ne déborde pas ici (aucune largeur en test) : annoncer le geste
    // demanderait quelque chose qui ne mène nulle part. Le compte des maisons,
    // lui, reste — c'est un fait, pas une consigne.
    const fixture = await mount([point({ id: 'a' }), point({ id: 'b', label: 'Le Village' })]);

    expect(fixture.componentInstance['railOverflows']()).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('.dot')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).not.toContain('faites défiler');
    expect(fixture.nativeElement.textContent).toContain('2 maisons');
  });
});

describe('AccueilPublic — les trois états', () => {
  const POINTS = [point({ id: 'a' }), point({ id: 'b', label: 'Le Village' })];

  it('accueille un VISITEUR par les trois verbes, et lui garde le bandeau', async () => {
    const fixture = await mount(POINTS, 'visiteur');

    expect(fixture.nativeElement.textContent).toContain('Bienvenue');
    expect(fixture.nativeElement.querySelector('.banner')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-service-doors')).toBeNull();
  });

  /**
   * 🔴 LE PERSO SUIT LE PARCOURS DU VISITEUR. Il n'a qu'un mode de service,
   * donc rien à arbitrer : seule son ACCROCHE le reconnaît.
   */
  it('reconnaît un PERSO sans rien changer d’autre', async () => {
    const fixture = await mount(POINTS, 'perso');

    expect(fixture.nativeElement.textContent).toContain('Nouvelle commande');
    expect(fixture.nativeElement.querySelector('.banner')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('app-service-doors')).toBeNull();
    expect(fixture.nativeElement.querySelector('.pro-pill')).toBeNull();
  });

  /**
   * 🔴 UN PRO EST QUELQU'UN QUI A UNE SOCIÉTÉ, VALIDÉE OU NON. La clientèle
   * reste `b2c` ici — le dossier n'est pas validé — et les deux portes
   * paraissent quand même : c'est exactement le cas que la règle du
   * 2026-09-20 a ouvert.
   */
  /**
   * 🔴 LA MENTION DE LA PORTE EST LA REMISE RÉELLE, et « jusqu'à » parce que
   * c'est un MAXIMUM : les maisons n'ont pas toutes la même. Elle vient de la
   * fonction que lisent aussi le rail et le panier — un second calcul serait
   * une seconde occasion d'annoncer un autre pourcentage.
   */
  it('annonce sur la porte la MEILLEURE remise de retrait', async () => {
    const fixture = await mount(
      [point({ id: 'a' }), point({ id: 'b', label: 'Le Village', discount: DIX })],
      'pro',
    );

    expect(
      fixture.nativeElement.querySelector('.door-pickup .door-note')?.textContent?.trim(),
    ).toBe('Jusqu’à −10 %');
  });

  /**
   * ⚠️ Sans remise déclarée, la mention DISPARAÎT — elle n'annonce pas
   * « jusqu'à −0 % ». C'est la règle des preuves de cet écran, et la porte n'y
   * échappe pas.
   */
  /** Une seule maison servie : la porte la nomme et mène à l'heure (Hugo, 2026-10-27). */
  /** Hugo, 2026-10-27 : « Retrait en boutique », « Je retire ma commande ». */
  it('une maison unique : la porte dit le retrait en boutique, sans maison à choisir', async () => {
    const fixture = await mount([point({ id: 'a', label: 'Le Labo' })], 'pro');

    const door = fixture.nativeElement.querySelector('.door-pickup') as HTMLElement;
    expect(door.textContent).toContain('Retrait en boutique');
    expect(door.textContent).toContain('ma commande');
    expect(door.textContent).toContain('À la date et l’heure de mon choix.');
    expect(door.querySelector('.door-cta')?.textContent?.trim()).toBe('Je commande');
  });

  /**
   * Régression : la porte peignait le texte général puis, la liste reçue, le
   * texte « une seule maison » — Hugo voyait son texte une seconde (2026-10-28).
   */
  it('ne peint pas les portes avant de savoir combien de points servent', async () => {
    const fixture = await mount([point({ id: 'a', label: 'Le Labo' })], 'pro');
    const store = lastPoints;

    store.pickupsSettled.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-service-doors')).toBeNull();

    store.pickupsSettled.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.door-pickup')?.textContent).toContain(
      'Retrait en boutique',
    );
  });

  /** « Je commande » sur les deux portes (Hugo, 2026-10-27). */
  it('dit « Je commande » sur les deux portes', async () => {
    const fixture = await mount(POINTS, 'pro');

    const ctas = Array.from(
      fixture.nativeElement.querySelectorAll('.door-cta') as NodeListOf<HTMLElement>,
    ).map((cta) => cta.textContent?.trim());
    expect(ctas).toEqual(['Je commande', 'Je commande']);
  });

  it('ne met AUCUNE mention sur la porte quand il n’y a pas de remise', async () => {
    const fixture = await mount(POINTS, 'pro');

    expect(fixture.nativeElement.querySelector('.door-pickup .door-note')).toBeNull();
  });

  it('donne ses deux portes à un PRO même non validé, à la place du bandeau', async () => {
    const fixture = await mount(POINTS, 'pro');

    expect(fixture.nativeElement.querySelector('app-service-doors')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.banner')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.pro-pill')).toHaveLength(3);
  });

  /**
   * Régression : la troisième pastille disait « Facturation hebdomadaire » à
   * tous les pros, crédit ou non, quel que soit leur rythme de facturation.
   */
  it('dit le règlement du payeur : au compte avec un crédit, à la commande sans', async () => {
    const pills = (fixture: ComponentFixture<AccueilPublic>): string[] =>
      Array.from(
        fixture.nativeElement.querySelectorAll('.pro-pill') as NodeListOf<HTMLElement>,
      ).map((pill) => pill.textContent?.trim() ?? '');

    proCredit = [];
    expect(pills(await mount(POINTS, 'pro')).at(-1)).toBe('Paiement à la commande');
    TestBed.resetTestingModule();
    proCredit = ['monthly'];
    expect(pills(await mount(POINTS, 'pro')).at(-1)).toBe('Paiement au compte');
    proCredit = [];
  });

  /**
   * Régression : un de nos restaurants voyait « Paiement à la commande »,
   * alors que ses commandes sont internes et ne se règlent pas.
   */
  it('dit « Commande interne » à un de nos restaurants, crédit ou non', async () => {
    proInHouse = true;
    const fixture = await mount(POINTS, 'pro');
    proInHouse = false;
    const shown = Array.from(
      fixture.nativeElement.querySelectorAll('.pro-pill') as NodeListOf<HTMLElement>,
    ).map((pill) => pill.textContent?.trim() ?? '');

    expect(shown.at(-1)).toBe('Commande interne');
    expect(shown).not.toContain('Paiement à la commande');
  });

  /**
   * 🔴 « ON RÉPOND » DANS LES TROIS ÉTATS (Hugo, 2026-09-20 : « on répond
   * toujours »), là où la maquette réservait la bande au pro. Le sur-titre ne
   * bouge pas — c'est un fait sur la maison — et c'est le TEXTE qui suppose une
   * question différente selon qui lit.
   *
   * Les trois assertions tiennent ensemble : une seule d'entre elles laisserait
   * passer une bande qui parle à tout le monde de la même chose, ce qui est
   * exactement ce qu'on ne veut pas.
   */
  /**
   * 🔴 PAS DE COMMANDE, PAS DE CARTE. La même carte existe sur
   * `/nouvelle-commande` avec ses articles écrits en dur : elle montre la
   * commande de personne, et propose de refaire ce qu'on n'a jamais commandé.
   */
  it('ne propose PAS de reprendre quand il n’y a rien à reprendre', async () => {
    const fixture = await mount(POINTS, 'perso');

    expect(fixture.nativeElement.querySelector('app-shop-shortcuts')).toBeNull();
  });

  it('dit la VRAIE dernière commande — ses articles et son lieu', async () => {
    const fixture = await mount(POINTS, 'perso', [
      order({ lines: [line('traditions', 2), line('croissants', 4)] }),
    ]);

    expect(fixture.nativeElement.querySelector('.sub')?.textContent?.trim()).toBe(
      '2 traditions, 4 croissants · retrait : Le Labo',
    );
  });

  /**
   * 🔴 Au-delà d'une semaine, AUCUN JOUR N'EST NOMMÉ : « comme mardi dernier »
   * pour une commande d'il y a trois semaines désigne un mardi que le client
   * n'a pas vécu. La fixture dit une intention relative, jamais une date.
   */
  it('ne nomme pas de jour pour une commande trop ancienne', async () => {
    const vieille = new Date(Date.now() - 20 * 86_400_000).toISOString();
    const fixture = await mount(POINTS, 'perso', [order({ placedAt: vieille })]);

    expect(fixture.nativeElement.querySelector('.title')?.textContent?.trim()).toBe(
      'Comme votre dernière commande ?',
    );
  });

  /**
   * 🔴 CE QUE LE RAYON NE VEND PLUS SE DIT, et l'écran NE PART PAS. Le panier
   * laisse tomber une référence inconnue sans un mot ; le manque se serait
   * découvert à la caisse.
   */
  it('refait le panier et retient l’écran quand un article a disparu', async () => {
    const fixture = await mount(
      POINTS,
      'perso',
      [order({ lines: [line('tradition', 2, 'TRAD'), line('éclair', 1, 'ECLAIR')] })],
      ['TRAD'],
    );

    await fixture.componentInstance['reorder']();
    fixture.detectChanges();

    expect(fixture.componentInstance['reorderGone']()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('ne sont plus au rayon');
  });

  it('ne reprend pas l’article offert, et ne le compte pas disparu', async () => {
    const fixture = await mount(
      POINTS,
      'perso',
      [order({ lines: [line('galettes', 2, 'GAL'), { ...line('cidres', 2, 'CID'), gift: true }] })],
      ['GAL', 'CID'],
    );
    expect(fixture.nativeElement.querySelector('.sub')?.textContent).not.toContain('cidres');
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const set = vi.spyOn(TestBed.inject(ClientCart), 'setQuantity');

    await fixture.componentInstance['reorder']();

    expect(set.mock.calls).toEqual([['GAL', 2]]);
    expect(fixture.componentInstance['reorderGone']()).toBe(0);
  });

  /**
   * 🔴 UN VISITEUR NE VOIT NI LA REPRISE NI LES SUIVIS (Hugo, 2026-09-20), même
   * quand le magasin porte encore les commandes du compte précédent.
   *
   * Le magasin est `providedIn: 'root'` et ne se vide pas à la déconnexion :
   * se fier à « la liste est vide » faisait lire « Comme jeudi dernier » sur la
   * commande de quelqu'un d'autre. La condition est la RECONNAISSANCE.
   *
   * La fixture pose donc exprès un historique NON vide sur un visiteur — c'est
   * le seul montage qui prouve quelque chose.
   */
  it('🔴 ne montre ni reprise ni suivis à un VISITEUR, même avec un historique en mémoire', async () => {
    const fixture = await mount(POINTS, 'visiteur', [order({ lines: [line('a', 1)] })]);

    expect(fixture.nativeElement.querySelector('app-shop-shortcuts')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-live-orders-well')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Comme');
  });

  it.each([
    ['visiteur', 'On répond au plus vite'],
    ['perso', 'On répond au plus vite'],
    ['pro', 'Nos équipes sont à votre écoute'],
  ] as const)('répond à un %s dans ses mots', async (who, fragment) => {
    const fixture = await mount(POINTS, who);
    const band = fixture.nativeElement.querySelector('app-contact-band');

    expect(band?.querySelector('.kicker')).toBeNull();
    expect(band?.querySelector('.title')?.textContent).toBe('Nous contacter');
    expect(band?.querySelector('.who')?.textContent).toContain(fragment);
  });

  it('prend le surtitre réglé — et n’en invente aucun quand il est vide', async () => {
    const text = (fr: string) => ({ fr, en: '', it: '' });
    contactSettings = {
      ...NO_CONTACT_SETTINGS,
      card: { ...NO_CONTACT_SETTINGS.card, kicker: text('Au Labo') },
    };
    const fixture = await mount(POINTS, 'visiteur');
    contactSettings = NO_CONTACT_SETTINGS;
    const band = fixture.nativeElement.querySelector('app-contact-band');

    expect(band?.querySelector('.kicker')?.textContent?.trim()).toBe('Au Labo');
    expect(band?.querySelector('.title')?.textContent).toBe('Nous contacter');
  });
});

/**
 * 🔴 LE PIED DE LA PORTE DU COURSIER (audit B5, 2026-10-07) : grisée, elle dit
 * que la maison ne la propose pas, sans promettre qui l'ouvre. Depuis le
 * 2026-11-05, une société en attente est pro : aucun dossier ne la ferme
 * plus, et l'attente de validation se dit par une information non bloquante.
 */
describe('AccueilPublic — ce que dit la porte du coursier quand elle attend', () => {
  const EN_ATTENTE = ACCUEIL_PUBLIC_FR.doors.companyPending;
  const PAS_PROPOSEE = ACCUEIL_PUBLIC_FR.doors.courierNotOffered.hint;
  const MAISONS = [point({ id: 'a' }), point({ id: 'b', label: 'Le Village' })];

  /**
   * L'accueil d'un client dont la société a ce statut (`null` : un visiteur,
   * sans société), devant ce réglage « Livraison ». Sa
   * clientèle suit `audienceOf`, comme le vrai `ClientAudience` : `b2b` pour
   * une société active, suspendue ou en attente (2026-11-05).
   */
  async function seenBy(
    status: CompanyStatus | null,
    availability: Partial<Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c'>> = {},
  ): Promise<ComponentFixture<AccueilPublic>> {
    const store = new FakePoints();
    store.pickups.set(MAISONS);
    store.deliveryAvailability.set({ ...DEFAULT_DELIVERY_AVAILABILITY, ...availability });
    const boutique = new FakeShop([]);
    TestBed.configureTestingModule({
      imports: [AccueilPublic],
      providers: [
        provideRouter([]),
        { provide: ServicePoints, useValue: store },
        {
          provide: ClientAudience,
          useValue: {
            shown: signal(audienceOf(status)),
            servedAsPro: signal(pickupAnnouncementOf(status) !== 'b2c'),
          },
        },
        { provide: ClientOrderHistory, useValue: { orders: signal([]) } },
        { provide: ShopCatalogue, useValue: boutique },
        { provide: CartFulfillmentDays, useValue: {} },
        // L'avance sur la boutique n'est pas le sujet de l'accueil.
        { provide: ShopWarmup, useValue: { start: () => undefined } },
        { provide: ClientCart, useValue: boutique },
        ...(status === null ? whoProviders('visiteur') : whoProviders('pro', status)),
      ],
    });
    const fixture = TestBed.createComponent(AccueilPublic);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  function courier(fixture: ComponentFixture<AccueilPublic>): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('.door-courier');
  }

  /**
   * 2026-11-05 : une société en attente est pro (`audienceOf`) — la livraison
   * des pros lui est ouverte, fermée ou non aux particuliers. Elle lisait
   * « dossier en cours de validation » quand le réglage fermait les particuliers.
   */
  it('🔴 ouvre la livraison des pros à une société EN ATTENTE, le réglage fermé aux particuliers', async () => {
    const porte = courier(await seenBy('pending', { openToB2c: false }));

    expect(porte?.disabled).toBe(false);
  });

  it('🔴 dit à une société EN ATTENTE que le paiement sur compte attend la validation, sans fermer la porte', async () => {
    const fixture = await seenBy('pending');
    const host: HTMLElement = fixture.nativeElement;

    expect(courier(fixture)?.disabled).toBe(false);
    expect(host.querySelector('fold-callout[variant="info"]')?.textContent?.trim()).toBe(
      EN_ATTENTE,
    );
  });

  /**
   * Lot d (2026-11-05) : l'écran lisait la société de l'espace COURANT, qui vaut
   * la cible dès le départ d'une bascule — il annonçait l'attente de validation
   * de la société d'arrivée pendant qu'il montrait encore le perso.
   */
  it('pendant une bascule depuis le perso, n’annonce l’attente qu’à l’acceptation', async () => {
    const fixture = await seenBy('pending');
    const host: HTMLElement = fixture.nativeElement;

    lastSwitching.set({ from: PERSONAL_WORKSPACE, to: 'c1' });
    fixture.detectChanges();
    expect(host.textContent).not.toContain(EN_ATTENTE);

    lastSwitching.set(null);
    fixture.detectChanges();
    expect(host.textContent).toContain(EN_ATTENTE);
  });

  it('ne dit rien de la validation à une société ACTIVE', async () => {
    const host: HTMLElement = (await seenBy('active')).nativeElement;

    expect(host.textContent).not.toContain(EN_ATTENTE);
  });

  /** Régression (audit B5, 2026-10-07) : un pro validé lisait « dossier en cours de validation ». */
  it('🔴 dit « pas proposée » à un pro ACTIF quand le réglage ferme la livraison aux pros', async () => {
    const porte = courier(await seenBy('active', { openToB2b: false }));

    expect(porte?.disabled).toBe(true);
    expect(porte?.querySelector('.door-wait')?.textContent?.trim()).toBe(PAS_PROPOSEE);
    expect(porte?.querySelector('.door-tag')?.textContent?.trim()).toBe(
      ACCUEIL_PUBLIC_FR.doors.courierNotOffered.tag,
    );
  });

  /** Le réglage qui ferme les pros ferme aussi la société en attente — sans parler de dossier. */
  it('dit « pas proposée » à une société en attente quand le réglage ferme les pros', async () => {
    const porte = courier(await seenBy('pending', { openToB2b: false, openToB2c: false }));

    expect(porte?.querySelector('.door-wait')?.textContent?.trim()).toBe(PAS_PROPOSEE);
  });

  /**
   * Un visiteur n'a pas de porte du coursier sur cet écran — un compte sans
   * société garde le bandeau. La phrase est éprouvée quand même, sur ce que
   * l'écran passerait à la porte : le jour où elle lui sera montrée, elle ne
   * lui parlera pas d'un dossier qu'il n'a pas.
   */
  it('dit « pas proposée » à qui n’a pas de société, le réglage fermé aux particuliers', async () => {
    const fixture = await seenBy(null, { openToB2c: false });

    expect(courier(fixture)).toBeNull();
    expect(fixture.componentInstance['courierDoor']().pending?.hint).toBe(PAS_PROPOSEE);
  });
});

describe('AccueilPublic — « En ce moment », les vraies opérations datées', () => {
  afterEach(() => {
    servedOperations = [];
  });

  it('sans opération, le bloc n’existe pas', async () => {
    servedOperations = [];
    const host: HTMLElement = (await mount([])).nativeElement;

    expect(host.querySelector('app-current-events')).toBeNull();
  });

  it('montre l’opération servie par le catalogue, et non plus une simulation', async () => {
    const day = 86_400_000;
    const at = (offset: number): string => new Date(Date.now() + offset * day).toISOString();
    servedOperations = [
      {
        key: 'noel',
        name: { fr: 'Noël au fournil' },
        lede: null,
        image: null,
        state: 'open',
        orderFrom: at(-2),
        orderUntil: at(5),
        pickupFrom: at(8).slice(0, 10),
        pickupUntil: at(9).slice(0, 10),
        skus: [],
      },
    ];
    const host: HTMLElement = (await mount([])).nativeElement;

    expect(host.querySelector('app-current-events .title')?.textContent).toContain(
      'Noël au fournil',
    );
    expect(host.textContent).not.toContain('Pâques prend');
  });
});

describe('AccueilPublic — la vitrine de l’Accueil (L6)', () => {
  afterEach(() => {
    homeState = null;
  });

  const banner = storefrontObject({
    id: 'b-1',
    shape: 'banner',
    mediaSide: 'full',
    contents: [{ ...NOEL, operationKey: null }],
  });

  it('un accueil vide n’affiche rien — ni grille, ni « aucun article »', async () => {
    homeState = { status: 'ready', page: { rows: 6, objects: [], pickupDoorImage: null } };
    const fixture = await mount([point({ id: 'a' })]);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-home-storefront')).not.toBeNull();
    expect(root.querySelector('app-shelf-grid')).toBeNull();
  });

  it('une vitrine illisible n’affiche rien non plus', async () => {
    homeState = { status: 'failed' };
    const fixture = await mount([point({ id: 'a' })]);
    expect((fixture.nativeElement as HTMLElement).querySelector('app-shelf-grid')).toBeNull();
  });

  it('pose la bannière de l’Accueil, en forme 21/9', async () => {
    homeState = { status: 'ready', page: { rows: 2, objects: [banner], pickupDoorImage: null } };
    const fixture = await mount([point({ id: 'a' })]);
    const card = (fixture.nativeElement as HTMLElement).querySelector('app-info-card');
    expect(card?.classList).toContain('shape-banner');
    expect(card?.classList).toContain('side-full');
  });

  it('la porte prend la photo choisie, redimensionnée, avec son texte alternatif', async () => {
    homeState = {
      status: 'ready',
      page: {
        rows: 6,
        objects: [],
        pickupDoorImage: { url: 'https://media.test/porte.jpg', alt: { fr: 'Le comptoir' } },
      },
    };
    const fixture = await mount([point({ id: 'a' })]);
    const root = fixture.nativeElement as HTMLElement;
    const page = root.querySelector<HTMLElement>('.page');
    expect(page?.style.getPropertyValue('--lfc-photo-door')).toContain(
      'https://media.test/cdn-cgi/image/width=1800',
    );
    const photo = root.querySelector('.banner-photo');
    expect(photo?.getAttribute('role')).toBe('img');
    expect(photo?.getAttribute('aria-label')).toBe('Le comptoir');
  });

  it('recadre la photo de la porte sur son point focal (L10)', async () => {
    const door = { url: 'https://media.test/porte.jpg', alt: null, focal: { x: 0.3, y: 0.7 } };
    homeState = { status: 'ready', page: { rows: 6, objects: [], pickupDoorImage: door } };
    const fixture = await mount([point({ id: 'a' })]);
    const page = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.page');
    expect(page?.style.getPropertyValue('--lfc-photo-door-at')).toBe('30% 70%');
  });

  it('la carte livraison prend la photo de la porte livraison, recadrée sur son point', async () => {
    homeState = {
      status: 'ready',
      page: {
        rows: 6,
        objects: [],
        pickupDoorImage: { url: 'https://media.test/porte.jpg', alt: null },
        deliveryDoorImage: {
          url: 'https://media.test/coursier.jpg',
          alt: null,
          focal: { x: 0.2, y: 0.9 },
        },
      },
    };
    const fixture = await mount([point({ id: 'a' })]);
    const page = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.page');
    expect(page?.style.getPropertyValue('--lfc-photo-courier')).toContain('coursier.jpg');
    expect(page?.style.getPropertyValue('--lfc-photo-courier-at')).toBe('20% 90%');
    expect(page?.style.getPropertyValue('--lfc-photo-door')).toContain('porte.jpg');
  });

  it('sans porte livraison, l’écran ne pose rien : la carte reprend la photo du retrait', async () => {
    homeState = {
      status: 'ready',
      page: {
        rows: 6,
        objects: [],
        pickupDoorImage: { url: 'https://media.test/porte.jpg', alt: null },
        deliveryDoorImage: null,
      },
    };
    const fixture = await mount([point({ id: 'a' })]);
    const page = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.page');
    expect(page?.style.getPropertyValue('--lfc-photo-courier')).toBe('');
    expect(page?.style.getPropertyValue('--lfc-photo-courier-at')).toBe('');
  });

  it('sans photo choisie, la porte garde le fond de la palette — aucune URL tierce', async () => {
    homeState = { status: 'ready', page: { rows: 6, objects: [], pickupDoorImage: null } };
    const fixture = await mount([point({ id: 'a' })]);
    const root = fixture.nativeElement as HTMLElement;
    expect(
      root.querySelector<HTMLElement>('.page')?.style.getPropertyValue('--lfc-photo-door'),
    ).toBe('');
    expect(root.querySelector('.banner-photo')?.getAttribute('aria-hidden')).toBe('true');
  });

  /** Lot T4 des textes : un remplacement reçu redessine l'écran, sans rechargement. */
  it('se redessine quand un remplacement de son texte arrive', async () => {
    const fixture = await mount([point({ id: 'a' })]);
    TestBed.inject(ShopCopyOverrides).receive('fr', {
      'accueilPublic.lede': 'Choisissez, on prépare.',
    });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.screen-lede')?.textContent).toBe(
      'Choisissez, on prépare.',
    );
  });
});

/**
 * 2026-10-16 : plus de site par défaut — le serveur peut servir une liste
 * VIDE à une clientèle. Le retrait ne lui est alors pas proposé ; sans
 * livraison non plus, l'accueil le dit au lieu d'un parcours qui mène au refus.
 */
describe('AccueilPublic — quand le retrait n’est pas proposé', () => {
  const EMPTY = ACCUEIL_PUBLIC_FR.empty;

  async function unserved(
    who: Regard,
    availability: Partial<Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c'>> = {},
  ): Promise<ComponentFixture<AccueilPublic>> {
    const store = new FakePoints();
    store.pickupsKnown.set(true);
    store.deliveryAvailability.set({ ...DEFAULT_DELIVERY_AVAILABILITY, ...availability });
    const boutique = new FakeShop([]);
    TestBed.configureTestingModule({
      imports: [AccueilPublic],
      providers: [
        provideRouter([]),
        { provide: ServicePoints, useValue: store },
        {
          provide: ClientAudience,
          useValue: {
            shown: signal(who === 'pro' ? ('b2b' as const) : ('b2c' as const)),
            servedAsPro: signal(who === 'pro'),
          },
        },
        { provide: ClientOrderHistory, useValue: { orders: signal([]) } },
        { provide: ShopCatalogue, useValue: boutique },
        { provide: CartFulfillmentDays, useValue: {} },
        // L'avance sur la boutique n'est pas le sujet de l'accueil.
        { provide: ShopWarmup, useValue: { start: () => undefined } },
        { provide: ClientCart, useValue: boutique },
        ...(who === 'pro' ? whoProviders('pro', 'active') : whoProviders(who)),
      ],
    });
    const fixture = TestBed.createComponent(AccueilPublic);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const text = (fixture: ComponentFixture<AccueilPublic>): string =>
    (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('🔴 mène un visiteur au coursier quand seul le retrait est fermé', async () => {
    const fixture = await unserved('visiteur');

    expect(text(fixture)).toContain(EMPTY.deliverySubtitle);
    expect(text(fixture)).toContain(EMPTY.deliveryCta);
    expect(text(fixture)).not.toContain(EMPTY.noServiceTitle);
  });

  it('🔴 dit à un visiteur qu’on ne peut pas le servir, sans retrait ni livraison', async () => {
    const fixture = await unserved('visiteur', { openToB2c: false });

    expect(text(fixture)).toContain(EMPTY.noServiceTitle);
    expect(text(fixture)).toContain(EMPTY.noServiceSubtitle);
    expect(text(fixture)).not.toContain(EMPTY.deliveryCta);
  });

  it('🔴 retire la porte du retrait d’un pro, et garde celle du coursier', async () => {
    const fixture = await unserved('pro');
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.door-pickup')).toBeNull();
    expect(host.querySelector('.door-courier')).not.toBeNull();
    expect(host.querySelector('fold-callout')).toBeNull();
  });

  it('🔴 dit à un pro qu’on ne peut pas le servir, sans retrait ni livraison', async () => {
    const fixture = await unserved('pro', { openToB2b: false });

    expect(text(fixture)).toContain(FR.shop.noService);
  });

  it('garde le texte d’hier tant que la liste vide n’est pas une réponse', async () => {
    const fixture = await mount([]);

    expect(text(fixture)).toContain(EMPTY.subtitle);
  });
});
