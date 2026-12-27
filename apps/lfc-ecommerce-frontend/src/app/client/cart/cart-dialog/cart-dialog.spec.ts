import { computed, signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AuthFacade } from '../../../auth/auth.facade';
import { ClientCart } from '../client-cart.service';
import { provideWorkspace, workspaceDouble } from '../../client-workspace.fixture';
import { OrderContextStore, type ServiceChoice } from '../../order-context.store';
import { FR } from '../../copy/fr';
import { ClientCompany } from '../../client-company.service';
import { ClientOrders } from '../../client-orders.service';
import { OrderDoors } from '../../shop/order-doors';
import { OrderAdmissionStore } from '../../shop/order-admission.store';
import { OrderOpeningStore } from '../../shop/order-opening.store';
import { ClientLocale } from '../../client-locale.service';
import { COMMAND_TERMS_EN } from '../../copy/screens/command-terms.copy';
import { hydrateWith, TEST_CATALOGUE } from '../../shop/shop-catalogue.fixture';
import { ShopCatalogue } from '../../shop/shop-catalogue.store';
import { FoldPanelRef } from 'fold-ng';

import { PieceRequest } from '../../shop/piece-request.service';
import { ServiceDayNotice } from '../../shop/service-day-notice';
import { GuestIdentityForm } from '../guest-identity-form/guest-identity-form';
import { SalesTermsConsent } from '../sales-terms-consent.service';
import { ShopQuote, type QuoteStatus } from '../shop-quote.service';
import type { ShopQuoteView } from '@lfd/contracts';
import { ClientBudgetCommitment } from '../budget-commitment.service';
import { ClientSeparateInvoice } from '../separate-invoice.service';
import { CartDialog } from './cart-dialog';

const AU_LABO: ServiceChoice = {
  mode: 'pickup',
  place: 'Le Labo',
  at: 'au Labo',
  address: 'Route de la Balme, Val d’Isère',
  pickupAddressId: 'pick_labo',
  slot: '7 h – 8 h',
  window: { start: '07:00', end: '08:00' },
  date: '2026-09-07',
};

const A_LA_FOLIE: ServiceChoice = {
  mode: 'delivery',
  place: 'La Folie Douce',
  at: 'à La Folie Douce',
  address: 'Sommet du téléphérique de La Daille, 73150',
  codePostal: '73150',
  deliveryAddress: {
    label: '',
    ligne1: 'Sommet du téléphérique de La Daille',
    ligne2: '',
    codePostal: '73150',
    ville: 'Val d’Isère',
    pays: 'FR',
  },
  deliveryAddressId: null,
  slot: 'avant 7 h 30',
  window: { start: '06:00', end: '07:30' },
  date: '2026-09-07',
};

/**
 * Les trois états d'Auth0 que cet écran distingue — et il DOIT les distinguer.
 *
 * ⚠️ `accessToken$` en fait partie sans que l'écran l'appelle : composer le
 * panier réveille le devis (`ShopQuote`), qui demande un jeton. Un doublé qui
 * ne le porte pas laisse une exception remonter hors du test — les cas passent
 * quand même, et vitest prévient alors que ses verts ne valent plus rien.
 */
const auth0 = (isLoading: boolean, isAuthenticated: boolean) => ({
  isLoading: () => isLoading,
  isAuthenticated: () => isAuthenticated,
  accessToken$: () => of('jeton-de-test'),
});

const VISITEUR = auth0(false, false);
const EN_COURS = auth0(true, false);
const RECONNU = auth0(false, true);

interface Monde {
  readonly auth?: unknown;
  /** Les termes ACCORDÉS à la société — vide = aucune société, ou aucun crédit. */
  readonly granted?: readonly string[];
  /** La comptabilité a suspendu le prélèvement (`directDebitBlocked`). */
  readonly blocked?: boolean;
  /** Le statut de la société ; absent = champ non servi. */
  readonly status?: 'pending' | 'active' | 'suspended';
  /** Le verdict du serveur (`accountSettlement`) ; absent = serveur ancien. */
  readonly settlement?: 'granted' | 'blocked' | 'none';
  /** Le payeur est un organisme public (`payerIsPublic`). */
  readonly publicPayer?: boolean;
  /** Le payeur est un de nos restaurants (`payerIsInHouse`). */
  readonly inHousePayer?: boolean;
  readonly service?: ServiceChoice | null;
  readonly panier?: boolean;
  /** Le réglage « Ouverture de la boutique » ; absent = pas encore lu (ouvert). */
  readonly opening?: { readonly ordersOpenToB2b: boolean; readonly ordersOpenToB2c: boolean };
  /** Ni retrait ni coursier proposés à qui regarde (2026-10-16) ; absent = servi. */
  readonly unservable?: boolean;
  /** Une exemption couvre qui regarde, boutique fermée (2026-10-26) ; absent = non. */
  readonly exempted?: boolean;
  /** Des CGV publiées pour cette clientèle (la case paraît) ; absent = aucune. */
  readonly cgv?: boolean;
  /** Le serveur vient de refuser des CGV périmées (409). */
  readonly cgvOutdated?: boolean;
  /** Le jour retenu n'est plus possible — l'heure limite est passée (2026-10-26). */
  readonly dayGone?: boolean;
  /** Ce qui manque au bon de commande d'un organisme public (plan clients publics, § 6 quater). */
  readonly commitmentGap?: 'number' | 'serviceCode' | null;
  /** La société peut demander une facture à part ; absent = non. */
  readonly separate?: boolean;
}

/**
 * La case des CGV, doublée : publiée ou non, cochée ou non. Sa logique propre
 * (version cochée, relecture au 409) est éprouvée dans
 * `sales-terms-consent.service.spec.ts`.
 */
function consentDouble(published: boolean, outdated: boolean) {
  const checked = signal(false);
  const asked = signal(published);
  return {
    asked,
    checked,
    outdated: signal(outdated),
    blocking: computed(() => asked() && !checked()),
    pageQuery: signal({ pour: 'particulier' }),
    load: (): void => undefined,
    check: (on: boolean): void => {
      checked.set(on);
    },
  };
}

/** La facture à part, doublée : sa logique propre a sa suite. */
function separateDouble(accepted: boolean) {
  const chosen = signal(false);
  return {
    accepted: signal(accepted),
    chosen,
    ensure: (): void => undefined,
    choose: (on: boolean): void => {
      chosen.set(on);
    },
  } satisfies Pick<ClientSeparateInvoice, 'accepted' | 'chosen' | 'ensure' | 'choose'>;
}

/** Les adresses d'invité que l'écran a soumises à la question de l'exemption. */
let adresses: (string | null)[] = [];

/** Le mode de règlement passé à `place()` — `null` = « le serveur décide ». */
let regle: (string | null)[] = [];

/** Les identités d'invité passées à `placeAsGuest()`. */
let invites: unknown[] = [];

/** Le refus de passation que `ClientOrders` garde pour le panier — `''` = sans message sûr. */
const refus = signal<string | null>(null);
/** Ce refus dit-il qu'un article est hors de l'opération vendue seule ? */
const horsOperation = signal(false);

/** La commande déjà en vol que `ClientOrders` garde pour le panier (lot A5). */
const enVol = signal<string | null>(null);

/**
 * Où en est le devis — doublé : le vrai part au réseau et resterait `loading`
 * pour toujours derrière `provideHttpClientTesting`, ce qui griserait le
 * bouton dans chaque cas (plan total vu, T3). `ready` par défaut.
 */
const cotation = signal<QuoteStatus>('ready');

const DEVIS: ShopQuoteView = {
  lines: [],
  subtotalHtCents: 0,
  discountCents: 0,
  discountAdjustment: null,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  deliveryVatMode: 'standard',
  vat: [],
  pretaxCents: 0,
  totalCents: 4230,
};

function quoteDouble() {
  return {
    totals: signal(DEVIS),
    status: cotation,
    removedLines: signal([]),
    endedDiscounts: signal([]),
    signInOffer: signal(null),
    refusal: signal(null),
    pendingSkus: signal<ReadonlySet<string>>(new Set()),
    loyaltyPointsToEarn: signal(null),
    voucherTotalEffectCents: signal(0),
    voucherRemainderCents: signal<number | null>(null),
    refresh: (): void => undefined,
  };
}

/** Ce que l'écran a demandé aux portes, où il est allé, et s'il s'est fermé. */
let ouvertes: string[] = [];
let visitees: string[] = [];
let fermetures: boolean[] = [];

function boot({
  auth = VISITEUR,
  service = AU_LABO,
  panier = true,
  granted = [],
  blocked = false,
  status,
  settlement,
  publicPayer = false,
  inHousePayer = false,
  opening,
  unservable = false,
  exempted = false,
  cgv = false,
  cgvOutdated = false,
  dayGone = false,
  commitmentGap = null,
  separate = false,
}: Monde = {}): ComponentFixture<CartDialog> {
  localStorage.clear();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CartDialog],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      provideWorkspace(workspaceDouble()),
      { provide: AuthFacade, useValue: auth },
      { provide: ShopQuote, useValue: quoteDouble() },
      // La saisie du bon de commande est éprouvée dans
      // `budget-commitment.service.spec.ts` ; ici, ce que le panier en fait.
      {
        provide: ClientBudgetCommitment,
        useValue: {
          requirements: signal(null),
          failed: signal(false),
          standing: signal(null),
          onQuote: signal(false),
          number: signal(''),
          serviceCode: signal(''),
          gap: signal(commitmentGap),
          ensure: (): void => undefined,
          setNumber: (): void => undefined,
          setServiceCode: (): void => undefined,
        },
      },
      { provide: ClientSeparateInvoice, useValue: separateDouble(separate) },
      { provide: SalesTermsConsent, useValue: consentDouble(cgv, cgvOutdated) },
      {
        provide: OrderAdmissionStore,
        useValue: {
          admitted: signal(exempted),
          guestTyped: (email: string | null): void => {
            adresses.push(email);
          },
        },
      },
      // Le panier est un DIALOGUE : sa référence de panneau existe toujours
      // quand il est monté, et `close()` est ce qu'il appelle pour partir.
      {
        provide: FoldPanelRef,
        useValue: {
          close: (): void => {
            fermetures.push(true);
          },
        },
      },
      {
        provide: ClientCompany,
        useValue: {
          company: signal(
            granted.length === 0 && !publicPayer && !inHousePayer
              ? null
              : {
                  grantedTerms: granted,
                  directDebitBlocked: blocked,
                  ...(status === undefined ? {} : { status }),
                  ...(settlement === undefined ? {} : { accountSettlement: settlement }),
                  payerIsPublic: publicPayer,
                  payerIsInHouse: inHousePayer,
                },
          ),
        },
      },
      {
        provide: ClientOrders,
        useValue: {
          refusal: refus,
          refusedOutsideOperation: horsOperation,
          inFlight: enVol,
          totalChange: signal(null),
          dismissTotalChange: (): void => undefined,
          place: (settlement: string | null = null): Promise<null> => {
            regle.push(settlement);
            // `null` : on observe CE QUI EST DEMANDÉ, pas la suite — une
            // commande passée ferait naviguer et quitterait le sujet.
            return Promise.resolve(null);
          },
          placeAsGuest: (buyer: unknown): Promise<null> => {
            invites.push(buyer);
            return Promise.resolve(null);
          },
        },
      },
      // La décision du jour est éprouvée dans `service-day-notice.rules.spec.ts` ;
      // ici, seulement ce que le panier en fait.
      {
        provide: ServiceDayNotice,
        useValue: {
          message: signal(dayGone ? 'Trop tard pour lundi.' : null),
          dayUnavailable: signal(dayGone),
          offersChange: signal(dayGone),
        },
      },
      // Les portes sont des DIALOGUES : on n'en monte pas le contenu ici, on
      // observe que l'écran les ouvre — et qu'il ne va nulle part pour ça.
      {
        provide: OrderDoors,
        useValue: {
          serviceOffered: signal(!unservable),
          pickupOpen: signal(!unservable),
          deliveryOpen: signal(!unservable),
          choose: (): Promise<boolean> => {
            ouvertes.push('choose');
            return Promise.resolve(false);
          },
          pickup: (): Promise<boolean> => {
            ouvertes.push('pickup');
            return Promise.resolve(false);
          },
          delivery: (): Promise<boolean> => {
            ouvertes.push('delivery');
            return Promise.resolve(false);
          },
          switchMode: (): Promise<boolean> => {
            ouvertes.push('switchMode');
            return Promise.resolve(false);
          },
          modify: (): Promise<boolean> => {
            ouvertes.push('modify');
            return Promise.resolve(false);
          },
        },
      },
    ],
  });
  ouvertes = [];
  visitees = [];
  fermetures = [];
  regle = [];
  invites = [];
  adresses = [];
  refus.set(null);
  horsOperation.set(false);
  enVol.set(null);
  cotation.set('ready');
  hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
  TestBed.inject(OrderContextStore).choice.set(service);
  const cart = TestBed.inject(ClientCart);
  cart.clear();
  if (panier) {
    cart.add('VIE-001');
  }
  const router = TestBed.inject(Router);
  router.navigate = (commands): Promise<boolean> => {
    visitees.push(Array.isArray(commands) ? commands.join('/') : String(commands));
    return Promise.resolve(true);
  };
  if (opening !== undefined) {
    TestBed.inject(OrderOpeningStore).receive(opening);
  }
  const fixture = TestBed.createComponent(CartDialog);
  fixture.detectChanges();
  return fixture;
}

const el = (fixture: ComponentFixture<CartDialog>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const invite = (fixture: ComponentFixture<CartDialog>): Element | null =>
  el(fixture).querySelector('.who');

const bouton = (fixture: ComponentFixture<CartDialog>): HTMLButtonElement | null =>
  el(fixture).querySelector('.pay');

/** La ligne sous le bouton : ce qui manque, sinon comment on règle. */
const note = (fixture: ComponentFixture<CartDialog>): HTMLElement | null =>
  el(fixture).querySelector('[role="status"].hint');

describe('le panier demande qui commande', () => {
  /**
   * Régression : `place()` rendait `null` en silence pour un visiteur, et
   * `proceed()` commentait « le refus a déjà été dit ». Il ne l'était pas — le
   * clic ne produisait RIEN. L'écran devait le dire ; il ne le disait pas.
   */
  it('retient le règlement et s’explique, devant un visiteur', async () => {
    const fixture = boot({ auth: VISITEUR });

    expect(invite(fixture)).not.toBeNull();
    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payBlockedIdentity);
    expect(bouton(fixture)?.getAttribute('aria-describedby')).toBe(note(fixture)?.id);

    bouton(fixture)?.click();
    await fixture.whenStable();

    expect(invites).toEqual([]);
  });

  /**
   * RGAA 11.10 (lot A3) : le bouton grisé ne disait pas ce qui manquait, et un
   * clic ne montrait rien. Le clic montre désormais l'erreur de chaque champ,
   * et porte le focus sur le premier.
   */
  it('au clic sur une saisie incomplète, dit l’erreur de chaque champ et va au premier', async () => {
    const fixture = boot({ auth: VISITEUR });

    expect(bouton(fixture)?.disabled).toBe(false);
    bouton(fixture)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();

    const form = el(fixture).querySelector('app-guest-identity-form');
    const fautifs = [...(form?.querySelectorAll('input[aria-invalid="true"]') ?? [])];
    expect(fautifs).toHaveLength(4);
    expect(form?.textContent).toContain(FR.cart.guestFirstNameMissing);
    expect(document.activeElement).toBe(fautifs[0]);
  });

  /**
   * Hugo, 2026-10-11 : « qui passe cette commande » ouvre le panier, la saisie
   * d'invité y est OUVERTE d'office, et « Me connecter » la remplace par la
   * connexion, dans la même carte.
   */
  it('ouvre le panier sur « qui », l’invité choisi d’office et sa saisie dépliée', () => {
    const fixture = boot({ auth: VISITEUR });
    const doors = [...el(fixture).querySelectorAll('.who-door-block')].map((block) => [
      block.querySelector('.who-kicker')?.textContent?.trim(),
      block.querySelector('.who-door')?.textContent?.trim(),
      block.querySelector('.who-door')?.getAttribute('aria-pressed'),
    ]);

    expect(el(fixture).querySelector('.page > *')?.classList).toContain('who');
    expect(doors).toEqual([
      ['Je commande pour la première fois', 'Commander en tant qu’invité', 'true'],
      ["J'ai déjà un compte", 'Me connecter', 'false'],
    ]);
    expect(el(fixture).querySelector('app-guest-identity-form')).not.toBeNull();
  });

  it('l’interrupteur bascule la carte entre la saisie et la connexion', () => {
    const fixture = boot({ auth: VISITEUR });
    const door = (index: number): HTMLButtonElement | undefined =>
      [...el(fixture).querySelectorAll<HTMLButtonElement>('.who-door')][index];

    door(1)?.click();
    fixture.detectChanges();

    expect(el(fixture).querySelector('app-guest-identity-form')).toBeNull();
    expect(el(fixture).querySelector('app-sign-in-choices')).not.toBeNull();
    expect(door(1)?.getAttribute('aria-pressed')).toBe('true');
    expect(bouton(fixture)?.disabled).toBe(true);
    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payBlockedSignIn);

    door(0)?.click();
    fixture.detectChanges();

    expect(el(fixture).querySelector('app-guest-identity-form')).not.toBeNull();
    expect(el(fixture).querySelector('app-sign-in-choices')).toBeNull();
  });

  it('règle en invité dès que la saisie est complète', async () => {
    const fixture = boot({ auth: VISITEUR });
    const buyer = { firstName: 'Jean', email: 'jean@exemple.fr', phone: '0612345678' };

    fixture.debugElement
      .query((node) => node.name === 'app-guest-identity-form')
      .triggerEventHandler('identityChange', buyer);
    fixture.detectChanges();
    expect(bouton(fixture)?.disabled).toBe(false);

    bouton(fixture)?.click();
    await fixture.whenStable();

    expect(invites).toEqual([buyer]);
    expect(regle).toEqual([]);
  });

  /**
   * 🔴 **Le cas qui justifie `isLoading()`.** Le SDK Auth0 résout la session au
   * premier chargement, et `isAuthenticated` vaut `false` pendant ce temps-là
   * pour quelqu'un de connecté. Sans cette distinction, un abonné verrait
   * l'invite apparaître puis disparaître — sur l'écran où il s'apprête à payer.
   */
  it('ne demande rien pendant que la session se résout', () => {
    const fixture = boot({ auth: EN_COURS });

    expect(invite(fixture)).toBeNull();
    expect(bouton(fixture)?.disabled).toBe(false);
  });

  it('ne demande rien à qui est déjà reconnu', () => {
    const fixture = boot({ auth: RECONNU });

    expect(invite(fixture)).toBeNull();
    expect(bouton(fixture)?.disabled).toBe(false);
  });

  /**
   * On ne réclame pas une identité à quelqu'un qui n'a rien à acheter : le
   * bouton nomme alors le rayon, et il doit rester cliquable.
   */
  it('ne demande rien devant un panier vide', () => {
    const fixture = boot({ auth: VISITEUR, panier: false });

    expect(invite(fixture)).toBeNull();
    expect(bouton(fixture)?.disabled).toBe(false);
  });

  /** Sans lieu ni heure, la question suivante est « où », pas « qui ». */
  it('laisse passer la question du lieu avant celle de l’identité', () => {
    const fixture = boot({ auth: VISITEUR, service: null });

    expect(invite(fixture)).toBeNull();
    expect(bouton(fixture)?.disabled).toBe(false);
  });
});

/**
 * 🔴 LE PANIER NE QUITTE PLUS L'ÉCRAN POUR DEMANDER OÙ (2026-09-21, Hugo :
 * « le panier devient un dialog comme le reste »).
 *
 * Les trois gestes partaient sur `/nouvelle-commande`, et « Modifier » devait
 * emporter un paramètre de retour pour revenir — la preuve que le détour
 * n'avait pas lieu d'être. Un panier composé qu'on quitte pour répondre à une
 * question est un panier qu'on risque de perdre de vue.
 */
describe('le panier pose la question du lieu SUR PLACE', () => {
  const clic = (fixture: ComponentFixture<CartDialog>, selector: string): void => {
    el(fixture).querySelector<HTMLButtonElement>(selector)?.click();
  };

  /** O6 (2026-10-13) : rien de choisi, c'est « retrait ou coursier ? » qui s'ouvre. */
  it('🔴 pose « retrait ou coursier ? » sans naviguer, quand aucun mode n’est pris', () => {
    const fixture = boot({ auth: RECONNU, service: null });

    clic(fixture, '.ask');

    expect(ouvertes).toEqual(['choose']);
    expect(visitees).toEqual([]);
  });

  /** Comment on règle se dit selon le cas (Hugo, 2026-10-27). */
  it('dit le paiement d’une livraison, et non le QR au comptoir', () => {
    const fixture = boot({ auth: RECONNU, service: A_LA_FOLIE, cgv: true });
    TestBed.inject(SalesTermsConsent).check(true);
    fixture.detectChanges();

    expect(el(fixture).querySelector('.pay-hint')?.textContent?.trim()).toBe(
      FR.cart.payHintDelivery,
    );
  });

  /** L'autre chemin, en lien discret sous la carte (Hugo, 2026-10-27). */
  it('propose la livraison depuis un retrait, et l’ouvre sans naviguer', () => {
    const fixture = boot({ auth: RECONNU, service: AU_LABO });

    expect(el(fixture).querySelector('.other-way')?.textContent?.trim()).toBe(
      FR.cart.otherDelivery,
    );
    clic(fixture, '.other-way');

    // L'autre mode, le jour gardé (2026-10-27) : la porte nommée, pas `delivery()`.
    expect(ouvertes).toEqual(['switchMode']);
    expect(visitees).toEqual([]);
  });

  it('🔴 « Modifier » demande ce qu’on change, sans naviguer', () => {
    const fixture = boot({ auth: RECONNU, service: AU_LABO });

    clic(fixture, '.change');

    expect(ouvertes).toEqual(['modify']);
    expect(visitees).toEqual([]);
  });

  /**
   * ⚠️ Et une porte refermée sans choisir ne mène NULLE PART. Le règlement
   * exige le mode : sans lui, partir vers le paiement facturerait un panier
   * sans destination.
   */
  it('🔴 ne règle rien quand la porte se referme sans choix', async () => {
    const fixture = boot({ auth: RECONNU, service: null });

    clic(fixture, '.pay');
    await Promise.resolve();

    expect(ouvertes).toEqual(['choose']);
    expect(visitees).toEqual([]);
  });
});

/**
 * 🔴 **« AU COMPTE » SE DÉCIDE AU PANIER** (Hugo, 2026-09-21 : « la seule chose
 * qui ressemble c'est ajouter au compte, ou paiement direct pour les pros »).
 *
 * Le panier appelait `place()` sans argument : le serveur tranchait seul — au
 * compte si les termes sont accordés, carte sinon. Un pro au mensuel n'avait
 * donc jamais le choix, alors que le contrat dit que payer comptant « est un
 * droit, pas une exception ».
 */
describe('le panier demande COMMENT régler, à qui a le choix', () => {
  const clic = (fixture: ComponentFixture<CartDialog>, label: string): void => {
    const found = Array.from(el(fixture).querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      (b.textContent ?? '').includes(label),
    );
    if (!found) {
      throw new Error(`Aucun bouton « ${label} » à l'écran.`);
    }
    found.click();
  };

  it('🔴 ne propose RIEN à un particulier : il n’a pas de compte à débiter', () => {
    const fixture = boot({ auth: RECONNU });

    expect(el(fixture).textContent).not.toContain(FR.cart.settleAccount);
  });

  /**
   * ⚠️ Les termes ACCORDÉS, pas le terme souhaité. Le contrat distingue les
   * deux, et confondre une demande avec un droit acquis proposerait un
   * règlement que le serveur refuse par `TermsNotGrantedError`.
   */
  it('🔴 ne le propose pas non plus à une société SANS crédit accordé', () => {
    const fixture = boot({ auth: RECONNU, granted: [] });

    expect(el(fixture).textContent).not.toContain(FR.cart.settleAccount);
  });

  it('🔴 propose les DEUX à une société au mensuel', () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'] });

    expect(el(fixture).textContent).toContain(FR.cart.settleAccount);
    expect(el(fixture).textContent).toContain(FR.cart.settleCard);
  });

  /**
   * Le crédit reste accordé quand la comptabilité suspend le prélèvement : lire
   * `grantedTerms` seul proposerait « au compte », que le serveur refuse.
   */
  it('🔴 ne propose plus « au compte » quand le prélèvement est SUSPENDU', async () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'], blocked: true });

    expect(el(fixture).textContent).not.toContain(FR.cart.settleAccount);
    expect(el(fixture).textContent).not.toContain(FR.cart.settleTitle);

    // Le seul bouton restant ne demande pas le compte : le serveur tranche.
    el(fixture).querySelector<HTMLButtonElement>('button.pay')?.click();
    await Promise.resolve();
    expect(regle).not.toContain('account');
  });

  /** Le site attend sa validation : le serveur dit `none` malgré le mensuel. */
  it('🔴 site en attente : pas « au compte », le message de validation, la carte reste', () => {
    const fixture = boot({
      auth: RECONNU,
      granted: ['monthly'],
      status: 'pending',
      settlement: 'none',
    });

    expect(el(fixture).textContent).not.toContain(FR.cart.settleAccount);
    expect(el(fixture).querySelector('[data-account-pending]')?.textContent).toContain(
      FR.cart.accountPendingValidation,
    );
    expect(el(fixture).querySelector('button.pay')).not.toBeNull();
  });

  it('🔴 site suspendu : renvoie à l’équipe, la carte reste', () => {
    const fixture = boot({
      auth: RECONNU,
      granted: ['monthly'],
      status: 'suspended',
      settlement: 'none',
    });

    expect(el(fixture).textContent).not.toContain(FR.cart.settleAccount);
    expect(el(fixture).querySelector('[data-account-suspended]')?.textContent).toContain(
      FR.cart.accountSuspendedHint,
    );
  });

  it('le serveur dit « granted » : les deux boutons, aucun message', () => {
    const fixture = boot({
      auth: RECONNU,
      granted: ['monthly'],
      status: 'active',
      settlement: 'granted',
    });

    expect(el(fixture).textContent).toContain(FR.cart.settleAccount);
    expect(
      el(fixture).querySelector('[data-account-pending], [data-account-suspended]'),
    ).toBeNull();
  });

  it('🔴 envoie « account » quand on ajoute au compte', async () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'] });

    clic(fixture, FR.cart.settleAccount);
    await Promise.resolve();

    expect(regle).toEqual(['account']);
  });

  /** Payer comptant reste possible AU MENSUEL : c'est une facilité, pas une obligation. */
  it('🔴 envoie « card » quand la même société paie comptant', async () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'] });

    clic(fixture, FR.cart.settleCard);
    await Promise.resolve();

    expect(regle).toEqual(['card']);
  });

  /** Sans choix à l'écran, on ne décide rien : le serveur tranche comme avant. */
  it('laisse le serveur décider quand le choix n’est pas offert', async () => {
    const fixture = boot({ auth: RECONNU });

    clic(fixture, FR.cart.pay.split('{')[0] ?? '');
    await Promise.resolve();

    expect(regle).toEqual([null]);
  });
});

/** Plan clients publics, B5 : un organisme public règle au compte, jamais par carte. */
describe('le panier d’un organisme public', () => {
  it('🔴 ne propose que le compte, et dit Chorus et le virement', async () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'], publicPayer: true });
    const text = el(fixture).textContent ?? '';

    expect(text).not.toContain(FR.cart.settleCard);
    expect(text).toContain(FR.cart.payHintPublic);
    el(fixture).querySelector<HTMLButtonElement>('button[data-settle-public]')?.click();
    await Promise.resolve();
    expect(regle).toEqual(['account']);
  });

  it('demande le bon de commande ; le numéro exigé retient le bouton et le dit', () => {
    const fixture = boot({
      auth: RECONNU,
      granted: ['monthly'],
      publicPayer: true,
      commitmentGap: 'number',
    });

    expect(el(fixture).querySelector('app-budget-commitment-fields')).not.toBeNull();
    expect(
      el(fixture).querySelector<HTMLButtonElement>('button[data-settle-public]')?.disabled,
    ).toBe(true);
    expect(el(fixture).querySelector('[data-pay-blocked]')?.textContent).toContain(
      FR.cart.commitmentNumberMissing,
    );
  });

  it('🔴 sans compte qui règle : aucun bouton de paiement, jamais la carte', () => {
    const fixture = boot({ auth: RECONNU, granted: [], publicPayer: true });

    expect(el(fixture).querySelector('button.pay')).toBeNull();
    expect(el(fixture).querySelector('[data-public-account-unavailable]')).not.toBeNull();
  });
});

/** Un de nos restaurants : commande interne, ni carte ni compte à choisir. */
describe('le panier d’un restaurant maison', () => {
  it('🔴 un seul bouton, ni carte ni compte ; le serveur pose le régime', async () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'], inHousePayer: true });
    const text = el(fixture).textContent ?? '';

    expect(text).not.toContain(FR.cart.settleCard);
    expect(text).not.toContain(FR.cart.settleAccount);
    expect(text).toContain(FR.cart.payHintInHouse);
    el(fixture).querySelector<HTMLButtonElement>('button[data-settle-in-house]')?.click();
    await Promise.resolve();
    expect(regle).toEqual([null]);
  });

  it('🔴 aucun montant : ni total, ni prix de ligne, ni décompte (Hugo, 2026-11-27)', () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'], inHousePayer: true });
    const root = el(fixture);

    expect(root.querySelector('li[app-cart-product-line]')).not.toBeNull();
    expect(root.querySelector('dl.count')).toBeNull();
    expect(root.querySelector('.sum')).toBeNull();
    expect(root.textContent).not.toContain('€');
    expect(root.querySelector('[data-in-house]')?.textContent).toContain(FR.done.inHouse);
  });

  it('sans crédit accordé, le bouton reste : rien n’est à régler', () => {
    const fixture = boot({ auth: RECONNU, granted: [], inHousePayer: true });

    expect(el(fixture).querySelector('button[data-settle-in-house]')).not.toBeNull();
    expect(el(fixture).textContent).not.toContain(FR.cart.settleCard);
  });
});

/** Plan clients publics, § 6 quater : rien du bon de commande pour un autre payeur. */
describe('le bon de commande hors organisme public', () => {
  it('n’apparaît pas pour un pro au compte', () => {
    const fixture = boot({ auth: RECONNU, granted: ['monthly'] });

    expect(el(fixture).querySelector('app-budget-commitment-fields')).toBeNull();
  });
});

/** « Ouverture de la boutique » (Hugo, 2026-10-09) : fermée, la phrase remplace le bouton. */
describe('la boutique fermée à la commande', () => {
  it('dit « Les commandes sont fermées » à un particulier, sans bouton de commande', () => {
    const fixture = boot({ opening: { ordersOpenToB2b: true, ordersOpenToB2c: false } });

    expect(bouton(fixture)).toBeNull();
    // Un encadré fold, qui dit aussi ce qui reste possible (2026-10-26).
    const callout = el(fixture).querySelector('fold-callout[data-orders-closed]');
    expect(callout?.textContent).toContain(FR.cart.ordersClosed);
    expect(callout?.textContent).toContain(FR.cart.ordersClosedHint);
    // Le panier reste : seule la commande est fermée.
    expect(el(fixture).querySelector('app-cart-summary')).not.toBeNull();
  });

  /** Les exemptions à la fermeture (2026-10-26) : le serveur dit « vous, si ». */
  it('garde le bouton de qui une exemption couvre, sans encadré de fermeture', () => {
    const fixture = boot({
      auth: RECONNU,
      opening: { ordersOpenToB2b: false, ordersOpenToB2c: false },
      exempted: true,
    });

    expect(bouton(fixture)).not.toBeNull();
    expect(el(fixture).querySelector('[data-orders-closed]')).toBeNull();
  });

  it('cache le bouton d’un client connecté qu’aucune exemption ne couvre', () => {
    const fixture = boot({
      auth: RECONNU,
      opening: { ordersOpenToB2b: false, ordersOpenToB2c: false },
    });

    expect(bouton(fixture)).toBeNull();
    expect(el(fixture).querySelector('[data-orders-closed]')).not.toBeNull();
  });

  it('soumet l’adresse complète de l’invité, et l’oublie quand il choisit de se connecter', () => {
    const fixture = boot({ opening: { ordersOpenToB2b: true, ordersOpenToB2c: false } });
    const form = fixture.debugElement
      .query(By.directive(GuestIdentityForm))
      .injector.get(GuestIdentityForm);

    adresses = []; // la saisie vide s'annonce à l'ouverture
    form.identityChange.emit({ firstName: 'Camille', email: 'camille@visiteur.fr', phone: '06' });
    const doors = el(fixture).querySelectorAll<HTMLButtonElement>('.who-door');
    doors[1]?.click();

    expect(adresses).toEqual(['camille@visiteur.fr', null]);
  });

  it('garde le bouton d’un particulier quand seule la boutique pro est fermée', () => {
    const fixture = boot({ opening: { ordersOpenToB2b: false, ordersOpenToB2c: true } });

    expect(bouton(fixture)).not.toBeNull();
    expect(el(fixture).textContent).not.toContain(FR.cart.ordersClosed);
  });

  it('garde le bouton tant que le réglage n’est pas lu', () => {
    const fixture = boot();

    expect(bouton(fixture)).not.toBeNull();
  });
});

/**
 * Hugo, 2026-10-14 : « pas de commande sans créneau ». Un choix relu du
 * navigateur, posé avant, peut porter le mode sans la fenêtre : on ne la
 * présélectionne pas, on grise « Régler » et on dit le geste.
 */
describe('le panier exige un créneau choisi', () => {
  const SANS_CRENEAU: ServiceChoice = { ...AU_LABO, slot: '', window: null };

  it('🔴 grise le règlement et dit quoi faire, sans rien envoyer', async () => {
    const fixture = boot({ auth: RECONNU, service: SANS_CRENEAU });

    expect(bouton(fixture)?.disabled).toBe(true);
    expect(el(fixture).querySelector('[data-slot-missing]')?.textContent?.trim()).toBe(
      FR.cart.slotMissing,
    );
    expect(bouton(fixture)?.getAttribute('aria-describedby')).toBe(note(fixture)?.id);
    bouton(fixture)?.click();
    await Promise.resolve();
    expect(regle).toEqual([]);
  });

  it('laisse régler dès que le créneau est choisi', () => {
    const fixture = boot({ auth: RECONNU, service: AU_LABO });

    expect(bouton(fixture)?.disabled).toBe(false);
    expect(el(fixture).querySelector('[data-slot-missing]')).toBeNull();
  });
});

describe('le panier refuse un jour qui n’est plus possible', () => {
  it('🔴 grise le règlement, dit pourquoi et relie la raison au bouton', async () => {
    const fixture = boot({ auth: RECONNU, dayGone: true });

    expect(bouton(fixture)?.disabled).toBe(true);
    // Régression : « Ce jour n’est plus possible » ne disait pas QUEL article
    // bloquait (Le Grizzly, 2026-12-14) ; le bouton redit la raison exacte.
    expect(note(fixture)?.textContent?.trim()).toBe('Trop tard pour lundi.');
    expect(bouton(fixture)?.getAttribute('aria-describedby')).toBe(note(fixture)?.id);
    bouton(fixture)?.click();
    await Promise.resolve();
    expect(regle).toEqual([]);
  });

  it('montre l’encadré du jour avec « Modifier »', () => {
    const fixture = boot({ auth: RECONNU, dayGone: true });

    expect(el(fixture).querySelector('[data-late-day]')).not.toBeNull();
    expect(el(fixture).querySelector('[data-change-day]')).not.toBeNull();
  });

  it('le créneau manquant passe avant le jour', () => {
    const fixture = boot({
      auth: RECONNU,
      dayGone: true,
      service: { ...AU_LABO, slot: '', window: null },
    });

    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.slotMissing);
  });
});

/**
 * 2026-10-16 : plus de site par défaut — le retrait peut être fermé à une
 * clientèle. Sans retrait ni coursier, le panier le dit au lieu de poser une
 * question dont toutes les réponses mènent au refus.
 */
describe('CartDialog — ni retrait ni livraison', () => {
  it('🔴 dit qu’on ne peut pas servir, et grise le règlement', () => {
    const fixture = boot({ service: null, unservable: true });

    expect(el(fixture).querySelector('[data-no-service]')?.textContent).toContain(
      FR.shop.noService,
    );
    expect(el(fixture).querySelector('.ask')).toBeNull();
    const pay = el(fixture).querySelector<HTMLButtonElement>('button.pay');
    expect(pay?.disabled).toBe(true);
  });

  it('pose la question quand une porte est ouverte', () => {
    const fixture = boot({ service: null });

    expect(el(fixture).querySelector('[data-no-service]')).toBeNull();
    expect(el(fixture).querySelector('.ask')).not.toBeNull();
  });
});

describe('CartDialog — la suggestion ouvre une fiche', () => {
  it('se referme quand une fiche est demandée après son ouverture, pour qu’elle se voie', () => {
    const fixture = boot();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fermetures = [];

    TestBed.inject(PieceRequest).open('PAI-001');
    TestBed.tick();
    fixture.detectChanges();

    expect(fermetures).toEqual([true]);
  });
});

/**
 * Hugo, 2026-10-26 : « sur chaque commande, une checkbox au panier : j'accepte
 * les conditions générales de vente (lien) ». Le bouton attend la case ; sans
 * texte publié, pas de case.
 */
describe('le panier fait accepter les CGV', () => {
  const caseCgv = (fixture: ComponentFixture<CartDialog>): Element | null =>
    el(fixture).querySelector('[data-sales-terms]');

  it('grise Commander tant que la case n’est pas cochée, puis le rend', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });

    expect(caseCgv(fixture)?.textContent).toContain(FR.cart.salesTermsAccept);
    expect(bouton(fixture)?.disabled).toBe(true);

    TestBed.inject(SalesTermsConsent).check(true);
    fixture.detectChanges();

    expect(bouton(fixture)?.disabled).toBe(false);
  });

  /** Une commande interne accepte les CGV d'office (Hugo, 2026-12-04). */
  it('un payeur interne ne voit pas la case, et son bouton reste actif', () => {
    const fixture = boot({ auth: RECONNU, cgv: true, inHousePayer: true });

    expect(caseCgv(fixture)).toBeNull();
    expect(
      el(fixture).querySelector<HTMLButtonElement>('button[data-settle-in-house]')?.disabled,
    ).toBe(false);
  });

  /**
   * Hugo (lot A5, 2026-10-26) : la case est une rangée à part, juste sous
   * « Vider le panier » — dans le corps, après le décompte, plus dans le pied.
   */
  it('pose la case sous le décompte, hors du pied', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });
    const terms = caseCgv(fixture);

    expect(terms?.closest('fold-panel-footer')).toBeNull();
    expect(terms?.previousElementSibling?.tagName.toLowerCase()).toBe('app-cart-summary');
  });

  /** RGAA 11.10/11.11 (lot A3) : la raison est À CÔTÉ du bouton, et le bouton la cite. */
  it('dit pourquoi Commander est grisé, et relie la phrase au bouton', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });

    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payBlockedTerms);
    expect(bouton(fixture)?.getAttribute('aria-describedby')).toBe(note(fixture)?.id);

    TestBed.inject(SalesTermsConsent).check(true);
    fixture.detectChanges();

    // Rien ne manque : la note du pied se tait, et comment on règle se dit
    // dans le corps, avant les mentions du total (Hugo, 2026-10-27).
    expect(note(fixture)?.textContent?.trim()).toBe('');
    expect(fixture.nativeElement.querySelector('.pay-hint')?.textContent?.trim()).toBe(
      FR.cart.payHint,
    );
    expect(bouton(fixture)?.getAttribute('aria-describedby')).toBeNull();
  });

  /** RGAA 13.2 (lot A3) : le nouvel onglet se dit dans le nom du lien. */
  it('le nom du lien annonce le nouvel onglet', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });

    expect(caseCgv(fixture)?.querySelector('a')?.getAttribute('aria-label')).toBe(
      `${FR.cart.salesTermsLink} (nouvel onglet)`,
    );
  });

  it('le lien mène à la page CGV, dans un nouvel onglet', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });
    const lien = caseCgv(fixture)?.querySelector('a');

    expect(lien?.textContent?.trim()).toBe(FR.cart.salesTermsLink);
    expect(lien?.getAttribute('target')).toBe('_blank');
    expect(lien?.getAttribute('href')).toBe('/cgv?pour=particulier');
  });

  /** Pré-audit RGAA 2026-10-26 : la case était nommée par un `ariaLabel` doublant le texte voisin. */
  it('la case est nommée par sa phrase projetée, lien compris', () => {
    const fixture = boot({ auth: RECONNU, cgv: true });
    const input = caseCgv(fixture)?.querySelector('input[type="checkbox"]');
    const ids = input?.getAttribute('aria-labelledby') ?? '';
    const nom = ids
      .split(' ')
      .map((id) => el(fixture).querySelector(`[id="${id}"]`)?.textContent ?? '')
      .join(' ');

    expect(input?.getAttribute('aria-label')).toBeNull();
    expect(nom).toContain(FR.cart.salesTermsAccept);
    expect(nom).toContain(FR.cart.salesTermsLink);
  });

  it('les mêmes règles pour l’invité', () => {
    const fixture = boot({ cgv: true });

    expect(caseCgv(fixture)).not.toBeNull();
    expect(bouton(fixture)?.disabled).toBe(true);
  });

  it('sans CGV publiées : pas de case, et rien n’est retenu', () => {
    const fixture = boot({ auth: RECONNU });

    expect(caseCgv(fixture)).toBeNull();
    expect(bouton(fixture)?.disabled).toBe(false);
  });

  it('dit que les CGV ont changé après un refus du serveur', () => {
    const fixture = boot({ auth: RECONNU, cgv: true, cgvOutdated: true });

    expect(el(fixture).querySelector('[data-terms-outdated]')?.textContent?.trim()).toBe(
      FR.cart.salesTermsOutdated,
    );
    expect(el(fixture).querySelector('[data-terms-outdated]')?.getAttribute('role')).toBe('status');
  });

  /**
   * RGAA 11.10 (lot A3) : le refus de la passation était un toast, inerte
   * derrière le voile du dialogue. Il se dit dans le panier, et s'annonce.
   */
  it('dit le refus du serveur dans le panier, annoncé', () => {
    const fixture = boot({ auth: RECONNU });
    refus.set('L’heure limite est dépassée.');
    fixture.detectChanges();

    const callout = el(fixture).querySelector('[data-place-refused]');
    expect(callout?.textContent?.trim()).toBe('L’heure limite est dépassée.');
    expect(callout?.getAttribute('role')).toBe('alert');

    refus.set('');
    fixture.detectChanges();
    expect(el(fixture).querySelector('[data-place-refused]')?.textContent?.trim()).toBe(
      FR.cart.placeFailed,
    );
  });

  it('un article hors de l’opération vendue seule : le serveur le nomme, nos mots sinon', () => {
    const fixture = boot({ auth: RECONNU });
    horsOperation.set(true);
    refus.set('Retirez de votre commande : « Croissant ».');
    fixture.detectChanges();
    const said = (): string | undefined =>
      el(fixture).querySelector('[data-place-refused]')?.textContent?.trim();
    expect(said()).toBe('Retirez de votre commande : « Croissant ».');

    TestBed.inject(ClientLocale).current.set('en');
    fixture.detectChanges();
    expect(said()).toBe(COMMAND_TERMS_EN.outsideOperation);
    TestBed.inject(ClientLocale).current.set('fr');
  });

  /**
   * Régression (lot A5, 2026-10-26) : « commande déjà en vol » partait en
   * toast, inerte derrière le panier modal. Elle se dit dans le panier, en
   * information annoncée — pas en refus.
   */
  it('dit la commande déjà en vol dans le panier, annoncée, sans refus', () => {
    const fixture = boot({ auth: RECONNU });
    enVol.set('Votre commande part déjà.');
    fixture.detectChanges();

    const callout = el(fixture).querySelector('[data-place-in-flight]');
    expect(callout?.textContent?.trim()).toBe('Votre commande part déjà.');
    expect(callout?.getAttribute('role')).not.toBeNull();
    expect(el(fixture).querySelector('[data-place-refused]')).toBeNull();
  });

  it('pas de case devant un panier vide', () => {
    const fixture = boot({ auth: RECONNU, cgv: true, panier: false });

    expect(caseCgv(fixture)).toBeNull();
  });
});

/**
 * Plan total vu, T3 (Hugo, 2026-11-03) : le bouton de validation est grisé
 * tant qu'un devis est en vol — le total qui partirait n'est pas encore celui
 * qu'on montre.
 */
describe('le panier attend son devis avant de laisser valider', () => {
  it('grise le bouton et le dit pendant qu’un devis est en vol', async () => {
    const fixture = boot({ auth: RECONNU });
    cotation.set('loading');
    fixture.detectChanges();

    expect(bouton(fixture)?.disabled).toBe(true);
    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payBlockedQuoting);

    bouton(fixture)?.click();
    await fixture.whenStable();
    expect(regle).toEqual([]);
  });

  it('rend le bouton dès que le devis est là', async () => {
    const fixture = boot({ auth: RECONNU });
    cotation.set('loading');
    fixture.detectChanges();
    cotation.set('ready');
    fixture.detectChanges();

    expect(bouton(fixture)?.disabled).toBe(false);
    bouton(fixture)?.click();
    await fixture.whenStable();
    expect(regle).toEqual([null]);
  });
});

describe('le panier propose la facture à part', () => {
  const PRO = { auth: RECONNU, granted: ['monthly'] } as const;
  const laCase = (fixture: ComponentFixture<CartDialog>): HTMLInputElement | null =>
    el(fixture).querySelector('[data-separate-invoice] input');
  const cocher = (fixture: ComponentFixture<CartDialog>): void => {
    laCase(fixture)?.click();
    fixture.detectChanges();
  };
  const boutons = (fixture: ComponentFixture<CartDialog>): HTMLButtonElement[] => [
    ...el(fixture).querySelectorAll<HTMLButtonElement>('.settle .pay'),
  ];

  it('à une société qui règle au compte et qui peut la demander, non cochée', () => {
    const fixture = boot({ ...PRO, separate: true });

    expect(laCase(fixture)?.checked).toBe(false);
    expect(note(fixture)?.textContent?.trim()).toBe('');
  });

  it.each([
    ['le serveur ne l’accepte pas', { ...PRO }],
    ['le compte n’est pas proposé', { ...PRO, blocked: true, separate: true }],
    ['la commande est interne', { ...PRO, inHousePayer: true, separate: true }],
    ['le panier est vide', { ...PRO, panier: false, separate: true }],
    [
      'la boutique est fermée',
      { ...PRO, separate: true, opening: { ordersOpenToB2b: false, ordersOpenToB2c: false } },
    ],
  ] satisfies [string, Monde][])('pas de case quand %s', (_cas, monde) => {
    expect(laCase(boot(monde))).toBeNull();
  });

  it('cochée : dit près des deux boutons que la carte ne l’applique pas, sans bloquer', () => {
    const fixture = boot({ ...PRO, separate: true });
    cocher(fixture);

    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payHintSeparateInvoice);
    expect(boutons(fixture).map((b) => b.disabled)).toEqual([false, false]);
    expect(boutons(fixture).map((b) => b.getAttribute('aria-describedby'))).toEqual([
      note(fixture)?.id,
      note(fixture)?.id,
    ]);
  });

  it('cochée : plus rien au panier ne parle de la facture du mois, sauf l’aide de la case', () => {
    const fixture = boot({ ...PRO, separate: true });
    cocher(fixture);

    expect(el(fixture).textContent).toContain(FR.cart.pretaxNoteSeparate);
    expect(el(fixture).textContent).not.toContain(FR.cart.pretaxNote);
    expect(el(fixture).textContent).not.toContain(FR.cart.payHintAccountPickup);
  });

  it('décochée : les textes ordinaires reviennent', () => {
    const fixture = boot({ ...PRO, separate: true });
    cocher(fixture);
    cocher(fixture);

    expect(el(fixture).textContent).toContain(FR.cart.pretaxNote);
    expect(el(fixture).textContent).toContain(FR.cart.payHintAccountPickup);
    expect(note(fixture)?.textContent?.trim()).toBe('');
  });

  it('un organisme public, sans carte, garde sa phrase Chorus', () => {
    const fixture = boot({ ...PRO, publicPayer: true, separate: true });
    cocher(fixture);

    expect(note(fixture)?.textContent?.trim()).toBe(FR.cart.payHintPublic);
  });
});
