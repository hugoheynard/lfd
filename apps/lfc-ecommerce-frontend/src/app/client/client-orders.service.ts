import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, effect, inject, Injectable, isDevMode, signal, untracked } from '@angular/core';
import {
  WORKSPACE_HEADER,
  type BudgetCommitmentView,
  type GuestBuyerPayload,
  type OrderPaymentIntent,
  type OrderSaleUnit,
  type OrderSettlement,
  type PlaceOrderPayload,
  type PlaceShopOrderPayload,
  type PlacedOrderResponse,
  type ShopQuoteView,
  type SocietyConsentAnswer,
} from '@lfd/contracts';
// Par le sous-chemin sans zod : ce service est chargé au démarrage.
import {
  ORDER_TOTAL_CHANGED,
  OUTSIDE_PUBLIC_OPERATION,
  SALES_TERMS_OUTDATED,
  SERVICE_DAY_BEFORE_FIRST_ORDERABLE_DAY,
} from '@lfd/contracts/shop-values';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import { unitPriceCents } from '@lfd/money';
import { firstValueFrom } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import type { LineOptionChoice } from '@lfd/b2b-ui/line-options';

import { AUTH_CONFIG } from '../auth/auth.config';
import { AuthFacade } from '../auth/auth.facade';
import { HeldOrderPayment } from './held-order-payment.service';
import { ClientBudgetCommitment } from './cart/budget-commitment.service';
import { OrderNote } from './cart/order-note.service';
import { ClientExternalOrderNumber } from './cart/external-order-number.service';
import {
  ClientSeparateInvoice,
  SEPARATE_INVOICE_NOT_ACCEPTED,
} from './cart/separate-invoice.service';
import { CartGift, type CartGiftLine, type ExpectedGiftFields } from './cart/cart-gift.service';
import { ClientCart } from './cart/client-cart.service';
import { SalesTermsConsent } from './cart/sales-terms-consent.service';
import { CheckoutConsent } from './marketing/checkout-consent.service';
import { LOYALTY_REFUSAL_PREFIX, VoucherChoice } from './cart/voucher-choice.service';
import { ClientLocale, type LocaleCode } from './client-locale.service';
import { ClientWorkspace } from './client-workspace.service';
import { ClientCompany } from './client-company.service';
import { payerIsInHouse } from '../account/settles-on-account';
import { OrderContextStore, type ServiceChoice } from './order-context.store';
import { OrderAdmissionStore } from './shop/order-admission.store';
import { ShelfStockToday } from './shop/shelf-stock-today.store';
import { quotedGiftsOf } from './shop/gift-lines';
import { ServicePoints } from './shop/pickup-points.store';
import { ShopCatalogue } from './shop/shop-catalogue.store';
import { clearLocal, isRecord, readLocal, readNumber, readString, writeLocal } from './local-store';
import { isSoldByWeight, lineTermsOf, requestedLine, type SaleTerms } from './shop/sale-unit';

/**
 * **Le total a changé entre le devis et la passation** (409
 * `orders.total_changed`, plan `le-prix-d-un-panier.md`, T3) : le devis que le
 * client avait sous les yeux, et le règlement qu'il avait choisi — pour que
 * « Commander à ce total » rejoue le même geste.
 */
export interface SeenTotalChange {
  /** Le dernier devis AFFICHÉ au clic — celui dont le total est parti. */
  readonly before: ShopQuoteView;
  readonly settlement: OrderSettlement | null;
  /** Le message du serveur, dit tel quel si le devis relu ne montre aucun écart. */
  readonly message: string;
}

/** Une ligne figée : le nom et le prix du jour, pas une référence au catalogue. */
export interface PlacedLine {
  readonly name: string;
  /** Des pièces, ou des grammes si {@link saleUnit} vaut `weight`. */
  readonly quantity: number;
  /** Absent = à la pièce (toute commande gardée avant P4 de `vente-au-poids.md`). */
  readonly saleUnit?: 'weight';
  /** En **centimes HT**, figé : le prix payé ce jour-là, pas celui d'aujourd'hui. */
  readonly unitPriceCents: number;
}

/** Un article offert avec la commande, figé avec elle. */
export interface PlacedGift {
  readonly name: string;
  readonly quantity: number;
}

/**
 * **Ce que la commande attend encore, côté règlement.**
 *
 * Trois états, et pas un booléen : « pas payé » recouvrait deux situations que
 * l'écran de confirmation doit dire différemment. Une commande portée au compte
 * n'attend RIEN du client ; une commande carte non réglée attend son geste.
 * Les confondre, c'est soit réclamer de l'argent à qui n'en doit pas, soit
 * laisser partir sans payer qui le devait.
 */
export type Settlement = 'not_required' | 'due' | 'paid';

/**
 * Une commande passée.
 *
 * Tout y est FIGÉ, y compris les noms et les prix : une commande relue six mois
 * plus tard doit dire ce qu'on a payé ce jour-là, pas ce que le catalogue coûte
 * aujourd'hui. C'est la différence entre un reçu et une jointure.
 *
 * `settlement` est la seule chose qui BOUGE après coup — de `due` à `paid` —, et
 * c'est normal : le règlement est un fait postérieur à la commande, pas une de
 * ses lignes.
 */
export interface PlacedOrder {
  /** L'identifiant SERVEUR — la cible de `GET /orders/:id/payment`. */
  readonly id: string;
  readonly reference: string;
  readonly service: ServiceChoice;
  readonly lines: readonly PlacedLine[];
  /** Les pièces commandées ; ce qui est offert est dans {@link gifts}. */
  readonly pieces: number;
  /**
   * Ce que le panier montrait d'offert à la passation — nommé ici, parce que le
   * rayon ne sert pas l'article. Absent sans cadeau.
   */
  readonly gifts?: readonly PlacedGift[];
  readonly totals: ShopQuoteView;
  readonly settlement: Settlement;
  /**
   * **Au compte** : le serveur a rendu le régime `account` (F5, plan
   * `bons-et-facture-concordants`). La confirmation ne montre alors que le HT —
   * la TVA et le TTC sont sur la facture du mois. Lu sur le régime que le
   * serveur rend, pas déduit de l'absence d'intention : un total nul n'en a pas
   * non plus. Absent d'une commande gardée avant F5 : lu `false`.
   */
  readonly onAccount?: boolean;
  /**
   * **Commande interne** d'un de nos restaurants : le serveur a rendu le régime
   * `in_house`. Rien n'est dû, la confirmation le dit au lieu d'un montant.
   * Absent d'une commande gardée avant : lu `false`.
   */
  readonly inHouse?: boolean;
  /**
   * Les points que cette commande AURAIT rapportés avec un compte — rendu par
   * `POST /shop/orders` à un visiteur seulement. Un conditionnel : il n'a rien
   * gagné. Absent quand le serveur n'en annonce aucun, et sur toute commande
   * passée connecté.
   */
  readonly loyaltyPointsWithAccount?: number;
  /**
   * Le bonus de bienvenue qu'offrirait la création du compte maintenant, avec
   * cette adresse — rendu par `POST /shop/orders` à un visiteur seulement.
   * Absent quand le bonus est éteint, et sur toute commande passée connecté.
   */
  readonly welcomeBonusPoints?: number;
  /**
   * Le bon de commande d'un organisme public, tel qu'il est parti avec la
   * passation : rappelé à la confirmation. Absent pour toute autre commande.
   */
  readonly budgetCommitment?: BudgetCommitmentView;
  /**
   * La référence de commande du client, telle qu'elle est partie avec la
   * passation : rappelée à la confirmation. Absente sans référence.
   */
  readonly externalOrderNumber?: string;
  /**
   * La commande aura sa propre facture : ce que le SERVEUR rend, jamais la case
   * du panier, qu'un rejeu peut contredire. Absente : la facture habituelle.
   */
  readonly separateInvoice?: true;
}

/**
 * La clé des commandes gardées — **par espace de travail** depuis le 2026-09-15
 * (plan espace de travail, D7) : la confirmation d'une commande perso n'a pas à
 * s'afficher dans l'espace d'une société.
 *
 * `orders` seul est la clé d'avant : cf. {@link adoptLegacy}.
 */
const KEY = 'orders';
const ordersKey = (workspace: string): string => `${KEY}.${workspace}`;

/**
 * Le tiroir d'un visiteur **sans compte**, dans CE navigateur.
 *
 * 🔴 Ce n'est pas une identité et ça ne voyage jamais au serveur : c'est un nom
 * d'étagère. Les commandes gardées et la clé de tentative sont rangées par
 * espace de travail, et un visiteur n'en a aucun — sans cette constante, la
 * confirmation lirait une liste vide et renverrait au rayon une personne dont
 * la commande vient d'être écrite.
 *
 * Il ne peut entrer en collision avec aucun espace réel : ceux-là sont des
 * identifiants de société ou le mot `perso`, jamais celui-ci.
 */
const GUEST_WORKSPACE = 'invite';

/**
 * Où vit la **clé d'idempotence** de la tentative en cours.
 *
 * Dans le stockage, et pas dans un signal : la promesse est de couvrir le retour
 * arrière du navigateur et le rechargement, et une clé tenue en mémoire est
 * perdue par les deux — donc la deuxième tentative passerait une deuxième
 * commande, ce qui est exactement le défaut qu'on ferme.
 *
 * Elle survit à l'échec (le rejeu doit porter la MÊME clé) et meurt au succès :
 * la commande suivante est une commande suivante.
 */
const ATTEMPT_KEY = 'order-attempt';

/**
 * La clé de tentative, **par espace** : l'empreinte d'idempotence du serveur
 * inclut la société. Une tentative ratée en perso, rejouée sous la même clé dans
 * une société, porterait une autre empreinte — refusée en
 * `IdempotencyKeyReusedError` au lieu de passer.
 */
const attemptKeyOf = (workspace: string): string => `${ATTEMPT_KEY}.${workspace}`;

/**
 * **Le panier suit le règlement** (Hugo, 2026-10-09 : « faire une corrélation
 * entre le statut de commande et le panier plutôt qu'effacer arbitrairement »).
 *
 * Une commande à régler par carte ne vide PAS le panier à la passation : il
 * attend, sous cette clé, l'identifiant de la commande qui l'a emporté, et ne
 * se vide qu'au paiement accepté de CETTE commande ({@link ClientOrders.markPaid}).
 * Revenir en arrière sans payer rend donc le panier ; recommander remplace la
 * commande restée en attente (`replace-unsettled-shop-orders.handler.ts`, API).
 * Une commande sans rien à encaisser (compte, gratuite) vide le panier tout de
 * suite : elle est réglée en naissant.
 */
const CART_AWAITING_KEY = 'cart-awaiting-payment';
const cartAwaitingKeyOf = (workspace: string): string => `${CART_AWAITING_KEY}.${workspace}`;
const readAwaiting = (workspace: string): string | null =>
  readLocal(cartAwaitingKeyOf(workspace), (raw) => (typeof raw === 'string' ? raw : null));

/**
 * La clé de tentative **avec un bon** : une par bon (plan des points, E2.2).
 * Changer de bon après un premier envoi est une autre commande — rejouée sous
 * la clé du premier, elle serait prise pour un rejeu. Le serveur exige un UUID :
 * le bon entre donc dans le NOM de l'entrée gardée, pas dans la clé elle-même.
 */
const voucherAttemptKeyOf = (workspace: string, voucherId: string | null): string =>
  voucherId === null ? attemptKeyOf(workspace) : `${attemptKeyOf(workspace)}.voucher.${voucherId}`;

/**
 * Range sous l'espace les clés écrites avant qu'il existe, **une fois**.
 *
 * Elles appartiennent à l'espace que le serveur résolvait sans en-tête — la
 * seule société, ou le perso — c'est-à-dire exactement l'espace par défaut
 * d'aujourd'hui, et la première résolution y tombe faute de préférence. La clé
 * de tentative surtout ne se jette pas : une passation ratée avant le
 * déploiement, rejouée sous une clé neuve, pourrait passer deux fois.
 */
function adoptLegacy(workspace: string): void {
  for (const [legacy, scoped] of [
    [KEY, ordersKey(workspace)],
    [ATTEMPT_KEY, attemptKeyOf(workspace)],
  ] as const) {
    const held = readLocal<unknown>(legacy, (raw) => raw);
    if (held === null) {
      continue;
    }
    if (readLocal<unknown>(scoped, (raw) => raw) === null) {
      writeLocal(scoped, held);
    }
    clearLocal(legacy);
  }
}

/** Le refus que le serveur oppose à un appel identique encore en vol. */
const IN_FLIGHT = 'orders.idempotency.in_flight';

/**
 * Le refus d'une clé déjà servie pour un autre panier : une première commande
 * est passée sous cette tentative (sa réponse perdue), puis le panier a
 * changé. La clé se jette — sans quoi chaque nouvel envoi buterait sur le
 * même refus, et le client resterait bloqué.
 */
const KEY_REUSED = 'orders.idempotency.reused';

/**
 * Les refus du circuit du jour J (`orders.shelf.*` : plus de créneau, reste
 * insuffisant ; `orders.same_day_closed` : clientèle fermée ;
 * `orders.same_day_article_closed` : article hors de la sélection du jour) — codes de
 * `apps/lfd-api/src/lafoliecoffee/orders/domain/errors/shelf-circuit-errors.ts` et
 * `same-day-order-closed.error.ts`, qu'aucun sous-chemin sans zod de
 * `@lfd/contracts` n'exporte (vérifié le 2026-11-02). Leurs messages sont
 * écrits pour le client et se montrent tels quels.
 */
const SHELF_REFUSAL_PREFIX = 'orders.shelf.';
const SAME_DAY_REFUSALS: readonly (string | null)[] = [
  'orders.same_day_closed',
  'orders.same_day_article_closed',
];

function isShelfRefusal(code: string | null): boolean {
  return SAME_DAY_REFUSALS.includes(code) || code?.startsWith(SHELF_REFUSAL_PREFIX) === true;
}

function parseOrders(raw: unknown): readonly PlacedOrder[] | null {
  return Array.isArray(raw) ? raw.filter(isPlaced) : null;
}

/** Les trois états de règlement, pour reconnaître une valeur relue du navigateur. */
const SETTLEMENTS: readonly string[] = ['not_required', 'due', 'paid'];

/**
 * Une commande relue n'est gardée que si elle porte encore de quoi la lire.
 *
 * 🔴 **`id` et `settlement` sont exigés**, ce qui écarte les commandes écrites
 * avant que le règlement existe. C'est délibéré : on ne sait pas si elles ont
 * été payées, et leur poser un état par défaut ferait dire à l'écran de
 * confirmation soit « réglé » soit « à régler » sur la foi de rien. Le serveur
 * garde ces commandes ; « Mes commandes » les lit. Ce cache-ci perd une entrée,
 * pas une commande.
 */
function isPlaced(value: unknown): value is PlacedOrder {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value['id'] === 'string' &&
    typeof value['reference'] === 'string' &&
    typeof value['settlement'] === 'string' &&
    SETTLEMENTS.includes(value['settlement']) &&
    isRecord(value['service']) &&
    isRecord(value['totals']) &&
    Array.isArray(value['lines']) &&
    readNumber(value['pieces']) !== null &&
    (value['gifts'] === undefined || Array.isArray(value['gifts'])) &&
    (value['loyaltyPointsWithAccount'] === undefined ||
      readNumber(value['loyaltyPointsWithAccount']) !== null) &&
    (value['welcomeBonusPoints'] === undefined || readNumber(value['welcomeBonusPoints']) !== null)
  );
}

/**
 * **Les commandes passées** — écrites au serveur, relues du navigateur.
 *
 * 🔴 **`place()` appelle `POST /orders` depuis le 2026-09-06.** Il fabriquait
 * une référence dans le navigateur et n'écrivait nulle part : tout ce que la
 * chaîne de prix avait construit — le devis serveur, le panier en base, les
 * prix résolus — s'arrêtait **une case avant** l'écriture. Le commentaire qui
 * tenait ici l'annonçait, et c'est ce qu'il annonçait qui est fait.
 *
 * ## Ce que le navigateur garde encore, et pourquoi
 *
 * La liste locale reste : c'est elle que la confirmation et « mon espace »
 * lisent, et elle porte le décompte tel que le client l'a vu — pas une
 * relecture. Le serveur, lui, est l'autorité sur le NUMÉRO et sur l'existence
 * de la commande. Un jour, `GET /orders/mine` remplacera cette liste ; ce
 * jour-là, la référence sera déjà la bonne.
 *
 * ## Ce qui échoue, et comment
 *
 * Un refus du serveur — heure limite dépassée, zone non livrée, SKU disparu —
 * **ne fige rien** : le panier reste plein, un message le dit, et le client peut
 * corriger. Vider le panier sur un échec serait lui faire perdre sa saisie pour
 * une raison qu'il n'a pas choisie.
 *
 * ## Le règlement n'est pas la passation
 *
 * 🔴 **La réponse portait une intention de paiement que personne ne lisait.**
 * Le serveur crée l'intention Stripe AVANT d'écrire la commande et la rend dans
 * `payment` ; `place()` n'en prenait que le numéro. Chaque commande client
 * partait donc en `pending` derrière une intention que rien ne présentait, et
 * l'écran suivant annonçait « c'est réglé ». Le règlement est désormais une
 * ÉTAPE — `/reglement/:id` — et la commande dit lequel des
 * trois états elle porte.
 */
@Injectable({ providedIn: 'root' })
export class ClientOrders {
  private readonly cart = inject(ClientCart);
  private readonly cartGift = inject(CartGift);
  private readonly order = inject(OrderContextStore);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly workspace = inject(ClientWorkspace);
  private readonly voucher = inject(VoucherChoice);
  private readonly commitment = inject(ClientBudgetCommitment);
  private readonly reference = inject(ClientExternalOrderNumber);
  private readonly separateInvoice = inject(ClientSeparateInvoice);
  private readonly note = inject(OrderNote);
  /** La case des CGV du panier : sa version part avec la commande, son refus la renouvelle. */
  private readonly salesTerms = inject(SalesTermsConsent);
  private readonly firm = inject(ClientCompany);
  private readonly checkoutConsent = inject(CheckoutConsent);
  private readonly locale = inject(ClientLocale);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly admission = inject(OrderAdmissionStore);
  private readonly points = inject(ServicePoints);
  private readonly shelfStock = inject(ShelfStockToday);

  /**
   * **Le dernier refus de la passation**, dit DANS le panier (RGAA 11.10,
   * lot A3) — `''` quand le serveur n'a pas de message sûr à dire, `null`
   * sans refus. Il était un toast : or le panier est un dialogue modal, et
   * fold rend `inert` tout ce qui l'entoure, toasts compris (vérifié dans
   * `fold-ng.mjs` 0.34.0 le 2026-10-26) — le refus s'affichait derrière le
   * voile sans être annoncé. Remis à `null` à chaque tentative.
   */
  private readonly lastRefusal = signal<string | null>(null);

  /**
   * Le dernier refus dit-il qu'un article est hors de l'opération vendue seule
   * aux particuliers ? Le panier le dit alors dans sa langue.
   */
  private readonly outsideOperation = signal(false);
  readonly refusedOutsideOperation = this.outsideOperation.asReadonly();

  /**
   * Le refus, ou le total refusé que le devis relu ne sait pas expliquer : le
   * serveur compose un autre total que son propre devis, et l'encadré de
   * l'écart (`TotalChangedCallout`) n'aurait rien à montrer. Le message du
   * serveur se dit alors comme un refus — sans quoi le clic paraît mort.
   */
  readonly refusal = computed<string | null>(() => {
    const refused = this.lastRefusal();
    if (refused !== null) {
      return refused;
    }
    const change = this.lastTotalChange();
    if (change === null || this.cart.pricing() !== 'ready') {
      return null;
    }
    return this.cart.totals().totalCents === change.before.totalCents ? change.message : null;
  });

  /**
   * **La commande déjà en vol** (le serveur refuse un second envoi de la même
   * clé), dite DANS le panier pour la même raison que le refus : c'était un
   * toast, inerte derrière le dialogue modal (lot A5). Ce n'est pas une panne :
   * le panier le dit en information. Remise à `null` à chaque tentative.
   */
  private readonly lastInFlight = signal<string | null>(null);
  readonly inFlight = this.lastInFlight.asReadonly();

  /**
   * **Le total qui a changé à la passation** (T3) — `null` sans refus de ce
   * genre. Le panier redemande son devis et compare, terme à terme, celui-ci
   * au nouveau (`TotalChangedCallout`). Remis à `null` à chaque tentative.
   */
  private readonly lastTotalChange = signal<SeenTotalChange | null>(null);
  readonly totalChange = this.lastTotalChange.asReadonly();

  /** Les commandes gardées pour l'espace COURANT — vide tant qu'il n'est pas connu. */
  private readonly placed = signal<readonly PlacedOrder[]>([]);

  constructor() {
    effect(() => {
      const current = this.workspace.current();
      if (current === null) {
        return;
      }
      untracked(() => {
        adoptLegacy(current);
        this.placed.set(readLocal(ordersKey(current), parseOrders) ?? []);
      });
    });
  }

  /** Le paiement de la commande tout juste passée (voir `HeldOrderPayment`). */
  private readonly intent = inject(HeldOrderPayment).intent;

  /** La dernière passée — celle que la confirmation montre. */
  readonly latest = computed<PlacedOrder | null>(() => this.placed()[0] ?? null);

  readonly all = this.placed.asReadonly();

  /**
   * **La clé de la tentative en cours**, fabriquée une fois puis relue.
   *
   * Elle ne se régénère PAS à chaque appel : c'est ce qui fait qu'un double
   * clic, un rejeu réseau ou un retour arrière sont reconnus comme la même
   * tentative — et qu'un panier corrigé, lui, part sous la même clé mais avec
   * une empreinte différente, que le serveur refuse plutôt que d'honorer.
   */
  private attemptKey(workspace: string, voucherId: string | null = null): string {
    const slot = voucherAttemptKeyOf(workspace, voucherId);
    const held = readLocal(slot, readString);
    if (held !== null) {
      return held;
    }
    const fresh = crypto.randomUUID();
    writeLocal(slot, fresh);
    return fresh;
  }

  /**
   * Fige le panier en commande, puis le VIDE : la commande EXISTE au serveur,
   * même si elle reste à régler. Rend `null` quand il n'y a rien à figer — un
   * panier vide ou un mode de service perdu ne font pas une commande.
   *
   * Le panier est vidé avant le paiement, et c'est le bon ordre : ce qui a été
   * commandé n'est plus « en cours d'achat ». Un paiement abandonné laisse une
   * commande à régler, pas un panier fantôme qu'on repasserait en double.
   */
  /**
   * @param settlement comment le client veut régler, ou `null` = le serveur
   *   décide (au compte si des termes lui ont été accordés, par carte sinon).
   *   Payer comptant reste toujours possible, y compris pour un compte au
   *   mensuel : c'est une facilité, pas une obligation.
   */
  async place(settlement: OrderSettlement | null = null): Promise<PlacedOrder | null> {
    this.lastRefusal.set(null);
    this.lastInFlight.set(null);
    this.lastTotalChange.set(null);
    this.cartGift.attempt();
    const service = this.order.choice();
    const lines = this.cart.lines();
    // L'espace est CAPTURÉ ici : c'est celui dans lequel le client a composé et
    // cliqué, et c'est sous lui que la tentative et la commande se rangent.
    // Inconnu, `/me` n'a pas répondu — l'intercepteur ne déclarerait rien.
    const workspace = this.workspace.current();
    // Le bon choisi, capturé au clic comme l'espace. `null` hors espace
    // personnel : `VoucherChoice` ne le propose qu'au particulier.
    const voucherId = this.voucher.selected();
    if (service === null || lines.length === 0 || workspace === null) {
      return null;
    }
    // Le devis AFFICHÉ au clic (le « devis A » du plan) : son TTC part comme
    // total vu, et c'est à lui que le panier comparera un devis neuf si le
    // serveur répond que le total a changé (T3). Le panier ne laisse pas
    // cliquer pendant qu'un devis est en vol (`cart-dialog`, `blockReason`).
    const seen = this.cart.totals();
    // Le cadeau affiché avec ce devis : la passation refuse s'il ne tient plus.
    const gift = this.cartGift.line();
    const expectedGift = this.cartGift.expected();
    // Le bon de commande d'un organisme public, capturé au clic comme l'espace :
    // vide pour tout autre payeur.
    const commitment = this.commitment.payloadFor(workspace);
    // La référence de commande du client, capturée au clic comme l'engagement :
    // vide pour une société qui n'en donne pas.
    const reference = this.reference.payloadFor(workspace);
    // La facture à part, capturée de même : seulement avec le règlement au compte.
    const separate = this.separateInvoice.payloadFor(workspace, settlement);
    const placed = await this.send(service, lines, settlement, workspace, voucherId, seen, {
      ...commitment,
      ...reference,
      ...separate,
      ...expectedGift,
    });
    if (placed === null) {
      return null;
    }
    const payment = placed.payment ?? null;
    const order: PlacedOrder = {
      id: placed.id,
      // Le numéro du SERVEUR, jamais un compteur local. C'est celui qu'un
      // client lira au téléphone et celui que la production imprimera.
      reference: placed.orderNumber,
      service,
      lines: lines.map((line) => ({
        name: line.product.name,
        quantity: line.quantity,
        ...(isSoldByWeight(line.product) ? { saleUnit: 'weight' as const } : {}),
        // FIGÉ à la passation, en centimes HORS TAXE : une commande passée doit
        // dire le prix qu'elle a coûté, pas celui que le catalogue affiche
        // aujourd'hui. C'est le même raisonnement — et la même unité — que le
        // serveur applique à sa ligne de commande.
        unitPriceCents: unitPriceCents(line.product.unitPriceMillicents),
      })),
      pieces: this.cart.count(),
      ...placedGiftsOf(gift),
      totals: this.cart.totals(),
      // Pas d'intention = rien à encaisser au checkout : la commande part au
      // compte de la société, ou son total est nul. C'est le serveur qui en
      // décide, jamais l'écran.
      settlement: payment === null ? 'not_required' : 'due',
      onAccount: placed.settlement === 'account',
      inHouse: placed.settlement === 'in_house',
      ...shownCommitmentOf(commitment.budgetCommitment),
      ...reference,
      ...(placed.separateInvoice === true ? { separateInvoice: true as const } : {}),
    };
    this.commitment.forget(workspace);
    this.reference.forget(workspace);
    this.separateInvoice.forget(workspace);
    this.note.forget();
    this.intent.set(payment === null ? null : { orderId: placed.id, payment });
    // La tentative est close : la commande suivante en ouvrira une autre. Gardée
    // au-delà, elle ferait rendre CETTE commande au prochain panier.
    clearLocal(attemptKeyOf(workspace));
    clearLocal(voucherAttemptKeyOf(workspace, voucherId));
    const kept = [order, ...(readLocal(ordersKey(workspace), parseOrders) ?? [])];
    writeLocal(ordersKey(workspace), kept);
    if (voucherId !== null) {
      // Le bon est désormais « utilisé sur CMD-… » : le choix revient à aucun,
      // et « Ma fidélité » est relue (plan des points, E2.3).
      void this.voucher.release();
    }
    // Une bascule pendant la passation : la commande est rangée dans SON espace,
    // et ni la liste ni le panier de l'espace où l'on est passé n'en sont touchés.
    if (this.workspace.current() === workspace) {
      this.placed.set(kept);
      this.settleCart(workspace, placed.id, payment !== null);
    }
    return order;
  }

  /**
   * **Passe la commande d'un visiteur sans compte** — `POST /shop/orders`, plan
   * `documentation/commandes/passation/architecture-commande-sans-compte.md`, lot C.
   *
   * ## Pourquoi une seconde voie, et pas un paramètre de {@link place}
   *
   * Parce que le chemin connecté marche, et que trois de ses mécanismes n'ont
   * ici aucun sens : il n'y a **pas de jeton** (la route est publique), **pas
   * d'espace de travail** (on n'appartient à aucune société), et **pas de
   * règlement à choisir** (c'est la carte, toujours — il n'y a pas de crédit à
   * accorder à un panier). Les faire cohabiter dans {@link place} aurait mis
   * trois branches dans le chemin que tous les clients pro empruntent.
   *
   * ## L'espace fictif
   *
   * 🔴 Les commandes gardées et la clé de tentative sont rangées **par espace**
   * (`ordersKey`), et un visiteur n'en a aucun. On lui en donne un, constant :
   * {@link GUEST_WORKSPACE}. Sans lui, l'écran de confirmation lirait une liste
   * vide et renverrait au rayon — la commande existerait au serveur, et l'écran
   * dirait qu'il ne s'est rien passé.
   *
   * ⚠️ Cet espace n'est **pas** une identité : il ne nomme personne, ne voyage
   * jamais au serveur, et sert uniquement de tiroir dans ce navigateur.
   *
   * @returns la commande passée, ou `null` — le refus a déjà été dit.
   */
  async placeAsGuest(buyer: GuestBuyerPayload): Promise<PlacedOrder | null> {
    this.lastRefusal.set(null);
    this.lastInFlight.set(null);
    this.lastTotalChange.set(null);
    this.cartGift.attempt();
    const service = this.order.choice();
    const lines = this.cart.lines();
    if (service === null || lines.length === 0) {
      return null;
    }
    // Le devis et le cadeau affichés au clic — cf. `place`.
    const seen = this.cart.totals();
    const gift = this.cartGift.line();
    const payload: PlaceShopOrderPayload = {
      ...guestContentOf(
        service,
        lines,
        this.attemptKey(GUEST_WORKSPACE),
        this.locale.current(),
        this.note.payload(),
      ),
      salesTerms: this.salesTerms.accepted(),
      ...this.marketingConsent(),
      expectedTotalCents: seen.totalCents,
      ...this.cartGift.expected(),
      buyer,
    };
    const placed = await this.sendAsGuest(payload, seen);
    if (placed === null) {
      return null;
    }
    const order = this.rememberGuest(placed, service, lines, gift);
    this.note.forget();
    return order;
  }

  /**
   * L'envoi public : **aucun en-tête**, ni jeton ni espace.
   *
   * Les deux seraient au mieux inutiles — la route est `@Public()` — et au pire
   * trompeurs : un en-tête d'espace sur une commande qui n'appartient à aucune
   * société ferait croire à une appartenance que rien n'établit.
   */
  /**
   * La réponse à la case des offres, en champ du corps — omise si la case n'a
   * pas paru. Elle n'entre pas dans l'empreinte d'idempotence (règle 21).
   */
  private marketingConsent(): { marketingConsent?: SocietyConsentAnswer } {
    const answer = this.checkoutConsent.answer();
    return answer === undefined ? {} : { marketingConsent: answer };
  }

  private async sendAsGuest(
    payload: PlaceShopOrderPayload,
    seen: ShopQuoteView,
  ): Promise<PlacedOrderResponse | null> {
    try {
      return await firstValueFrom(
        this.http.post<PlacedOrderResponse>(`${AUTH_CONFIG.apiBaseUrl}/shop/orders`, payload),
      );
    } catch (error) {
      // Même lecture que le chemin connecté : une commande déjà en vol n'est pas
      // une panne, et l'annoncer comme telle inquiéterait au pire moment.
      if (httpErrorCode(error) === IN_FLIGHT) {
        this.lastInFlight.set(httpErrorMessage(error, ''));
        return null;
      }
      if (this.salesTermsOutdated(error) || this.totalChanged(error, seen, null)) {
        return null;
      }
      if (await this.giftRanOut(error, seen)) {
        return null;
      }
      if (httpErrorCode(error) === KEY_REUSED) {
        clearLocal(attemptKeyOf(GUEST_WORKSPACE));
      }
      this.refuse(error);
      return null;
    }
  }

  /** Range la commande du visiteur dans son tiroir, et vide le panier. */
  private rememberGuest(
    placed: PlacedOrderResponse,
    service: ServiceChoice,
    lines: readonly {
      product: { name: string; unitPriceMillicents: number } & SaleTerms;
      quantity: number;
    }[],
    gift: CartGiftLine | null,
  ): PlacedOrder {
    const payment = placed.payment ?? null;
    const order: PlacedOrder = {
      id: placed.id,
      reference: placed.orderNumber,
      service,
      lines: lines.map((line) => ({
        name: line.product.name,
        quantity: line.quantity,
        ...(isSoldByWeight(line.product) ? { saleUnit: 'weight' as const } : {}),
        unitPriceCents: unitPriceCents(line.product.unitPriceMillicents),
      })),
      pieces: this.cart.count(),
      ...placedGiftsOf(gift),
      totals: this.cart.totals(),
      // `due` dès qu'il y a une intention : la commande publique se règle par
      // carte, et le serveur n'en rend aucune sur un total nul.
      settlement: payment === null ? 'not_required' : 'due',
      ...pointsWithAccountOf(placed),
      ...welcomeBonusOf(placed),
    };
    // 🔴 **L'INTENTION EST GARDÉE, et c'est ce qui rend le règlement possible
    // sans compte.** `POST /shop/orders` la rend avec la commande ; gardée ici,
    // `paymentFor` la restitue telle quelle et n'appelle JAMAIS
    // `GET /orders/:id/payment` — une route murée, inatteignable à un visiteur.
    //
    // ⚠️ Elle ne survit pas à un rechargement, et c'est délibéré : un secret de
    // paiement n'a rien à faire dans le stockage du navigateur. Rouvrir
    // l'adresse de règlement plus tard mène donc à « indisponible », et la
    // confirmation dit alors la vérité — la commande est enregistrée, le
    // règlement reste dû.
    this.intent.set(payment === null ? null : { orderId: placed.id, payment });
    clearLocal(attemptKeyOf(GUEST_WORKSPACE));
    const kept = [order, ...(readLocal(ordersKey(GUEST_WORKSPACE), parseOrders) ?? [])];
    writeLocal(ordersKey(GUEST_WORKSPACE), kept);
    // Posé SANS condition, contrairement au chemin connecté : l'espace courant
    // d'un visiteur est `null`, donc aucune comparaison ne passerait — et la
    // confirmation n'aurait rien à montrer.
    this.placed.set(kept);
    this.settleCart(GUEST_WORKSPACE, placed.id, payment !== null);
    return order;
  }

  /**
   * De quoi régler cette commande-ci : l'intention gardée si c'est la bonne,
   * sinon celle que le serveur veut bien redonner.
   *
   * `null` = le serveur REFUSE (4xx) : elle n'attend aucun règlement en ligne
   * — déjà réglée, portée au compte, annulée, intention close, ou introuvable.
   * Dans tous ces cas il n'y a pas de carte à demander.
   *
   * 🔴 **Une panne se relance**, elle ne rend pas `null` : un réseau coupé ou un
   * 5xx ne dit rien de la commande. Les confondre faisait dire à l'écran « cette
   * commande n'attend plus de paiement » pendant une simple coupure (constaté le
   * 2026-09-26, en relisant l'état « clos » de l'écran de règlement).
   *
   * @throws l'erreur d'origine, quand ce n'est pas un refus du serveur.
   */
  async paymentFor(orderId: string): Promise<OrderPaymentIntent | null> {
    const held = this.intent();
    if (held !== null && held.orderId === orderId) {
      return held.payment;
    }
    if (!this.auth.isAuthenticated()) {
      return null;
    }
    try {
      return await firstValueFrom(
        this.auth
          .accessToken$()
          .pipe(
            switchMap((token) =>
              this.http.get<OrderPaymentIntent>(
                `${AUTH_CONFIG.apiBaseUrl}/orders/${orderId}/payment`,
                { headers: { Authorization: `Bearer ${token}` } },
              ),
            ),
          ),
      );
    } catch (error) {
      // Un refus n'est pas une panne : le serveur dit « cette commande n'attend
      // aucun règlement en ligne » exactement comme il dirait « je ne la
      // connais pas ». Aucun toast — l'écran de règlement le dit lui-même.
      if (isServerRefusal(error)) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Le règlement a abouti — Stripe a rendu `succeeded`.
   *
   * ⚠️ **C'est un écho, pas l'autorité.** Le passage en `paid` de NOTRE base est
   * écrit par le webhook Stripe, seul témoin qui ne dépend pas du navigateur du
   * client. Ce que cette méthode change est ce que CET écran a le droit de dire.
   */
  markPaid(orderId: string): void {
    this.intent.set(null);
    for (const workspace of [this.workspace.current() ?? GUEST_WORKSPACE, GUEST_WORKSPACE]) {
      if (readAwaiting(workspace) === orderId) {
        clearLocal(cartAwaitingKeyOf(workspace));
        this.cart.clear();
        // La commande est faite : la suivante repart de zéro (Hugo, 2026-10-11).
        this.order.choice.set(null);
      }
    }
    this.placed.update((all) =>
      all.map((order) => (order.id === orderId ? { ...order, settlement: 'paid' } : order)),
    );
    const current = this.workspace.current();
    if (current !== null) {
      writeLocal(ordersKey(current), this.placed());
    }
  }

  /**
   * **La commande est abandonnée** : on repart de zéro (Hugo, 2026-10-11 :
   * « abandonner ma commande devrait nettoyer le panier et le choix heure et
   * acheminement »).
   *
   * Le panier gardé en attente de CE règlement se vide, et le lieu et l'heure
   * s'oublient : les reproposer ferait recomposer, sans le dire, la commande
   * qu'on vient de quitter. Un panier qui n'attendait pas cette commande-là
   * n'est pas touché.
   */
  forgetAbandoned(orderId: string): void {
    this.intent.set(null);
    for (const workspace of [this.workspace.current() ?? GUEST_WORKSPACE, GUEST_WORKSPACE]) {
      if (readAwaiting(workspace) === orderId) {
        clearLocal(cartAwaitingKeyOf(workspace));
        this.cart.clear();
        this.order.choice.set(null);
      }
    }
  }

  /**
   * À la passation : vide le panier si rien n'est à encaisser, sinon le garde
   * en attente du paiement de cette commande (cf. `CART_AWAITING_KEY`).
   */
  private settleCart(workspace: string, orderId: string, due: boolean): void {
    // La commande existe : la case des offres a été posée, elle revient vide.
    this.checkoutConsent.reset();
    if (due) {
      writeLocal(cartAwaitingKeyOf(workspace), orderId);
      return;
    }
    clearLocal(cartAwaitingKeyOf(workspace));
    this.cart.clear();
    // Rien à encaisser : la commande est faite, et la suivante repart de zéro —
    // lieu et heure compris (Hugo, 2026-10-11).
    this.order.choice.set(null);
  }

  /**
   * L'appel, et son refus rendu lisible.
   *
   * `null` couvre les deux façons de ne pas commander : ne pas être reconnu, et
   * être refusé. Les deux laissent le panier intact — la seconde surtout, parce
   * qu'elle est corrigeable.
   */
  private async send(
    service: ServiceChoice,
    lines: readonly {
      product: { sku: string } & SaleTerms;
      quantity: number;
      saleUnit?: OrderSaleUnit;
    }[],
    settlement: OrderSettlement | null,
    workspace: string,
    voucherId: string | null,
    seen: ShopQuoteView,
    extras: {
      readonly budgetCommitment?: BudgetCommitmentView;
      readonly externalOrderNumber?: string;
      readonly separateInvoice?: true;
    } & ExpectedGiftFields,
  ): Promise<PlacedOrderResponse | null> {
    if (!this.auth.isAuthenticated()) {
      // Pas un échec : une étape. L'écran envoie se connecter, et le panier
      // survit — il vit en base pour qui a déjà un compte.
      return null;
    }
    const payload: PlaceOrderPayload = {
      ...payloadOf(
        service,
        lines,
        this.attemptKey(workspace, voucherId),
        settlement,
        this.locale.current(),
        this.note.payload(),
      ),
      // La version des CGV cochée au panier, `null` s'il n'y avait rien à cocher.
      // Un payeur interne accepte les CGV d'office : le serveur les fige.
      salesTerms: payerIsInHouse(this.firm.company()) ? null : this.salesTerms.accepted(),
      // La case des offres, seulement si elle a paru (lot C2, règle 17).
      ...this.marketingConsent(),
      // Omis sans bon, jamais `null` : le contrat le déclare facultatif.
      ...(voucherId === null ? {} : { voucherId }),
      // Le TTC du devis affiché : la passation refuse un autre total (T3).
      expectedTotalCents: seen.totalCents,
      // L'engagement d'un organisme public, la référence de commande d'une
      // société qui en donne, la facture à part demandée ; omis sinon.
      ...extras,
    };
    try {
      return await firstValueFrom(
        this.auth.accessToken$().pipe(
          switchMap((token) =>
            // L'espace capturé au clic, posé ici : l'intercepteur lirait celui
            // du moment de l'envoi, après l'arrivée du jeton.
            this.http.post<PlacedOrderResponse>(`${AUTH_CONFIG.apiBaseUrl}/orders`, payload, {
              headers: { Authorization: `Bearer ${token}`, [WORKSPACE_HEADER]: workspace },
            }),
          ),
        ),
      );
    } catch (error) {
      // 🔴 **Une commande déjà en vol n'est pas une panne.** Le serveur refuse
      // un second appel portant la même clé, et c'est le dispositif qui marche :
      // afficher « la commande n'a pas pu être passée » au client dont la
      // commande est précisément en train de partir serait le pire moment pour
      // l'inquiéter. Le CODE se branche, le message s'affiche.
      if (httpErrorCode(error) === IN_FLIGHT) {
        this.lastInFlight.set(httpErrorMessage(error, ''));
        return null;
      }
      if (this.salesTermsOutdated(error) || this.totalChanged(error, seen, settlement)) {
        return null;
      }
      if (await this.giftRanOut(error, seen)) {
        return null;
      }
      if (httpErrorCode(error) === KEY_REUSED) {
        clearLocal(attemptKeyOf(workspace));
        clearLocal(voucherAttemptKeyOf(workspace, voucherId));
      }
      // `NotifyService.error` filtre déjà l'enveloppe : le message du serveur
      // quand il est sûr, ce repli sinon. Jamais un détail interne.
      this.refuse(error);
      if (httpErrorCode(error) === SEPARATE_INVOICE_NOT_ACCEPTED) {
        // La clé de tentative est GARDÉE : le choix est hors de l'empreinte
        // d'idempotence, l'envoi suivant reste la même commande.
        this.separateInvoice.refused(workspace);
      }
      if (voucherId !== null && httpErrorCode(error)?.startsWith(LOYALTY_REFUSAL_PREFIX) === true) {
        // Le bon est refusé (expiré, déjà utilisé, pris par un autre onglet) :
        // le message du serveur est dit, le choix revient à « aucun », la liste
        // est relue (plan des points, E2.2).
        void this.voucher.release();
      }
      return null;
    }
  }

  /**
   * Les CGV ont changé depuis l'affichage du panier (409) : la case se
   * décoche, le texte se relit, et le panier le dit dans SA langue — pas de
   * bulle en plus du message à l'endroit où l'on recoche.
   */
  /** Garde le refus pour le panier ; le message du serveur seulement s'il est sûr. */
  private refuse(error: unknown): void {
    if (isDevMode()) {
      console.error('[commande] passation refusée', error);
    }
    this.lastRefusal.set(httpErrorMessage(error, ''));
    const outside = httpErrorCode(error) === OUTSIDE_PUBLIC_OPERATION;
    this.outsideOperation.set(outside);
    if (outside) {
      // Le choix de l'équipe a changé sous un panier ouvert : réglage et
      // catalogue relus, le panier met de côté ce qui n'est plus en vente.
      void this.admission.reload();
      void this.catalogue.reread();
    }
    // La journée précède le premier jour commandable (lot J4) : le message du
    // serveur nomme la date ; l'admission relue la pose, et le jour retenu y
    // est ramené.
    if (httpErrorCode(error) === SERVICE_DAY_BEFORE_FIRST_ORDERABLE_DAY) {
      void this.admission.reload();
    }
    // Un refus du circuit du jour J (lot L7) : la vitrine ou les créneaux
    // d'aujourd'hui ont bougé depuis la lecture des jours. Le message du
    // serveur dit le cas et le geste ; les jours se relisent, pour que le
    // choix ne propose plus « Aujourd'hui » là où la passation vient de le
    // refuser.
    if (isShelfRefusal(httpErrorCode(error))) {
      this.points.refreshDaysNow();
      // Le reste par article aussi : la vignette ne promet plus ce qui est parti.
      this.shelfStock.refresh();
    }
  }

  /**
   * **Le total a changé depuis le devis affiché** (409, T3) : pas une panne,
   * un écart à montrer. Le devis se redemande, et le panier dira, terme à
   * terme, ce qui a bougé — le message du serveur ne nomme que les deux
   * montants. Rien n'est écrit au serveur : la même clé repartira.
   */
  private totalChanged(
    error: unknown,
    seen: ShopQuoteView,
    settlement: OrderSettlement | null,
  ): boolean {
    if (httpErrorCode(error) !== ORDER_TOTAL_CHANGED) {
      return false;
    }
    this.lastTotalChange.set({ before: seen, settlement, message: httpErrorMessage(error, '') });
    this.cart.requote();
    return true;
  }

  /**
   * **Le cadeau montré ne tient plus** (409, C6) : le panier retire la ligne,
   * relit offres et devis, le dit
   * (`GiftExhaustedCallout`), et attend un second geste.
   *
   * Le code vient du baril de `@lfd/contracts`, chargé à la demande : aucun
   * sous-chemin sans zod ne l'exporte (vérifié le 2026-12-25), et ce service est
   * au démarrage. Il ne se charge que sur un 409 et pour un panier qui montrait
   * un cadeau ; injoignable, le refus se dit avec la phrase du serveur.
   */
  private async giftRanOut(error: unknown, seen: ShopQuoteView): Promise<boolean> {
    if (!isConflict(error) || quotedGiftsOf(seen).length === 0) {
      return false;
    }
    const contracts = await import('@lfd/contracts').catch(() => null);
    if (contracts === null || httpErrorCode(error) !== contracts.ORDER_GIFT_EXHAUSTED) {
      return false;
    }
    this.cartGift.exhausted();
    return true;
  }

  /** « Modifier mon panier » : l'écart n'est plus à confirmer. */
  dismissTotalChange(): void {
    this.lastTotalChange.set(null);
  }

  private salesTermsOutdated(error: unknown): boolean {
    if (httpErrorCode(error) !== SALES_TERMS_OUTDATED) {
      return false;
    }
    this.salesTerms.renew();
    return true;
  }
}

/**
 * Le choix de service, traduit en charge de commande.
 *
 * 🔴 **Des faits, jamais des libellés.** `place`, `at` et `slot` sont des mots
 * d'écran : ils ne partent pas. Ce qui part est ce que le serveur sait
 * recouper — un identifiant de point, une adresse complète, une journée.
 *
 * C'est le même parti que `ShopQuoteFulfillment` a pris pour l'argent : le
 * front n'envoie pas un montant, il envoie une identité. Ici il n'envoie pas
 * « au Labo, 7 h – 8 h », il envoie le point et la date.
 *
 * 🔴 **La fenêtre part TOUJOURS** (Hugo, 2026-10-14 : « pas de commande sans
 * créneau »), retrait comme livraison : celle que le client a choisie dans le
 * dialogue. Elle était omise quand le carnet la fournissait, et le serveur la
 * reprenait en silence — c'est ce qui est interdit. Un choix relu du
 * navigateur sans fenêtre (posé avant) part à `null` et se fait refuser au
 * serveur ; le panier ne laisse de toute façon pas « Régler » sans elle
 * (`cart-dialog`, `slotMissing`).
 */
function payloadOf(
  service: ServiceChoice,
  lines: readonly {
    product: { sku: string } & SaleTerms;
    quantity: number;
    saleUnit?: OrderSaleUnit;
    /** Les options choisies (« dont 2 tranchés ») ; absentes = aucune. */
    optionChoices?: readonly LineOptionChoice[];
  }[],
  idempotencyKey: string,
  settlement: OrderSettlement | null,
  locale: LocaleCode,
  note: string,
): Omit<PlaceOrderPayload, 'salesTerms' | 'expectedTotalCents'> {
  return {
    // 🔴 **Plus de `companyId` ici, et ce n'est plus au navigateur d'en parler.**
    //
    // Il envoyait `null` — « zéro friction : la commande appartient au client,
    // pas à une société » —, si bien qu'un compte sous mercuriale payait le
    // tarif public jusque sur sa facture. Le champ a quitté le contrat le
    // 2026-09-08 : la société est résolue au SERVEUR, depuis les rattachements
    // du demandeur. Le front n'a plus à choisir, et ne peut plus se tromper.
    //
    // Le règlement, lui, se déclare : `null` = le serveur décide comme avant
    // (au compte si les termes sont accordés, par carte sinon).
    settlement,
    // La clé voyage dans le CORPS et non dans un en-tête : au contrat, un appel
    // sans clé est inexprimable — ni le compilateur ni Zod ne le laissent
    // passer. Un en-tête facultatif n'aurait protégé que les appelants qui y
    // pensent, et c'est le navigateur qu'il fallait protéger.
    idempotencyKey,
    // La langue de l'interface AU MOMENT du clic (lot A3 des audiences) : la
    // commande la garde, la personne non. Elle sert à estimer le profil de
    // séjour, en agrégé seulement.
    locale,
    // Le mot du client, saisi au panier : l'équipe le lit sur la commande.
    note,
    // Une ligne au poids dit son unité : sans elle, le serveur lirait des pièces.
    // Et c'est l'unité FIGÉE à l'ajout qui part (`saisir-un-prix.md`, § 3).
    lines: lines.map((line) =>
      requestedLine(
        line.product.sku,
        line.quantity,
        lineTermsOf(line.saleUnit, line.product),
        line.optionChoices,
      ),
    ),
    ...serviceContentOf(service),
  };
}

/**
 * **L'acheminement d'un choix de service**, en champs du panier
 * (`orderContentShape`) — partagé par la passation et par la modification
 * d'une commande (voir `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »), pour que les
 * deux ne divergent pas sur un champ.
 */
export function serviceContentOf(service: ServiceChoice) {
  const common = {
    requestedDeliveryDate: service.date,
    // L'adresse du CARNET choisie, que le serveur confirme sous le mur de la
    // société. Régression : elle partait à `null` en dur pour toutes les
    // commandes, et la feuille de route ne reliait aucune livraison de la
    // boutique à son carnet (corrigé le 2026-09-29).
    deliveryAddressId: service.mode === 'delivery' ? service.deliveryAddressId : null,
    requestedWindow: service.window,
  };
  if (service.mode === 'pickup') {
    return {
      ...common,
      fulfillmentMethod: 'pickup' as const,
      pickupAddressId: service.pickupAddressId,
      deliveryAddress: null,
    };
  }
  return {
    ...common,
    fulfillmentMethod: 'delivery' as const,
    pickupAddressId: null,
    deliveryAddress: service.deliveryAddress,
  };
}

/**
 * Le même panier, **sans le règlement** — ce que `POST /shop/orders` attend.
 *
 * Il DÉRIVE de {@link payloadOf} au lieu de le recopier, et c'est tout l'objet
 * de cette fonction : les deux surfaces décrivent le même panier
 * (`orderContentShape`, partagé au contrat), et deux constructions parallèles
 * auraient fini par diverger sur un champ — la tranche horaire omise d'un côté,
 * l'adresse du carnet de l'autre. L'écart entre les deux routes se lit alors
 * ici, en une ligne, plutôt que d'être à retrouver en comparant deux blocs.
 *
 * `settlement` est retiré parce qu'il est **inexprimable** sur la route
 * publique : une commande de visiteur se règle par carte, il n'y a pas de
 * crédit à accorder à un panier.
 */
function guestContentOf(
  service: ServiceChoice,
  lines: readonly {
    product: { sku: string } & SaleTerms;
    quantity: number;
    saleUnit?: OrderSaleUnit;
    /** Les options choisies (« dont 2 tranchés ») ; absentes = aucune. */
    optionChoices?: readonly LineOptionChoice[];
  }[],
  idempotencyKey: string,
  locale: LocaleCode,
  note: string,
): Omit<PlaceOrderPayload, 'settlement' | 'salesTerms' | 'expectedTotalCents'> {
  const { settlement, ...content } = payloadOf(service, lines, idempotencyKey, null, locale, note);
  // Un visiteur n'a pas de carnet : aucun identifiant d'adresse ne part d'ici,
  // quoi que porte le choix stocké.
  return { ...content, deliveryAddressId: null };
}

/** L'engagement à rappeler à la confirmation : seulement s'il dit quelque chose. */
function shownCommitmentOf(commitment: BudgetCommitmentView | undefined): {
  readonly budgetCommitment?: BudgetCommitmentView;
} {
  return commitment === undefined || (commitment.number === '' && commitment.serviceCode === '')
    ? {}
    : { budgetCommitment: commitment };
}

/** Le cadeau à garder avec la commande passée. */
function placedGiftsOf(gift: CartGiftLine | null): { readonly gifts?: readonly PlacedGift[] } {
  return gift === null ? {} : { gifts: [{ name: gift.name, quantity: gift.quantity }] };
}

function isConflict(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 409;
}

/** Le serveur a répondu, et il refuse : un 4xx. Un réseau coupé (0) ou un 5xx n'en est pas un. */
function isServerRefusal(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500;
}

/**
 * Les points qu'un compte aurait rapportés, gardés seulement s'il y en a :
 * `null`, zéro ou un champ absent ne disent rien à la confirmation.
 */
function pointsWithAccountOf(placed: PlacedOrderResponse): {
  readonly loyaltyPointsWithAccount?: number;
} {
  const points = placed.loyaltyPointsWithAccount ?? null;
  return points !== null && points > 0 ? { loyaltyPointsWithAccount: points } : {};
}

/** Le bonus de bienvenue annoncé, gardé seulement s'il y en a — même règle que les points. */
function welcomeBonusOf(placed: PlacedOrderResponse): { readonly welcomeBonusPoints?: number } {
  const points = placed.welcomeBonusPoints ?? null;
  return points !== null && points > 0 ? { welcomeBonusPoints: points } : {};
}
