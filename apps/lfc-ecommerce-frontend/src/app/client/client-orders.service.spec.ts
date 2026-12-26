import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { PlaceOrderPayload, PlaceShopOrderPayload } from '@lfd/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthFacade } from '../auth/auth.facade';
import { ClientBudgetCommitment } from './cart/budget-commitment.service';
import { ClientCart } from './cart/client-cart.service';
import { ClientOrders } from './client-orders.service';
import { ClientLocale } from './client-locale.service';
import {
  CARD_DUE,
  placeOrder,
  placeOrderResponse,
  provideRecognised,
  RECOGNISED,
} from './client-orders.fixture';
import { loyaltyDouble, provideLoyalty, type LoyaltyDouble } from './client-loyalty.fixture';
import { SalesTermsConsent } from './cart/sales-terms-consent.service';
import { ClientCompany } from './client-company.service';
import { TOMMEUSES } from './mon-compte/account.fixture';
import { CheckoutConsent } from './marketing/checkout-consent.service';
import { MarketingPreferences } from './marketing/marketing-preferences.service';
import { VoucherChoice } from './cart/voucher-choice.service';
import { provideWorkspace, workspaceDouble } from './client-workspace.fixture';
import { OrderContextStore, type ServiceChoice } from './order-context.store';
import { hydrateWith, TEST_CATALOGUE } from './shop/shop-catalogue.fixture';
import { ServicePoints } from './shop/pickup-points.store';
import { ShopCatalogue } from './shop/shop-catalogue.store';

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

const LIVRE: ServiceChoice = {
  mode: 'delivery',
  place: "Val d'Isère",
  at: "à Val d'Isère",
  address: '12 rue du Four, 73150',
  codePostal: '73150',
  slot: '9 h – 10 h',
  // Choisie dans le dialogue : pas de commande sans créneau (2026-10-14).
  window: { start: '09:00', end: '10:00' },
  date: '2026-09-07',
  deliveryAddressId: 'adr_four',
  deliveryAddress: {
    label: "Val d'Isère",
    ligne1: '12 rue du Four',
    ligne2: '',
    codePostal: '73150',
    ville: "Val d'Isère",
    pays: 'France',
  },
};

function boot(
  auth: unknown = RECOGNISED,
  loyalty: LoyaltyDouble = loyaltyDouble(),
): HttpTestingController {
  localStorage.clear();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideLoyalty(loyalty),
      provideHttpClient(),
      provideHttpClientTesting(),
      // L'espace connu : sans lui, la passation attend `/me` et ne part pas.
      provideWorkspace(workspaceDouble()),
      auth === RECOGNISED ? provideRecognised() : { provide: AuthFacade, useValue: auth },
    ],
  });
  hydrateWith(TestBed.inject(ShopCatalogue), TEST_CATALOGUE);
  return TestBed.inject(HttpTestingController);
}

/** La charge réellement envoyée, sans la relire du réseau deux fois. */
function sentBody(http: HttpTestingController): PlaceOrderPayload {
  const request = http.expectOne((r) => r.url.endsWith('/orders'));
  const body = request.request.body as PlaceOrderPayload;
  request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
  return body;
}

/**
 * 🔴 **La commande part enfin au serveur.**
 *
 * `place()` fabriquait une référence dans le navigateur et écrivait dans le
 * `localStorage`. Tout ce que la chaîne de prix avait construit — le devis
 * serveur, le panier en base, les prix résolus — s'arrêtait **une case avant**
 * l'écriture, et l'écran de confirmation le masquait.
 */
describe('passer commande', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('envoie le point de RETRAIT et la journée, jamais les libellés d’écran', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.fulfillmentMethod).toBe('pickup');
    expect(body.pickupAddressId).toBe('pick_labo');
    expect(body.requestedDeliveryDate).toBe('2026-09-07');
    expect(body.lines).toEqual([{ sku: 'VIE-001', quantity: 1 }]);
    // 🔴 **Aucune société au corps**, et c'est le sujet depuis le 2026-09-08.
    // Le champ a quitté le contrat : la société est résolue au SERVEUR depuis
    // les rattachements du demandeur. Le navigateur ne peut donc plus en nommer
    // une — ni la sienne, ni celle d'un autre.
    expect(JSON.stringify(body)).not.toContain('companyId');
    // Le règlement, lui, se déclare. `null` = le serveur décide comme avant.
    expect(body.settlement).toBeNull();
    // Les mots d'écran ne traversent pas : « au Labo » et « 7 h – 8 h » ne sont
    // pas des faits que le serveur puisse recouper.
    expect(JSON.stringify(body)).not.toContain('au Labo');
    expect(JSON.stringify(body)).not.toContain('7 h');
    // 🔴 La FENÊTRE part, elle : `{ start, end }`, pas « 7 h – 8 h ». Elle ne
    // partait pas du tout — le dialogue avait un vrai `PickupSlot` sous la main
    // et l'aplatissait en libellé à la frontière du store. La commande arrivait
    // donc sans tranche demandée, et le bon de commande n'avait aucune heure à
    // imprimer alors qu'il sait l'afficher.
    expect(body.requestedWindow).toEqual({ start: '07:00', end: '08:00' });
  });

  it('envoie l’adresse COMPLÈTE en livraison — le code postal ne livre pas', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(LIVRE);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.fulfillmentMethod).toBe('delivery');
    expect(body.pickupAddressId).toBeNull();
    expect(body.deliveryAddress?.ligne1).toBe('12 rue du Four');
    expect(body.deliveryAddress?.ville).toBe("Val d'Isère");
    // 🔴 **La fenêtre CHOISIE part, livraison comprise** (Hugo, 2026-10-14 :
    // « pas de commande sans créneau »). Ce cas exigeait l'inverse — la clé
    // absente, pour que le serveur reprenne le carnet en silence.
    expect(body.requestedWindow).toEqual({ start: '09:00', end: '10:00' });
  });

  /**
   * Régression : `payloadOf` envoyait `deliveryAddressId: null` en dur, et la
   * feuille de route disait « adresse non reliée au carnet » pour toutes les
   * livraisons de la boutique (corrigé le 2026-09-29).
   */
  it('la commande de livraison part avec l’id de l’adresse choisie au carnet', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(LIVRE);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.deliveryAddressId).toBe('adr_four');
  });

  it('n’envoie aucun id d’adresse en retrait', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.deliveryAddressId).toBeNull();
  });

  /** Un visiteur n'a pas de carnet : quoi que porte le choix, rien ne part. */
  it('un visiteur envoie `deliveryAddressId: null`', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(LIVRE);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).placeAsGuest({
      firstName: 'Jean',
      email: 'jean@example.com',
      phone: '0600000000',
    });
    await Promise.resolve();
    await Promise.resolve();
    const request = http.expectOne((r) => r.url.endsWith('/shop/orders'));
    const body = request.request.body as PlaceOrderPayload;
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    await placing;

    expect(body.deliveryAddressId).toBeNull();
  });

  it('envoie la langue de l’interface au moment du clic (audiences, A3)', async () => {
    const http = boot();
    TestBed.inject(ClientLocale).current.set('en');
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.locale).toBe('en');
  });

  it('un visiteur envoie lui aussi la langue de l’interface', async () => {
    const http = boot();
    TestBed.inject(ClientLocale).current.set('it');
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const asGuest = TestBed.inject(ClientOrders).placeAsGuest({
      firstName: 'Jean',
      email: 'jean@example.com',
      phone: '0600000000',
    });
    await Promise.resolve();
    await Promise.resolve();
    const guest = http.expectOne((r) => r.url.endsWith('/shop/orders'));
    const guestBody = guest.request.body as PlaceOrderPayload;
    guest.flush({ id: 'ord_2', orderNumber: 'CMD-0008' });
    await asGuest;

    expect(guestBody.locale).toBe('it');
  });

  /** Les points qu'un compte aurait rapportés suivent la commande du visiteur. */
  async function placeGuest(response: object) {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const placing = TestBed.inject(ClientOrders).placeAsGuest({
      firstName: 'Jean',
      email: 'jean@example.com',
      phone: '0600000000',
    });
    await Promise.resolve();
    await Promise.resolve();
    http.expectOne((r) => r.url.endsWith('/shop/orders')).flush(response);
    return placing;
  }

  it('un visiteur garde les points qu’un compte aurait rapportés', async () => {
    const order = await placeGuest({
      id: 'ord_1',
      orderNumber: 'CMD-0007',
      loyaltyPointsWithAccount: 1240,
    });

    expect(order?.loyaltyPointsWithAccount).toBe(1240);
    expect(TestBed.inject(ClientOrders).latest()?.loyaltyPointsWithAccount).toBe(1240);
  });

  it('un visiteur ne garde rien quand le serveur n’annonce aucun point', async () => {
    const order = await placeGuest({
      id: 'ord_1',
      orderNumber: 'CMD-0007',
      loyaltyPointsWithAccount: null,
    });

    expect(order).not.toBeNull();
    expect(order && 'loyaltyPointsWithAccount' in order).toBe(false);
  });

  it('un visiteur garde le bonus de bienvenue annoncé', async () => {
    const order = await placeGuest({
      id: 'ord_1',
      orderNumber: 'CMD-0007',
      welcomeBonusPoints: 500,
    });

    expect(order?.welcomeBonusPoints).toBe(500);
    expect(TestBed.inject(ClientOrders).latest()?.welcomeBonusPoints).toBe(500);
  });

  it('un visiteur ne garde aucun bonus quand le serveur rend null', async () => {
    const order = await placeGuest({
      id: 'ord_1',
      orderNumber: 'CMD-0007',
      welcomeBonusPoints: null,
    });

    expect(order).not.toBeNull();
    expect(order && 'welcomeBonusPoints' in order).toBe(false);
  });

  /** Plan clients publics, § 6 quater : le bon de commande part avec la passation. */
  it('un organisme public envoie son bon de commande, et la confirmation le rappelle', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const commitment = TestBed.inject(ClientBudgetCommitment);
    vi.spyOn(commitment, 'payloadFor').mockReturnValue({
      budgetCommitment: { number: '1300012345', serviceCode: 'SRV-01' },
    });
    const forget = vi.spyOn(commitment, 'forget');

    const placing = TestBed.inject(ClientOrders).place('account');
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    const order = await placing;

    expect(body.budgetCommitment).toEqual({ number: '1300012345', serviceCode: 'SRV-01' });
    expect(order?.budgetCommitment).toEqual({ number: '1300012345', serviceCode: 'SRV-01' });
    expect(forget).toHaveBeenCalled();
  });

  it('tout autre payeur n’envoie aucun engagement', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    const order = await placing;

    expect('budgetCommitment' in body).toBe(false);
    expect(order !== null && 'budgetCommitment' in order).toBe(false);
  });

  /** Le numéro vient du SERVEUR : c'est celui qu'on lira au téléphone. */
  it('garde le numéro rendu par le serveur, pas un compteur local', async () => {
    boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const order = await placeOrder('CMD-0042');

    expect(order?.reference).toBe('CMD-0042');
    expect(TestBed.inject(ClientCart).isEmpty()).toBe(true);
  });

  /**
   * 🔴 **Un refus ne fige rien.** Heure limite dépassée, zone non livrée, SKU
   * disparu : le panier reste plein et le client peut corriger. Le vider lui
   * ferait perdre sa saisie pour une raison qu'il n'a pas choisie.
   */
  it('laisse le panier intact quand le serveur refuse', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush({ message: 'Heure limite dépassée.' }, { status: 409, statusText: 'Conflict' });

    expect(await placing).toBeNull();
    expect(TestBed.inject(ClientCart).isEmpty()).toBe(false);
  });

  /**
   * Lot L7 du circuit du jour J : un refus de la vitrine d'aujourd'hui dit le
   * message du serveur tel quel, et relit les jours — « Aujourd'hui » ne doit
   * plus se proposer là où la passation vient de le refuser.
   */
  it.each([
    ['orders.shelf.stock_short', "« Croissant » n'est plus en vitrine à ce point aujourd'hui."],
    ['orders.shelf.no_pickup_left', "Le point n'a plus de créneau de retrait aujourd'hui."],
    ['orders.same_day_article_closed', '« Croissant » ne se commande pas pour aujourd’hui.'],
    ['orders.same_day_closed', 'Les commandes pour le jour même ne sont pas ouvertes.'],
  ])('au refus %s : dit le message du serveur et relit les jours', async (code, message) => {
    const http = boot();
    const refresh = vi.spyOn(TestBed.inject(ServicePoints), 'refreshDaysNow');
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const orders = TestBed.inject(ClientOrders);

    const placing = orders.place();
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush({ code, message }, { status: 409, statusText: 'Conflict' });

    expect(await placing).toBeNull();
    expect(orders.refusal()).toBe(message);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('un autre refus ne relit pas les jours', async () => {
    const http = boot();
    const refresh = vi.spyOn(TestBed.inject(ServicePoints), 'refreshDaysNow');
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.cutoff.past', message: 'Trop tard.' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(await placing).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  /**
   * Régression (lot A5, 2026-10-26) : la commande déjà en vol partait en
   * toast, inerte derrière le panier modal. Elle est gardée pour le panier,
   * et n'est pas un refus.
   */
  it('garde « déjà en vol » pour le panier, sans en faire un refus', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const orders = TestBed.inject(ClientOrders);

    const placing = orders.place();
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.idempotency.in_flight', message: 'Votre commande part déjà.' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(await placing).toBeNull();
    expect(orders.inFlight()).toBe('Votre commande part déjà.');
    expect(orders.refusal()).toBeNull();
  });

  /**
   * Régression (2026-11-30) : une clé déjà servie (une première commande
   * passée dont la réponse s'est perdue, puis un panier modifié) restait
   * gardée — chaque nouvel envoi butait sur le même refus.
   */
  it('jette la clé déjà servie : le prochain envoi part sous une clé neuve', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const orders = TestBed.inject(ClientOrders);
    const keyOf = (request: { request: { body: unknown } }): unknown =>
      (request.request.body as { idempotencyKey: unknown }).idempotencyKey;

    const first = orders.place();
    await Promise.resolve();
    await Promise.resolve();
    const sent = http.expectOne((r) => r.url.endsWith('/orders'));
    const usedKey = keyOf(sent);
    sent.flush(
      { code: 'orders.idempotency.reused', message: 'Une commande a déjà été passée.' },
      { status: 409, statusText: 'Conflict' },
    );
    expect(await first).toBeNull();
    expect(orders.refusal()).toBe('Une commande a déjà été passée.');

    void orders.place();
    await Promise.resolve();
    await Promise.resolve();
    const resent = http.expectOne((r) => r.url.endsWith('/orders'));
    expect(keyOf(resent)).not.toBe(usedKey);
  });

  /**
   * Se connecter n'est pas un échec : la boutique se visite sans compte, une
   * commande a un propriétaire. Rien ne part, et le panier survit.
   */
  it('n’appelle rien quand personne n’est reconnu', async () => {
    const http = boot({ isAuthenticated: () => false });
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    expect(await TestBed.inject(ClientOrders).place()).toBeNull();

    http.verify();
    expect(TestBed.inject(ClientCart).isEmpty()).toBe(false);
  });
});

/**
 * 🔴 **L'intention de paiement n'était lue par personne.**
 *
 * `POST /orders` rend `payment` quand une carte est requise — et c'est le cas de
 * TOUTE commande du parcours client, qui part sans société. `place()` n'en
 * gardait que le numéro : la commande tombait en `pending` derrière une
 * intention Stripe jamais présentée, et l'écran suivant annonçait « c'est
 * réglé ». Ces cas tiennent la décision qui manquait.
 */
describe('le règlement de la commande', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** Une intention dans la réponse = il reste à payer, et l'écran doit le savoir. */
  it('marque À RÉGLER la commande dont le serveur rend une intention', async () => {
    boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const order = await placeOrderResponse({
      id: 'ord_9',
      orderNumber: 'CMD-0009',
      payment: CARD_DUE,
    });

    expect(order?.settlement).toBe('due');
    expect(order?.id).toBe('ord_9');
  });

  /** Pas d'intention = rien à encaisser : la société règle au terme convenu. */
  it('ne réclame rien quand le serveur ne rend aucune intention', async () => {
    boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const order = await placeOrder('CMD-0010');

    expect(order?.settlement).toBe('not_required');
  });

  /**
   * F5 : la confirmation d'un pro au compte ne montre que le HT. Le drapeau se
   * lit sur le régime que le serveur rend, pas sur l'absence d'intention — un
   * total nul n'en a pas non plus.
   */
  it('lit « au compte » sur le régime rendu par le serveur, jamais sur l’absence d’intention', async () => {
    boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const account = await placeOrderResponse({
      id: 'ord_1',
      orderNumber: 'CMD-0011',
      settlement: 'account',
    });
    expect(account?.onAccount).toBe(true);

    // La commande faite oublie le lieu et l'heure : la suivante les repose.
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    const free = await placeOrderResponse({
      id: 'ord_2',
      orderNumber: 'CMD-0012',
      settlement: 'free',
    });
    expect(free).toMatchObject({ settlement: 'not_required', onAccount: false });
  });

  /**
   * L'intention reçue à la passation sert l'écran suivant SANS aller-retour —
   * et surtout sans redemander à Stripe un secret qu'on vient de recevoir.
   */
  it('resert l’intention de la passation, sans rappeler le serveur', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    await placeOrderResponse({ id: 'ord_9', orderNumber: 'CMD-0009', payment: CARD_DUE });

    expect(await TestBed.inject(ClientOrders).paymentFor('ord_9')).toEqual(CARD_DUE);
    http.verify();
  });

  /** Une autre commande — un lien rouvert plus tard — se redemande au serveur. */
  it('redemande au serveur l’intention d’une commande qu’il ne tient plus', async () => {
    const http = boot();
    const asking = TestBed.inject(ClientOrders).paymentFor('ord_ancienne');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders/ord_ancienne/payment'))
      .flush({ ...CARD_DUE, amountCents: 4_200 });

    expect((await asking)?.amountCents).toBe(4_200);
  });

  /**
   * Un refus n'est pas une panne : « cette commande n'attend aucun règlement en
   * ligne » se dit exactement comme « je ne la connais pas ». Dans les deux cas
   * il n'y a pas de carte à demander, et l'écran le dit lui-même.
   */
  it('rend null quand la commande n’attend aucun règlement', async () => {
    const http = boot();
    const asking = TestBed.inject(ClientOrders).paymentFor('ord_reglee');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders/ord_reglee/payment'))
      .flush({ message: 'Cette commande est déjà réglée.' }, { status: 409, statusText: 'C' });

    expect(await asking).toBeNull();
  });

  /**
   * Régression : une panne réseau rendait `null`, et l'écran annonçait « cette
   * commande n'attend plus de paiement » pendant une simple coupure (2026-09-26).
   */
  it('relance une panne au lieu de la faire passer pour un refus', async () => {
    const http = boot();
    const asking = TestBed.inject(ClientOrders).paymentFor('ord_coupee');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders/ord_coupee/payment'))
      .error(new ProgressEvent('error'), { status: 0, statusText: '' });

    await expect(asking).rejects.toBeDefined();
  });

  it('relance une erreur serveur (5xx)', async () => {
    const http = boot();
    const asking = TestBed.inject(ClientOrders).paymentFor('ord_5xx');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders/ord_5xx/payment'))
      .flush({ message: 'boum' }, { status: 503, statusText: 'KO' });

    await expect(asking).rejects.toBeDefined();
  });

  /**
   * Le panier suit le règlement (Hugo, 2026-10-09) — régression : il se vidait
   * au clic sur « Commander », et revenir de la page de règlement sans payer
   * rendait un panier vide.
   */
  it('garde le panier d’une commande à régler, et le vide au paiement de CETTE commande', async () => {
    boot();
    const orders = TestBed.inject(ClientOrders);
    const cart = TestBed.inject(ClientCart);
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    cart.add('VIE-001');

    await placeOrderResponse({ id: 'ord_c', orderNumber: 'CMD-C', payment: CARD_DUE });
    expect(cart.isEmpty()).toBe(false);

    orders.markPaid('ord_autre');
    expect(cart.isEmpty()).toBe(false);

    orders.markPaid('ord_c');
    expect(cart.isEmpty()).toBe(true);
    // Hugo, 2026-10-11 : la commande faite, lieu et heure s'oublient aussi.
    expect(TestBed.inject(OrderContextStore).choice()).toBeNull();
  });

  /** Hugo, 2026-10-11 : abandonner vide le panier ET oublie le lieu et l'heure. */
  it('oublie le panier et le service à l’abandon de CETTE commande, et d’aucune autre', async () => {
    boot();
    const orders = TestBed.inject(ClientOrders);
    const cart = TestBed.inject(ClientCart);
    const choice = TestBed.inject(OrderContextStore).choice;
    choice.set(AU_LABO);
    cart.add('VIE-001');
    await placeOrderResponse({ id: 'ord_c', orderNumber: 'CMD-C', payment: CARD_DUE });

    orders.forgetAbandoned('ord_autre');
    expect(cart.isEmpty()).toBe(false);
    expect(choice()).not.toBeNull();

    orders.forgetAbandoned('ord_c');
    expect(cart.isEmpty()).toBe(true);
    expect(choice()).toBeNull();
  });

  it('vide le panier tout de suite quand rien n’est à encaisser', async () => {
    boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    await placeOrder('CMD-0011');

    expect(TestBed.inject(ClientCart).isEmpty()).toBe(true);
    expect(TestBed.inject(OrderContextStore).choice()).toBeNull();
  });

  /** Le paiement abouti change l'état de CETTE commande, et d'aucune autre. */
  it('passe à RÉGLÉ la commande payée, et elle seule', async () => {
    boot();
    const orders = TestBed.inject(ClientOrders);
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    await placeOrderResponse({ id: 'ord_a', orderNumber: 'CMD-A', payment: CARD_DUE });
    TestBed.inject(ClientCart).add('VIE-001');
    await placeOrderResponse({ id: 'ord_b', orderNumber: 'CMD-B', payment: CARD_DUE });

    orders.markPaid('ord_b');

    const bySku = new Map(orders.all().map((row) => [row.id, row.settlement]));
    expect(bySku.get('ord_b')).toBe('paid');
    expect(bySku.get('ord_a')).toBe('due');
  });

  /**
   * 🔴 Une commande écrite AVANT que le règlement existe ne porte ni `id` ni
   * état : lui en poser un ferait dire « réglé » — ou « à régler » — sur la foi
   * de rien. On la laisse tomber du cache ; le serveur, lui, la garde.
   */
  it('écarte du cache une commande relue sans état de règlement', () => {
    localStorage.setItem(
      'orders',
      JSON.stringify([{ reference: 'CMD-VIEILLE', service: {}, totals: {}, lines: [], pieces: 2 }]),
    );
    boot();

    expect(TestBed.inject(ClientOrders).all()).toEqual([]);
  });
});

/** Plan des points, §13, E2.2 et E2.3 : le bon choisi part à la passation. */
describe('passer commande avec un bon de fidélité', () => {
  let loyalty: LoyaltyDouble;

  beforeEach(() => {
    loyalty = loyaltyDouble();
  });

  async function send(): Promise<{
    body: PlaceOrderPayload;
    answer: (status: number) => Promise<unknown>;
  }> {
    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const request = TestBed.inject(HttpTestingController).expectOne((r) =>
      r.url.endsWith('/orders'),
    );
    return {
      body: request.request.body as PlaceOrderPayload,
      answer: async (status) => {
        if (status === 201) {
          request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
        } else {
          request.flush(
            { code: 'loyalty.voucher_reserved', message: 'Ce bon est déjà utilisé.' },
            { status, statusText: 'Conflict' },
          );
        }
        return placing;
      },
    };
  }

  function ready(): void {
    boot(RECOGNISED, loyalty);
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
  }

  it('envoie le bon choisi, et n’en envoie aucun sans choix', async () => {
    ready();
    const without = await send();
    expect('voucherId' in without.body).toBe(false);
    await without.answer(409);

    TestBed.inject(VoucherChoice).select('v_available');
    const withVoucher = await send();
    expect(withVoucher.body.voucherId).toBe('v_available');
    await withVoucher.answer(201);
  });

  it('change de clé d’idempotence quand le bon change — c’est une autre commande', async () => {
    ready();
    const first = await send();
    await first.answer(409);
    const replay = await send();
    // Le rejeu du même panier, sans bon : la même tentative.
    expect(replay.body.idempotencyKey).toBe(first.body.idempotencyKey);
    await replay.answer(409);

    TestBed.inject(VoucherChoice).select('v_available');
    const withVoucher = await send();
    expect(withVoucher.body.idempotencyKey).not.toBe(first.body.idempotencyKey);
    await withVoucher.answer(201);
  });

  it('un refus du bon remet le choix à « aucun » et relit la fidélité', async () => {
    ready();
    TestBed.inject(VoucherChoice).select('v_available');
    const attempt = await send();

    expect(await attempt.answer(409)).toBeNull();

    expect(TestBed.inject(VoucherChoice).selected()).toBeNull();
    expect(loyalty.reads.count).toBe(1);
    expect(TestBed.inject(ClientCart).isEmpty()).toBe(false);
  });

  it('relit la fidélité après une passation avec bon — le bon y passe « utilisé »', async () => {
    ready();
    TestBed.inject(VoucherChoice).select('v_available');
    const attempt = await send();

    expect(await attempt.answer(201)).not.toBeNull();

    expect(loyalty.reads.count).toBe(1);
    expect(TestBed.inject(VoucherChoice).selected()).toBeNull();
  });

  it('ne relit rien après une passation sans bon', async () => {
    ready();
    await (await send()).answer(201);

    expect(loyalty.reads.count).toBe(0);
  });
});

/**
 * La case des CGV (Hugo, 2026-10-26) : la version cochée part avec la
 * commande, connectée comme invitée ; un 409 « CGV périmées » décoche et relit.
 */
describe('passer commande — les CGV cochées', () => {
  const LEGAL = (key: string): string => `/content/legal/${key}`;

  async function checked(http: HttpTestingController, revision: number): Promise<void> {
    const consent = TestBed.inject(SalesTermsConsent);
    consent.load();
    http
      .expectOne((r) => r.url.endsWith(LEGAL('salesTerms')))
      .flush({
        content: { title: { fr: 'CGV', en: 'Terms', it: 'CGV' }, paragraphs: [] },
        revision,
        updatedAt: '1970-01-01T00:00:00.000Z',
        updatedBy: null,
        pdf: null,
      });
    consent.check(true);
    await Promise.resolve();
  }

  it('envoie le texte et la révision cochés', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    await checked(http, 3);

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.salesTerms).toEqual({ key: 'salesTerms', revision: 3 });
  });

  it('sans texte publié, envoie `null` : rien à accepter', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.salesTerms).toBeNull();
  });

  it('l’invité envoie aussi la version cochée', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    await checked(http, 2);

    const placing = TestBed.inject(ClientOrders).placeAsGuest({
      firstName: 'Jean',
      email: 'jean@example.com',
      phone: '0600000000',
    });
    await Promise.resolve();
    await Promise.resolve();
    const request = http.expectOne((r) => r.url.endsWith('/shop/orders'));
    const body = request.request.body as PlaceShopOrderPayload;
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    await placing;

    expect(body.salesTerms).toEqual({ key: 'salesTerms', revision: 2 });
  });

  it('au 409 « CGV périmées » : décoche, relit le texte, et ne passe rien', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    await checked(http, 3);

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.sales_terms_outdated', message: 'Les CGV ont changé.' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(await placing).toBeNull();
    const consent = TestBed.inject(SalesTermsConsent);
    expect(consent.outdated()).toBe(true);
    expect(consent.checked()).toBe(false);
    http.expectOne((r) => r.url.endsWith(LEGAL('salesTerms')));
  });
});

/**
 * Plan total vu, T3 : la passation envoie le TTC du devis AFFICHÉ, et un 409
 * `orders.total_changed` n'est pas un refus — c'est un écart à montrer.
 */
describe('passer commande — le total vu', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('envoie le total du devis affiché au clic', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    const cart = TestBed.inject(ClientCart);
    cart.add('VIE-001');
    const shown = cart.totals().totalCents;

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.expectedTotalCents).toBe(shown);
  });

  it('au 409 « total changé » : garde le devis du clic, redemande le devis, ne dit aucun refus', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    const cart = TestBed.inject(ClientCart);
    cart.add('VIE-001');
    const requote = vi.spyOn(cart, 'requote');
    const before = cart.totals();
    const orders = TestBed.inject(ClientOrders);

    const placing = orders.place('account');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.total_changed', message: 'Le total a changé.' },
        { status: 409, statusText: 'Conflict' },
      );

    expect(await placing).toBeNull();
    expect(orders.totalChange()).toEqual({
      before,
      settlement: 'account',
      message: 'Le total a changé.',
    });
    expect(requote).toHaveBeenCalledTimes(1);
    expect(cart.isEmpty()).toBe(false);

    orders.dismissTotalChange();
    expect(orders.totalChange()).toBeNull();
  });

  /**
   * Régression : le serveur composait un autre total que son propre devis ; le
   * devis relu était identique, l'encadré de l'écart se taisait, et le clic
   * paraissait mort à chaque essai.
   */
  it('au 409 « total changé » sans écart au devis relu : dit le message du serveur en refus', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    const cart = TestBed.inject(ClientCart);
    cart.add('VIE-001');
    vi.spyOn(cart, 'requote').mockImplementation(() => undefined);
    vi.spyOn(cart, 'pricing').mockReturnValue('ready');
    const orders = TestBed.inject(ClientOrders);

    const placing = orders.place('account');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.total_changed', message: 'Le total est passé de 55,99 € à 0,00 €.' },
        { status: 409, statusText: 'Conflict' },
      );
    await placing;

    expect(orders.refusal()).toBe('Le total est passé de 55,99 € à 0,00 €.');
  });

  it('au 409 « total changé » avec un écart réel : aucun refus, l’écart se montre', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    const cart = TestBed.inject(ClientCart);
    cart.add('VIE-001');
    vi.spyOn(cart, 'requote').mockImplementation(() => undefined);
    vi.spyOn(cart, 'pricing').mockReturnValue('ready');
    const orders = TestBed.inject(ClientOrders);

    const placing = orders.place('account');
    await Promise.resolve();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/orders'))
      .flush(
        { code: 'orders.total_changed', message: 'Le total a changé.' },
        { status: 409, statusText: 'Conflict' },
      );
    await placing;
    const before = cart.totals();
    vi.spyOn(cart, 'totals').mockReturnValue({ ...before, totalCents: before.totalCents + 100 });

    expect(orders.refusal()).toBeNull();
    expect(orders.totalChange()).not.toBeNull();
  });

  it('un payeur interne n’envoie aucune version de CGV : le serveur les fige d’office', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    vi.spyOn(TestBed.inject(SalesTermsConsent), 'accepted').mockReturnValue({
      key: 'salesTerms',
      revision: 3,
    });
    vi.spyOn(TestBed.inject(ClientCompany), 'company').mockReturnValue({
      ...TOMMEUSES,
      payerIsInHouse: true,
    });

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.salesTerms).toBeNull();
  });

  it('l’invité envoie aussi le total affiché', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    const cart = TestBed.inject(ClientCart);
    cart.add('VIE-001');

    const placing = TestBed.inject(ClientOrders).placeAsGuest({
      firstName: 'Camille',
      email: 'camille@exemple.fr',
      phone: '0600000000',
    });
    await Promise.resolve();
    await Promise.resolve();
    const request = http.expectOne((r) => r.url.endsWith('/shop/orders'));
    const body = request.request.body as PlaceShopOrderPayload;
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    await placing;

    expect(body.expectedTotalCents).toBe(cart.totals().totalCents);
  });
});

/**
 * La case des offres de La Folie Coffee à la commande (plan
 * `documentation/mail/la-desinscription-et-l-accord.md`, lot C2, règle 17) :
 * l'invité l'envoie toujours ; le connecté seulement si elle lui a paru.
 */
describe('passer commande — la case des offres', () => {
  const GUEST = { ...RECOGNISED, isAuthenticated: () => false };
  const BUYER = { firstName: 'Jean', email: 'jean@example.com', phone: '0600000000' };

  async function guestBody(http: HttpTestingController): Promise<PlaceShopOrderPayload> {
    const placing = TestBed.inject(ClientOrders).placeAsGuest(BUYER);
    await Promise.resolve();
    await Promise.resolve();
    const request = http.expectOne((r) => r.url.endsWith('/shop/orders'));
    const body = request.request.body as PlaceShopOrderPayload;
    request.flush({ id: 'ord_1', orderNumber: 'CMD-0007' });
    await placing;
    return body;
  }

  it('l’invité envoie la case NON cochée : une réponse, pas un refus', async () => {
    const http = boot(GUEST);
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const body = await guestBody(http);

    expect(body.marketingConsent).toEqual({
      accepted: false,
      textVersion: 'society.v1',
      locale: 'fr',
    });
  });

  it('l’invité qui coche l’envoie dans la langue de l’écran', async () => {
    const http = boot(GUEST);
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    TestBed.inject(ClientLocale).current.set('it');
    TestBed.inject(CheckoutConsent).checked.set(true);

    const body = await guestBody(http);

    expect(body.marketingConsent).toEqual({
      accepted: true,
      textVersion: 'society.v1',
      locale: 'it',
    });
  });

  it('le connecté sans case (`askable` faux ou non lu) n’envoie rien', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect('marketingConsent' in body).toBe(false);
  });

  it('le connecté `askable` qui coche l’envoie', async () => {
    const http = boot();
    TestBed.inject(OrderContextStore).choice.set(AU_LABO);
    TestBed.inject(ClientCart).add('VIE-001');
    TestBed.inject(MarketingPreferences).load();
    await Promise.resolve();
    http
      .expectOne((r) => r.url.endsWith('/me/marketing'))
      .flush({
        spaces: [{ space: 'lfc', state: 'not_subscribed', askable: true }],
        partnersOffered: false,
      });
    await Promise.resolve();
    expect(TestBed.inject(CheckoutConsent).shown()).toBe(true);
    TestBed.inject(CheckoutConsent).checked.set(true);

    const placing = TestBed.inject(ClientOrders).place();
    await Promise.resolve();
    await Promise.resolve();
    const body = sentBody(http);
    await placing;

    expect(body.marketingConsent).toEqual({
      accepted: true,
      textVersion: 'society.v1',
      locale: 'fr',
    });
  });
});
