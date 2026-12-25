import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import type {
  FulfillmentWindow,
  MyShopQuoteView,
  ShopQuoteFulfillment,
  ShopQuotePayload,
  ShopQuoteRemovedLineView,
  ShopQuoteView,
} from '@lfd/contracts';
// Valeur par le sous-chemin sans zod : chargé au démarrage (budget `cloudflare`).
import {
  DELIVERY_CLOSED_FOR_AUDIENCE,
  PICKUP_CLOSED_FOR_AUDIENCE,
} from '@lfd/contracts/shop-values';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import {
  catchError,
  debounce,
  distinctUntilChanged,
  of,
  timer,
  switchMap,
  tap,
  type Observable,
} from 'rxjs';

import { AUTH_CONFIG } from '../../auth/auth.config';
import { AuthFacade } from '../../auth/auth.facade';
import { WORKSPACE_HEADER } from '@lfd/contracts/workspace';
import { ClientContext } from '../client-context.service';
import { CartStore } from './cart.store';
import { OrderContextStore } from '../order-context.store';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { withoutGifts } from '../shop/gift-lines';
import { isLocked } from '../shop/locked-item';
import { lineTermsOf, requestedLine } from '../shop/sale-unit';
import { LOYALTY_REFUSAL_PREFIX, VoucherChoice } from './voucher-choice.service';

/**
 * L'accalmie au bout de laquelle on chiffre, en millisecondes.
 *
 * Un panier se compose par **salves** : on clique trois fois sur « + », on
 * corrige, on ajoute une seconde pièce. Chaque geste demandait son propre
 * aller-retour, et chacun coûte au serveur quatre lectures plus une résolution
 * de prix par ligne — sur une route **publique**, donc la surface la plus
 * exposée de l'API.
 *
 * 🔴 **La boutique attend moins que le back-office (300 ms) depuis le
 * 2026-11-06.** Le devis est 2,4× plus rapide depuis que l'API lit le
 * catalogue en mémoire (~337 ms → ~140 ms en production, M1b) : l'accalmie de
 * 300 ms était devenue la plus grosse part de l'attente du client. 200 ms
 * absorbent encore une salve de clics rapides sur « + ». Le back-office n'a
 * pas suivi : le commercial y lit le prix au téléphone, il ne clique pas en
 * rafale sous les yeux du client.
 */
export const QUOTE_DEBOUNCE_MS = 200;

/** Aucune ligne en attente — une seule instance, pour ne pas réveiller les lecteurs. */
const NO_SKUS: ReadonlySet<string> = new Set();

/** Le lecteur d'un visiteur non reconnu — la route publique. */
const VISITOR = 'visiteur';

/**
 * Où en est le décompte. `idle` = rien à chiffrer, le panier est vide.
 * `refused` = le serveur refuse ce panier tel quel, et {@link ShopQuote.refusal}
 * dit pourquoi.
 */
export type QuoteStatus = 'idle' | 'loading' | 'ready' | 'failed' | 'refused';

/**
 * Le repli quand le refus arrive sans message lisible. Le serveur en porte un
 * (plan remise et livraison par clientèle, D5) ; celui-ci ne sert qu'à ne pas
 * rester muet.
 */
const DELIVERY_CLOSED_FALLBACK =
  "La livraison n'est pas proposée pour cet espace. Choisissez le retrait.";

/** Le repli du refus d'un site réservé à l'autre clientèle (2026-10-15). */
const PICKUP_CLOSED_FALLBACK =
  "Ce point de retrait n'est pas ouvert à cet espace. Choisissez-en un autre.";

/** Les refus d'acheminement qui MONTRENT, au lieu de garder l'ancien décompte. */
const FULFILLMENT_REFUSALS: Readonly<Record<string, string>> = {
  [DELIVERY_CLOSED_FOR_AUDIENCE]: DELIVERY_CLOSED_FALLBACK,
  [PICKUP_CLOSED_FOR_AUDIENCE]: PICKUP_CLOSED_FALLBACK,
};

/**
 * Le préfixe des refus d'une opération datée (409) — pas encore ouverte, close,
 * article qu'aucune opération ne propose (D6 de
 * `architecture-operations-datees.md`). Leurs messages sont écrits en français
 * par le serveur, pour être montrés tels quels.
 *
 * Le préfixe plutôt que la liste : les codes vivent dans
 * `apps/lfd-api/src/lafoliecoffee/orders/domain/errors/order-operation-errors.ts`, et
 * aucun sous-chemin sans zod de `@lfd/contracts` ne les exporte (vérifié le
 * 2026-09-24) ; les recopier un à un en ferait une liste qui dérive.
 */
const OPERATION_REFUSAL_PREFIX = 'orders.operation.';

/**
 * Le préfixe des refus d'une LIGNE (400/409) — un poids hors du pas, sous le
 * minimum, au-delà de la garde (plan `vente-au-poids.md`, P3). Le
 * message du serveur nomme l'article et la règle : il se montre tel quel.
 */
const LINE_REFUSAL_PREFIX = 'orders.line.';

/**
 * Le refus d'un article hors de la carte du site (409, `carte-des-sites.md`
 * § 3.7) : le rayon l'a vu commandable, la carte a changé depuis. Le message du
 * serveur nomme l'article et le geste de sortie : il se montre tel quel.
 */
const ARTICLE_OFF_MENU = 'catalog.article_off_menu';

/** Le repli d'un refus hors carte sans message lisible. */
const OFF_MENU_REFUSAL_FALLBACK =
  "Un article du panier n'est pas ouvert à ce site par son compte principal.";

/** Le repli d'un refus d'opération sans message lisible. */
const OPERATION_REFUSAL_FALLBACK =
  "Un article du panier n'est vendu que pendant une opération qui n'est pas ouverte.";

/** Le décompte d'un panier vide — ce qu'on montre avant la première réponse. */
const EMPTY: ShopQuoteView = {
  lines: [],
  subtotalHtCents: 0,
  discountCents: 0,
  discountAdjustment: null,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  deliveryVatMode: 'standard',
  vat: [],
  pretaxCents: 0,
  totalCents: 0,
};

/**
 * **Le décompte du panier, tel que le SERVEUR le rend.**
 *
 * ## Ce qu'il remplace, et pourquoi ça ne pouvait pas rester
 *
 * Le panier calculait ses montants dans le navigateur : `prix × quantité`, une
 * remise en pourcentage tirée d'une maquette, des frais de zone en euros
 * flottants, et une TVA recalculée à côté de celle du serveur. Quatre nombres,
 * quatre occasions de diverger de la facture — et
 * `architecture-prix-boutique.md` §6 l'interdisait déjà par écrit :
 *
 * > le front **ne multiplie jamais**. Il demande une route qui résout chaque
 * > ligne à sa quantité réelle.
 *
 * La multiplication est exacte tant qu'aucun palier n'existe, et fausse **en
 * silence** le jour où un barème ouvert à tous est posé : elle continue de
 * rendre un nombre plausible.
 *
 * ## Ce qu'il ne décide pas
 *
 * Rien. Ni la remise, ni les frais, ni la TVA, ni l'arrondi. Il envoie des SKU,
 * des quantités et le service retenu ; il affiche ce qui revient. C'est la seule
 * forme qui garantit qu'un client voit ce qu'il paiera.
 *
 * ## Le dernier décompte reste affiché pendant qu'on en demande un autre
 *
 * Remettre les montants à zéro à chaque frappe ferait clignoter le total sous
 * les doigts. Le panier garde donc le dernier chiffre connu et signale par
 * {@link status} qu'il en attend un neuf — l'écran atténue, il ne vide pas.
 */
@Injectable({ providedIn: 'root' })
export class ShopQuote {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthFacade);
  private readonly store = inject(CartStore);
  private readonly order = inject(OrderContextStore);
  private readonly catalogue = inject(ShopCatalogue);
  private readonly context = inject(ClientContext);
  private readonly voucher = inject(VoucherChoice);

  private readonly view = signal<ShopQuoteView>(EMPTY);
  private readonly state = signal<QuoteStatus>('idle');
  private readonly refused = signal<string | null>(null);
  private readonly points = signal<number | null>(null);
  private readonly voucherEffect = signal(0);
  private readonly voucherRest = signal<number | null>(null);
  private readonly removed = signal<readonly ShopQuoteRemovedLineView[]>([]);
  /**
   * Chaque ligne du DERNIER décompte reçu, sous sa forme envoyée (SKU → ligne
   * sérialisée) — ce que {@link pendingSkus} compare à la clé courante.
   */
  private readonly quotedLines = signal<ReadonlyMap<string, string>>(new Map());
  /** Le lecteur du dernier décompte demandé — cf. la remise à zéro des points. */
  private lastReader: string | null = null;
  /** Le dernier changement de clé venait-il d'un autre lecteur ? Lu par l'attente. */
  private readerChanged = false;
  /** La clé précédente attendait-elle le catalogue ? Ce qui suit l'attente n'a pas de salve. */
  private waited = false;
  /**
   * Le tour du décompte : {@link refresh} l'avance pour redemander un panier
   * inchangé — après un refus `orders.total_changed`, c'est le serveur qui a
   * bougé, pas la clé (plan `le-prix-d-un-panier.md`, T3).
   */
  private readonly round = signal(0);

  readonly totals = this.view.asReadonly();
  readonly status = this.state.asReadonly();

  /**
   * Le refus du serveur à MONTRER, ou `null`.
   *
   * La livraison fermée à la clientèle (409 `DELIVERY_CLOSED_FOR_AUDIENCE`), le
   * retrait sur un site qui lui est fermé (409 `PICKUP_CLOSED_FOR_AUDIENCE`), et
   * les refus d'une opération datée (409 `orders.operation.*`). Tout autre échec reste un `failed` qui
   * garde le dernier décompte — celui-ci non : ses frais de coursier sont ceux
   * d'une livraison que la commande refusera.
   */
  readonly refusal = this.refused.asReadonly();

  /**
   * Les points que ce panier rapporterait, **tels que le serveur les compte**
   * (plan des points, E1.2) — par la même règle que le crédit. `null` sans
   * décompte connecté, programme fermé, espace société ou assiette vide.
   * Aucune règle recopiée ici : elle divergerait au premier changement
   * d'assiette.
   */
  readonly loyaltyPointsToEarn = this.points.asReadonly();

  /**
   * La baisse de TTC que le bon choisi obtient, **telle que le serveur l'a
   * ventilée** (plan des points, E2.1). Zéro sans bon. Elle ne se déduit pas
   * de la valeur HT du bon : ce serait une seconde règle d'arrondi.
   */
  readonly voucherTotalEffectCents = this.voucherEffect.asReadonly();

  /**
   * Ce qui restera du bon choisi après imputation, **tel que le serveur l'a
   * compté** (plan L6). `null` sans bon, sans reste, ou sans décompte connecté.
   */
  readonly voucherRemainderCents = this.voucherRest.asReadonly();

  /**
   * Les lignes que le serveur a RETIRÉES parce que l'article ne se vend plus
   * dans l'unité du panier (`saisir-un-prix.md`, § 3) — à dire
   * au client, qui l'ajoutera de nouveau. Une ligne rajoutée n'est plus citée.
   */
  readonly removedLines = computed(() => {
    const quantities = this.store.quantities();
    return this.removed().filter((line) => (quantities[line.sku] ?? 0) === 0);
  });

  /**
   * **Les lignes dont le montant affiché n'est plus le bon**, le temps qu'un
   * décompte revienne : celles dont la quantité (ou l'unité) a changé depuis
   * le dernier décompte reçu, et les lignes neuves. Vide hors attente — un
   * échec ou un refus ne laisse rien « en attente ».
   *
   * Déduit de la clé envoyée et des lignes du dernier décompte reçu, ici et
   * nulle part ailleurs : aucun montant n'est calculé, l'écran atténue
   * seulement le montant périmé (Hugo, 2026-11-06 — pas de montant optimiste).
   */
  readonly pendingSkus = computed<ReadonlySet<string>>(() => {
    if (this.state() !== 'loading') {
      return NO_SKUS;
    }
    const lines = linesOf(this.key());
    if (lines === null) {
      return NO_SKUS;
    }
    const quoted = this.quotedLines();
    return new Set(
      lines.filter((line) => quoted.get(line.sku) !== JSON.stringify(line)).map((l) => l.sku),
    );
  });

  /**
   * **Les remises à heures finies depuis le devis précédent**
   * (`documentation/promotions/promotions.md`, § 2.18) — dites plutôt
   * qu'un total qui change sans explication.
   */
  readonly endedDiscounts = computed(() => this.view().endedDiscounts ?? []);

  /**
   * **Ce qu'une connexion ouvrirait** (plan des promotions, § 8, lot L10) —
   * servi au seul devis anonyme ; `null` pour qui est déjà reconnu, même le
   * temps qu'un devis reconnu remplace l'anonyme.
   */
  readonly signInOffer = computed(() =>
    this.auth.isAuthenticated() ? null : (this.view().signInOffer ?? null),
  );

  /**
   * Ce dont le décompte dépend, et **rien d'autre**.
   *
   * Une clé plutôt que les signaux bruts : sans elle, tout changement du
   * contexte de commande — le nom du lieu, une note — relancerait une requête
   * qui rendrait exactement les mêmes nombres.
   *
   * Le créneau, lui, y est depuis le 2026-10-31 : une promotion jugée « au
   * créneau » (`promotions.md`, § 2.18) se chiffre sur lui, et le changer
   * redemande le décompte.
   */
  private readonly key = computed(() => {
    // `null` = le catalogue de l'espace affiché se lit encore : le décompte
    // ATTEND (lot d, 2026-11-05). Chiffrer le panier d'un espace avec les
    // lignes projetées par le catalogue d'un autre est ce que la brique
    // corrige ; et des lignes vides ici ne disent pas un panier vide.
    const catalogue = this.catalogue.status();
    const lines = catalogue === 'loading' || catalogue === 'idle' ? null : this.payloadLines();
    const service = this.fulfillmentOf();
    // L'espace est dans la clé : le même panier ne coûte pas pareil en perso et
    // sous la mercuriale d'une société, donc une bascule redemande le décompte.
    // `null` = reconnu, espace pas encore connu — cf. `ask`. L'espace MONTRÉ,
    // pas celui demandé : pendant une bascule, les lignes viennent du catalogue
    // de l'espace affiché, et le décompte doit être chiffré pour le même
    // (2026-11-05 — `ClientWorkspace.current()` passait à la cible dès le clic).
    const reader = this.auth.isAuthenticated() ? this.context.prefix() : VISITOR;
    // Le bon choisi change le décompte : il est dans la clé. `null` hors de
    // l'espace personnel — cf. `VoucherChoice.effective`.
    const voucher = this.voucher.selected();
    const slot = this.slotOf();
    const round = this.round();
    return JSON.stringify({ lines, service, reader, voucher, slot, round });
  });

  /**
   * **Redemande le décompte d'un panier inchangé** — la passation vient de
   * dire que le total a changé (409 `orders.total_changed`) : un prix, une
   * remise, des frais ou la surtaxe ont bougé au serveur. Le nouveau décompte
   * passe par le même chemin que les autres ({@link status} à `loading`, puis
   * `ready`), et c'est lui que le panier compare au précédent.
   */
  refresh(): void {
    this.round.update((round) => round + 1);
  }

  /**
   * Retire le cadeau du décompte affiché : la passation vient de dire
   * qu'elle ne tient plus. À 0 €, elle n'entre dans aucun montant — rien
   * d'autre ne bouge.
   */
  dropGift(): void {
    this.view.update(({ gifts: _gifts, ...view }) => ({
      ...view,
      lines: withoutGifts(view.lines),
    }));
  }

  constructor() {
    /**
     * **Une salve de gestes, un seul aller-retour.**
     *
     * Le décompte se redemandait à **chaque** changement de panier : six clics
     * sur « + » faisaient six appels, chacun coûtant quatre lectures et une
     * résolution de prix par ligne. C'est le multiplicateur qui compte le plus
     * ici — un facteur côté écran ne se rattrape pas en divisant une constante
     * côté serveur.
     *
     * - `distinctUntilChanged` sur la **clé** écarte ce qui ne change rien :
     *   reposer la même quantité, rouvrir le panier ;
     * - `debounceTime` écarte la **rafale** — seul l'état d'arrivée mérite un
     *   appel ;
     * - `switchMap` **annule** la requête en vol quand une nouvelle part : deux
     *   frappes rapprochées peuvent sinon revenir dans le désordre, et le panier
     *   afficherait le total de l'avant-dernier état.
     *
     * ⚠️ **Le dernier décompte reste AFFICHÉ pendant l'attente**, là où le
     * panier du back-office oublie le sien tout de suite. La divergence est
     * voulue : là-bas, un commercial lit le prix au téléphone, et un montant
     * périmé se prononce ; ici, c'est le client lui-même qui vient de cliquer,
     * il sait ce qu'il a changé, et vider le total sous ses doigts le ferait
     * clignoter à chaque pièce. L'état {@link status} dit qu'on en attend un
     * neuf ; l'écran atténue, il ne vide pas.
     */
    toObservable(this.key)
      .pipe(
        distinctUntilChanged(),
        tap((key) => {
          const lines = linesOf(key);
          this.state.set(lines !== null && lines.length === 0 ? 'idle' : 'loading');
          // Les points appartiennent au LECTEUR, pas au panier : après une
          // bascule d'espace, ceux du perso ne s'affichent pas un instant de
          // plus sous le décompte d'une société (Hugo, 2026-09-27 : « pas de
          // fidélité en pro »). Les montants, eux, restent — cf. plus haut.
          const reader = readerIn(key);
          // Une clé qui suit une attente du catalogue n'a pas de salve non plus.
          this.readerChanged = reader !== this.lastReader || this.waited;
          this.waited = lines === null;
          if (reader !== this.lastReader) {
            this.lastReader = reader;
            this.points.set(null);
            this.voucherEffect.set(0);
            this.voucherRest.set(null);
          }
        }),
        // Une salve de clics attend QUOTE_DEBOUNCE_MS ; un NOUVEAU lecteur
        // (chargement, bascule d'espace) n'a pas de salve à absorber, et
        // l'attente retardait d'autant le total et les suggestions qui
        // l'attendent (300 ms mesurées le 2026-11-05, plan de latence, L1).
        debounce(() => timer(this.readerChanged ? 0 : QUOTE_DEBOUNCE_MS)),
        switchMap((key) => this.ask(key)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  /**
   * L'appel, ou rien quand il n'y a rien à chiffrer.
   *
   * Un échec est un ÉTAT, pas une exception qu'on avale : le dernier décompte
   * connu reste à l'écran, et l'écran peut dire qu'il est vieux. `catchError`
   * rend un flux vivant plutôt que de le rompre — une erreur ne doit pas
   * éteindre le devis pour le reste de la session.
   */
  private ask(key: string) {
    const lines = linesOf(key);
    if (lines === null) {
      // Le catalogue de l'espace affiché se lit : son arrivée change la clé.
      return of(null);
    }
    if (lines.length === 0) {
      this.view.set(EMPTY);
      this.state.set('idle');
      this.refused.set(null);
      this.points.set(null);
      this.voucherEffect.set(0);
      this.voucherRest.set(null);
      return of(null);
    }
    if (readerIn(key) === null) {
      // Reconnu, espace inconnu : un décompte sans en-tête serait chiffré pour
      // l'espace que le serveur choisit. L'arrivée de l'espace change la clé.
      return of(null);
    }
    const voucherId = voucherIn(key);
    const slot = slotIn(key);
    const body: ShopQuotePayload = {
      lines,
      fulfillment: fulfillmentIn(key),
      // Omis sans bon, jamais `null` : le contrat le déclare facultatif.
      ...(voucherId === null ? {} : { voucherId }),
      // Les champs mêmes de la passation (`serviceContentOf`) ; omis sans créneau.
      ...(slot === null ? {} : slot),
    };
    return this.quoted(body, readerIn(key)).pipe(
      tap((view) => {
        this.dropRemoved(view.removedLines ?? []);
        this.view.set(view);
        this.quotedLines.set(new Map(lines.map((line) => [line.sku, JSON.stringify(line)])));
        // Le devis anonyme n'a pas la clé (absente, pas nulle).
        this.points.set('loyaltyPointsToEarn' in view ? view.loyaltyPointsToEarn : null);
        this.voucherEffect.set(
          'voucherTotalEffectCents' in view ? view.voucherTotalEffectCents : 0,
        );
        this.voucherRest.set('voucherRemainderCents' in view ? view.voucherRemainderCents : null);
        this.state.set('ready');
        this.refused.set(null);
      }),
      catchError((error: unknown) => {
        const fallback = FULFILLMENT_REFUSALS[httpErrorCode(error) ?? ''];
        if (fallback !== undefined) {
          // 🔴 Le dernier décompte NE reste PAS : il porte des frais de
          // coursier, ou la remise d'un site, que la commande refusera (plan D5 ;
          // site réservé à une clientèle, 2026-10-15).
          this.view.set(EMPTY);
          this.points.set(null);
          this.voucherEffect.set(0);
          this.voucherRest.set(null);
          this.state.set('refused');
          this.refused.set(httpErrorMessage(error, fallback));
          return of(null);
        }
        const code = httpErrorCode(error);
        if (voucherId !== null && code?.startsWith(LOYALTY_REFUSAL_PREFIX) === true) {
          // Le bon n'est plus utilisable (expiré, pris par un autre onglet) :
          // le choix revient à « aucun » et la liste est relue — la clé change,
          // et le décompte se redemande sans lui.
          void this.voucher.release();
          return of(null);
        }
        if (
          code === ARTICLE_OFF_MENU ||
          code?.startsWith(OPERATION_REFUSAL_PREFIX) === true ||
          code?.startsWith(LINE_REFUSAL_PREFIX) === true
        ) {
          // La commande refuserait ce panier tel quel : le décompte le dit
          // avant le règlement, avec le message du serveur (D6).
          this.view.set(EMPTY);
          this.points.set(null);
          this.voucherEffect.set(0);
          this.voucherRest.set(null);
          this.state.set('refused');
          this.refused.set(
            httpErrorMessage(
              error,
              code === ARTICLE_OFF_MENU ? OFF_MENU_REFUSAL_FALLBACK : OPERATION_REFUSAL_FALLBACK,
            ),
          );
          return of(null);
        }
        this.state.set('failed');
        return of(null);
      }),
    );
  }

  /**
   * Retire du panier les lignes que le serveur a écartées, et garde de quoi le
   * dire : sans cela, elles repartiraient à chaque devis, et le panier
   * afficherait une quantité dans une unité que l'article n'a plus.
   */
  private dropRemoved(lines: readonly ShopQuoteRemovedLineView[]): void {
    if (lines.length === 0) {
      return;
    }
    const known = new Set(lines.map((line) => line.sku));
    this.removed.update((current) => [...current.filter((line) => !known.has(line.sku)), ...lines]);
    for (const line of lines) {
      this.store.setQuantity(line.sku, 0);
    }
  }

  /**
   * **Le décompte, à la route qui correspond au lecteur.**
   *
   * Reconnu, on demande `POST /shop/quote/mine` : le serveur y résout la société
   * depuis les rattachements et applique le tarif négocié. Anonyme, la route
   * publique — c'est le parcours par défaut de la boutique, on visite d'abord.
   *
   * 🔴 Le panier doit annoncer ce qui sera FACTURÉ. Tant qu'il chiffrait au
   * tarif public, un compte sous mercuriale voyait un total qui n'était pas le
   * sien — l'écart était en sa faveur et silencieux, donc personne ne
   * réclamait, et rien de ce qu'on lui avait négocié ne lui était montré avant
   * la confirmation.
   */
  private quoted(
    body: ShopQuotePayload,
    reader: string | null,
  ): Observable<ShopQuoteView | MyShopQuoteView> {
    if (!this.auth.isAuthenticated()) {
      // Un bon appartient à une personne : la route anonyme le refuserait.
      const { voucherId, ...rest } = body;
      const anonymous: ShopQuotePayload = rest;
      return this.http.post<ShopQuoteView>(`${AUTH_CONFIG.apiBaseUrl}/shop/quote`, anonymous);
    }
    return this.auth.accessToken$().pipe(
      switchMap((token) =>
        this.http.post<MyShopQuoteView>(`${AUTH_CONFIG.apiBaseUrl}/shop/quote/mine`, body, {
          // L'en-tête vient de la clé, comme pour la brique : l'intercepteur
          // n'écrase pas un en-tête posé, et poserait sinon l'espace DEMANDÉ.
          headers: {
            Authorization: `Bearer ${token}`,
            ...(reader === null ? {} : { [WORKSPACE_HEADER]: reader }),
          },
        }),
      ),
    );
  }

  /**
   * Les lignes à chiffrer, dans l'ordre du rayon.
   *
   * Projetées à travers le catalogue pour la même raison que `ClientCart.lines`
   * : une référence retirée de la vente ne doit pas partir au serveur, qui la
   * refuserait et ferait échouer tout le décompte pour une ligne morte.
   */
  private payloadLines(): ShopQuotePayload['lines'] {
    const quantities = this.store.quantities();
    const units = this.store.units();
    const options = this.store.options();
    // L'unité FIGÉE à l'ajout, jamais celle du catalogue d'aujourd'hui : c'est
    // le serveur qui dit qu'elle a changé, et retire la ligne.
    return (
      this.catalogue
        .items()
        // Un article verrouillé (réservé à un autre compte, L3) ne part pas :
        // le serveur refuserait tout le décompte pour lui.
        .filter((item) => (quantities[item.sku] ?? 0) > 0 && !isLocked(item))
        .map((item) =>
          requestedLine(
            item.sku,
            quantities[item.sku] ?? 0,
            lineTermsOf(units[item.sku], item),
            options[item.sku],
          ),
        )
    );
  }

  private slotOf(): QuoteSlot | null {
    const choice = this.order.choice();
    // Sans créneau, le jour seul ne change rien au décompte : il n'entre pas
    // dans la clé, et un changement de jour ne redemande rien.
    if (choice === null || choice.window === null) {
      return null;
    }
    return { requestedDeliveryDate: choice.date, requestedWindow: choice.window };
  }

  /**
   * Le service retenu, sous la forme que le serveur attend : **une identité**,
   * jamais un montant.
   *
   * Le front ne dit plus « remise de 10 % » — il dit « ce point de retrait ».
   * C'est ce qui rend impossible l'écart qu'on répare : il n'a plus de chiffre
   * à se tromper.
   */
  private fulfillmentOf(): ShopQuoteFulfillment | null {
    const choice = this.order.choice();
    if (choice === null) {
      return null;
    }
    return choice.mode === 'pickup'
      ? { method: 'pickup', pickupAddressId: choice.pickupAddressId }
      : { method: 'delivery', codePostal: choice.codePostal };
  }
}

/** Les lignes encodées dans la clé — la clé EST la charge, pas son résumé. */
function linesOf(key: string): ShopQuotePayload['lines'] | null {
  return (JSON.parse(key) as { lines: ShopQuotePayload['lines'] | null }).lines;
}

/** Le lecteur encodé dans la clé : l'espace, {@link VISITOR}, ou `null` s'il n'est pas connu. */
function readerIn(key: string): string | null {
  return (JSON.parse(key) as { reader: string | null }).reader;
}

/** Le bon encodé dans la clé, `null` = aucun. */
function voucherIn(key: string): string | null {
  return (JSON.parse(key) as { voucher: string | null }).voucher;
}

/** Le jour et le créneau qu'une promotion « au créneau » juge (§ 2.18). */
interface QuoteSlot {
  readonly requestedDeliveryDate: string;
  readonly requestedWindow: FulfillmentWindow;
}

/** Le créneau encodé dans la clé, `null` = aucun. */
function slotIn(key: string): QuoteSlot | null {
  return (JSON.parse(key) as { slot: QuoteSlot | null }).slot;
}

/** Le service encodé dans la clé. */
function fulfillmentIn(key: string): ShopQuoteFulfillment | null {
  return (JSON.parse(key) as { service: ShopQuoteFulfillment | null }).service;
}
