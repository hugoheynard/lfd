import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { httpErrorMessage } from '@lfd/endpoints';
import type {
  CatalogItemView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type {
  CounterParticularCard,
  CounterParticularDeliveryView,
  CounterParticularPlacedOrderResponse,
  CustomerShelfPricesView,
  ParticularOrderDraftView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPanelHostService,
  type FoldPanelRef,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { DeliveryZonesService } from '../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../commandes/catalog.service';
import { BarrePanier } from '../../commandes/nouvelle-commande/barre-panier/barre-panier';
import { CART_DRAWER_MEDIA } from '../../commandes/nouvelle-commande/cart-drawer-media';
import { CartStore, saleLineOf } from '../../commandes/nouvelle-commande/cart.store';
import { EstimateDesk } from '../../commandes/nouvelle-commande/estimate-desk';
import { isDeliveryClosedRefusal } from '../../commandes/nouvelle-commande/delivery-closed-refusal';
import {
  isItemLimitReasonRefusal,
  itemLimitReasonPayloadOf,
} from '../../commandes/nouvelle-commande/item-limits';
import { DraftStore } from '../../commandes/nouvelle-commande/draft.store';
import {
  estimateKeyOf,
  type EstimateRequest,
} from '../../commandes/nouvelle-commande/order-estimate';
import { isTotalChangedRefusal } from '../../commandes/nouvelle-commande/total-changed-refusal';
import {
  SourceProduits,
  type ProposedLine,
  type SourceKind,
} from '../../commandes/nouvelle-commande/source-produits/source-produits';
import { pointOf, returnTargetOf } from '../../commandes/nouvelle-commande/order-entry-return';
import { NotifyService } from '../../notify.service';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { GestureIntents } from '../../shared/gesture-intents';
import { CounterParticularsService } from '../counter-particulars.service';
import { ParticularDraftKeeper } from '../particular-draft-keeper';
import { ParticularDraftNotice } from '../particular-draft-notice/particular-draft-notice';
import {
  particularDraftPayloadOf,
  restoreParticularEntry,
  type ParticularEntry,
} from '../particular-saved-draft';
import { ParticularWaitingDrafts } from '../particular-waiting-drafts/particular-waiting-drafts';
import { EventSupplyContact } from '../event-supply-contact/event-supply-contact';
import { backLinkOf, opensFromBon, supplyHomeOf } from '../event-supply-draft';
import { EventSupplyPlaced } from '../event-supply-placed/event-supply-placed';
import { EventSupplySummary } from '../event-supply-summary/event-supply-summary';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { ParticularCart } from '../particular-cart/particular-cart';
import { particularTotalRowsOf } from '../particular-cart/particular-total-rows';
import {
  ParticularCartPanel,
  type ParticularCartPanelData,
} from '../particular-cart-panel/particular-cart-panel';
import {
  mayDeliverParticular,
  particularDeliveryClosedReasonOf,
  particularEstimateBodyOf,
  ParticularOfferDraft,
  type ParticularEstimateBody,
} from '../particular-offer-draft';
import { ParticularEventSupply } from '../particular-event-supply';
import { defaultPickupIdOf, particularPickupsOf } from '../particular-order-draft';
import { ParticularOrderDraftsService } from '../particular-order-drafts.service';
import { ParticularPicker } from '../particular-picker/particular-picker';
import { particularShelfOf } from '../particular-shelf';
import { ParticularEmailAdd } from '../particular-email-add/particular-email-add';
import { contactLineOf, hasEmailOf } from '../particular-contact';
import {
  chosenAppNameOf,
  ParticularSettlementDraft,
  settlementChoiceOf,
  settlementMentionOf,
  settlementPayloadOf,
} from '../particular-settlement-draft';

type LoadState = 'loading' | 'ready' | 'error';

/** Le sujet de l'intention de passer : une passation par geste. */
const PLACE_INTENT = 'place';

/** Ce que rend une passation, l'une ou l'autre : la valeur offerte quand elle l'est. */
interface PlacedParticularOrder extends CounterParticularPlacedOrderResponse {
  readonly offeredTotalCents?: number;
  /** Où l'argent est ou sera pris, dit à la confirmation. */
  readonly settlementMention?: string;
}

/**
 * **Nouvelle commande particulier, au comptoir** — à régler à la caisse de la
 * boutique (`commande-particulier-reglee-en-boutique.md`, § 2, § 3, § 5).
 *
 * D'abord LA personne, choisie à l'écran ; ensuite le panier, au retrait — ou en
 * livraison quand la commande est déjà réglée —, au prix et aux promotions de son espace — la liste montre son
 * rayon public, le serveur les applique, le devis les confirme. Les briques sont celles de la saisie pro :
 * la colonne des articles, le panier, le flux du devis. Le mode de règlement
 * dit OÙ l'argent est ou sera pris, hors de chez nous
 * (`commande-particulier-reglee-en-boutique.md`, § 8.1) : notre système ne sait
 * jamais que la commande est payée.
 *
 * Avec le droit d'offrir (`b2b_offer_order:write`), la même saisie offre la
 * commande (`la-commande-offerte.md`, § 2.10) : le motif, le retrait ou
 * une livraison à une adresse dictée, la valeur offerte au devis, et la
 * passation par la route offerte. La personne et le panier restent les mêmes :
 * offrir est un choix dans la saisie, pas un autre écran.
 *
 * Ouverte depuis un bon de l'atelier (`?evenement=&bon=`), elle est préremplie et
 * son règlement est imposé : `ParticularEventSupply` tient cette reprise. Elle
 * n'a pas de brouillon, son bon la garde ; toute autre saisie se met de côté sur
 * la personne (`ParticularDraftKeeper`).
 */
@Component({
  selector: 'app-particular-order-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BarrePanier,
    EventSupplyContact,
    EventSupplyPlaced,
    EventSupplySummary,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    NgTemplateOutlet,
    ParticularCart,
    ParticularDraftNotice,
    ParticularEmailAdd,
    ParticularPicker,
    ParticularWaitingDrafts,
    RouterLink,
    SourceProduits,
  ],
  templateUrl: './particular-order-page.html',
  styleUrl: './particular-order-page.scss',
  providers: [ParticularEventSupply, ParticularDraftKeeper],
})
export class ParticularOrderPage {
  private readonly api = inject(CounterParticularsService);
  private readonly offeredApi = inject(OfferedParticularOrdersService);
  private readonly permissions = inject(PermissionsStore);
  private readonly catalogService = inject(AdminCatalogService);
  private readonly pickupsService = inject(PickupAddressesService);
  private readonly zonesService = inject(DeliveryZonesService);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  protected readonly draft = inject(ParticularDraftKeeper);
  private readonly drafts = inject(ParticularOrderDraftsService);
  /** D'où l'on vient (`?retour=`) : « Terminer » y ramène. */
  readonly retour = input<string>();
  /** Le point du comptoir qui a ouvert la saisie (`?point=`) : le point par défaut. */
  readonly point = input<string>();
  /** La personne dont on rouvre le brouillon (`?brouillon=`), depuis l'onglet « Brouillons ». */
  readonly brouillon = input<string>();
  /** L'événement et le bon de l'atelier d'où part la commande (`?evenement=&bon=`). */
  readonly evenement = input<string>();
  readonly bon = input<string>();
  protected readonly supply = inject(ParticularEventSupply);
  protected readonly fromBon = computed(() => opensFromBon(this.evenement(), this.bon()));
  private readonly returnTarget = computed(() =>
    returnTargetOf(this.retour() ?? (this.fromBon() ? supplyHomeOf(this.evenement()) : undefined)),
  );
  protected readonly backLink = computed(() => backLinkOf(this.returnTarget()));
  private readonly placeIntents = new GestureIntents();
  private readonly panels = inject(FoldPanelHostService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Écran étroit : le panier passe en tiroir, derrière la barre du bas, comme pour un pro. */
  protected readonly narrow = narrowViewport(CART_DRAWER_MEDIA);
  /** Le téléphone : les gestes de la personne passent sous son nom. */
  protected readonly phone = narrowViewport();
  private drawer: FoldPanelRef<true> | null = null;

  protected readonly cart = new CartStore();
  /** L'offre : présente avec le droit d'offrir seulement. */
  protected readonly offer = computed(() =>
    this.permissions.can('b2b_offer_order:write') ? this.offerDraft : null,
  );
  protected readonly offerDraft = new ParticularOfferDraft();
  /** L'acheminement, le jour, la note et le dépassement d'une limite : l'état de toute saisie. */
  protected readonly route = new DraftStore();
  /** L'équipe peut-elle livrer un particulier ; `null` tant que ce n'est pas lu. */
  private readonly deliverySetting = signal<CounterParticularDeliveryView | null>(null);
  protected readonly deliveryClosedReason = computed(() =>
    particularDeliveryClosedReasonOf(this.deliverySetting()?.open ?? null),
  );
  /** Le même réglage, dans la forme que lit l'acheminement ; fermé tant qu'il n'est pas lu. */
  protected readonly deliveryAvailability = computed<
    Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
  >(() => ({
    openToB2b: false,
    openToB2c: false,
    openToB2cStaff: this.deliverySetting()?.open ?? false,
    windowMode: this.deliverySetting()?.windowMode ?? 'slot',
  }));
  /** Les zones servies aux particuliers ; `null` : pas lues, le serveur juge. */
  protected readonly zones = signal<readonly DeliveryZoneView[] | null>(null);
  /** Le mode de règlement : à la caisse au retrait par défaut. */
  protected readonly settlementDraft = new ParticularSettlementDraft();
  protected readonly contactLineOf = contactLineOf;
  protected readonly hasEmailOf = hasEmailOf;
  protected readonly state = signal<LoadState>('loading');
  /** La liste : le rayon du particulier seul, jamais le catalogue entier. */
  protected readonly catalogue = signal<readonly CatalogItemView[]>([]);
  /** Ses prix : TTC et promotions publiques, tels que son espace les montre. */
  protected readonly shelfPrices = signal<CustomerShelfPricesView | null>(null);
  protected readonly pickups = signal<readonly PickupAddressView[]>([]);
  protected readonly source = signal<SourceKind>('catalogue');

  protected readonly person = signal<CounterParticularCard | null>(null);
  /** Tout ce que le brouillon garde et repose. */
  private readonly entry: ParticularEntry = {
    cart: this.cart,
    route: this.route,
    offer: this.offerDraft,
    settlement: this.settlementDraft,
  };

  protected readonly submitting = signal(false);
  protected readonly placeError = signal<string | null>(null);
  protected readonly placed = signal<PlacedParticularOrder | null>(null);
  protected readonly cents = formatCents;

  /** Ce que la saisie demande au devis, ou `null` tant qu'elle n'est pas composable. */
  private readonly request = computed<EstimateRequest<ParticularEstimateBody> | null>(() => {
    const person = this.person();
    if (person === null) {
      return null;
    }
    const fulfillment = this.route.fulfillment();
    if (fulfillment?.method === 'delivery' && !this.canDeliver()) {
      return null;
    }
    const offer = this.offer();
    const body = particularEstimateBodyOf(
      {
        buyerUserId: person.id,
        fulfillment,
        requestedDate: this.route.requestedDate(),
        note: this.route.note(),
      },
      offer === null
        ? null
        : offer.offering()
          ? { kind: 'order', reason: offer.reason() }
          : offer.offerDelivery()
            ? { kind: 'delivery' }
            : null,
      this.cart.toPayloadLines(),
    );
    if (body !== null && !body.offered) {
      // Le règlement part tel que choisi ; incomplet, il ne part pas et le panier retient.
      const settlement = settlementPayloadOf(settlementChoiceOf(this.settlementDraft));
      const payload = this.supply.complete(
        settlement === null ? body.payload : { ...body.payload, settlement },
      );
      return { key: `false:${estimateKeyOf(payload)}`, payload: { offered: false, payload } };
    }
    return body === null
      ? null
      : { key: `${String(body.offered)}:${estimateKeyOf(body.payload)}`, payload: body };
  });
  /** Offerte ou déjà réglée, elle peut se livrer ; à payer au retrait, elle se retire. */
  protected readonly canDeliver = computed(() =>
    mayDeliverParticular(this.offer()?.offering() ?? false, this.settlementDraft.mode()),
  );
  /** Le devis de la saisie, par la route de son corps : au comptoir, ou offerte. */
  private readonly estimates = new EstimateDesk(this.request, (body: ParticularEstimateBody) =>
    body.offered ? this.offeredApi.estimate(body.payload) : this.api.estimate(body.payload),
  );
  protected readonly estimate = computed(() => this.estimates.view());
  protected readonly estimateReady = computed(() => this.estimates.ready());
  /**
   * Le total a bougé depuis le devis : l'écart à montrer avant de repasser, et la
   * saisie qu'il concerne. Le moindre changement de la saisie le périme.
   */
  private readonly refusedTotal = signal<{ readonly key: string; readonly cents: number } | null>(
    null,
  );
  protected readonly totalChange = computed(() => {
    const refused = this.refusedTotal();
    const cents = this.estimate()?.amounts?.totalCents;
    if (refused === null || refused.key !== this.request()?.key || cents === undefined) {
      return null;
    }
    // Le total seul, en TTC : le détail du devis est en HT, que ce client ne lit pas.
    return refused.cents === cents
      ? 'Les prix ont été vérifiés : validez à nouveau.'
      : `Le total TTC est passé de ${formatCents(refused.cents)} à ${formatCents(cents)} : les prix ont été mis à jour.`;
  });

  /** Le récapitulatif que la barre du bas résume. */
  protected readonly totalRows = computed(() =>
    particularTotalRowsOf(this.estimate()?.amounts ?? null, {
      offering: this.offer()?.offering() ?? false,
      mode: this.settlementDraft.mode(),
      delivered: this.route.method() === 'delivery',
      pickup:
        this.pickups().find((point) => point.id === this.route.fulfillment()?.pickupAddressId) ??
        null,
    }),
  );
  /** Ce que le bon d'un événement retient en plus des règles du panier. */
  protected readonly pageBlockers = computed(() =>
    this.supply.blockersOf(this.route.method() === 'delivery'),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.drawer?.close());
    // « À payer au retrait » choisi après « Livraison » : la commande se retire, et
    // l'heure d'une livraison n'est pas celle d'un retrait.
    effect(() => {
      if (!this.canDeliver() && this.route.method() === 'delivery') {
        untracked(() => {
          this.route.method.set('pickup');
          this.route.window.set(null);
        });
      }
    });
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      // Sans son rayon, pas de liste : l'écran ne retombe jamais sur le
      // catalogue entier et ses prix d'étiquette.
      const [catalogue, prices, points] = await Promise.all([
        this.catalogService.list(),
        this.api.shelfPrices(),
        this.pickupsService.list(),
        this.loadDeliveryAvailability(),
        this.loadZones(),
      ]);
      await this.supply.open(this.evenement(), this.bon());
      const open = particularPickupsOf(points);
      this.catalogue.set(particularShelfOf(catalogue, prices));
      this.shelfPrices.set(prices);
      this.pickups.set(open);
      const here = pointOf(this.point());
      // Le point du comptoir qui saisit ; sinon le seul ouvert ; sinon on choisit.
      const only = open.length === 1 ? (open[0]?.id ?? null) : null;
      this.route.pickupId.set(defaultPickupIdOf(open, here) ?? only ?? '');
      this.supply.fill(
        { cart: this.cart, route: this.route, settlement: this.settlementDraft },
        { catalogue: this.catalogue(), prices, pickups: open },
      );
      await this.openFromDrafts();
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /**
   * Ouverte depuis l'onglet « Brouillons » : la personne du brouillon est déjà
   * choisie. Sorti de la liste entre-temps, il se dit, et la recherche s'ouvre.
   */
  private async openFromDrafts(): Promise<void> {
    const buyerUserId = this.brouillon();
    if (buyerUserId === undefined || this.fromBon()) {
      return;
    }
    const waiting = await this.drafts.list();
    const found = waiting.find((draft) => draft.person.id === buyerUserId);
    if (found === undefined) {
      this.notify.info('Ce brouillon n’est plus en attente : il a été repris ou jeté.');
      return;
    }
    this.choose(found.person);
  }

  /**
   * L'équipe peut-elle livrer un particulier, par la route du comptoir : il n'a
   * pas le droit de lire les réglages. Un échec n'empêche pas la saisie.
   */
  private async loadDeliveryAvailability(): Promise<void> {
    try {
      this.deliverySetting.set(await this.api.delivery());
    } catch {
      this.deliverySetting.set(null);
    }
  }

  /** Les secteurs et leurs frais : un confort. Un échec n'empêche pas la saisie. */
  private async loadZones(): Promise<void> {
    try {
      this.zones.set(await this.zonesService.listFor('b2c'));
    } catch {
      this.zones.set(null);
    }
  }

  protected choose(card: CounterParticularCard): void {
    this.person.set(card);
    if (!this.fromBon()) {
      void this.openDraft(card.id);
    }
  }

  /** Le brouillon de la personne s'ouvre sur un panier vide ; sinon il se propose. */
  protected async openDraft(buyerUserId: string): Promise<void> {
    const saved = await this.draft.open(buyerUserId);
    if (saved !== null && this.cart.isEmpty()) {
      this.resume(saved);
    }
  }

  protected onResumeDraft(): void {
    const state = this.draft.state();
    if (state.kind === 'waiting') {
      this.resume(state.draft);
    }
  }

  private resume(saved: ParticularOrderDraftView): void {
    const dropped = restoreParticularEntry(this.entry, saved, {
      catalogue: this.catalogue(),
      pickups: this.pickups(),
      windowMode: this.deliveryAvailability().windowMode,
    });
    this.draft.resumed(saved);
    if (dropped.length > 0) {
      this.notify.info(
        `${String(dropped.length)} article(s) du brouillon ne sont plus au rayon : ${dropped.join(', ')}.`,
      );
    }
  }

  /** Met la saisie de côté, sur la personne : reprise depuis n'importe quel poste. */
  protected async onSaveDraft(buyerUserId: string): Promise<void> {
    try {
      // Le total affiché s'il répond à la saisie ; jamais celui d'une saisie d'avant.
      const total = this.estimateReady() ? (this.estimate()?.amounts?.totalCents ?? null) : null;
      await this.draft.save(buyerUserId, particularDraftPayloadOf(this.entry, total));
      this.notify.success('Brouillon enregistré.');
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être enregistré.');
    }
  }

  /** Jette le brouillon, puis vide la saisie : un refus laisse tout à l'écran. */
  protected async onDropDraft(buyerUserId: string): Promise<void> {
    try {
      await this.draft.discard(buyerUserId);
      this.clearEntry();
    } catch (error: unknown) {
      this.notify.error(error, 'Le brouillon n’a pas pu être jeté.');
    }
  }

  /** Une autre personne : le panier reste, la personne se rechoisit. */
  protected changePerson(): void {
    this.drawer?.close();
    this.draft.forget();
    this.person.set(null);
  }

  /** L'e-mail ajouté : la fiche relue remplace celle qu'on montrait. */
  protected onEmailAdded(card: CounterParticularCard): void {
    this.person.set(card);
  }

  protected onAdd(line: ProposedLine): void {
    this.cart.add(
      {
        sku: line.product.id,
        name: line.product.name,
        unitPriceMillicents: line.unitPriceMillicents,
        ...saleLineOf(line.product),
      },
      line.quantity,
    );
  }

  protected onAddAll(lines: readonly ProposedLine[]): void {
    for (const line of lines) {
      this.onAdd(line);
    }
  }

  /**
   * Ouvre le panier en tiroir. Le tiroir ne passe pas la commande : il ferme en le
   * demandant, et c'est la page qui l'envoie et dit ce qu'il en est.
   */
  protected async openCart(who: CounterParticularCard): Promise<void> {
    const drawer = this.panels.open<ParticularCartPanelData, true>(ParticularCartPanel, {
      side: 'bottom',
      surface: 'solid',
      data: {
        personName: `${who.firstName} ${who.lastName}`.trim(),
        cart: this.cart,
        route: this.route,
        pickups: this.pickups(),
        zones: this.zones(),
        deliveryAvailability: this.deliveryAvailability,
        deliveryClosedReason: this.deliveryClosedReason,
        canDeliver: this.canDeliver,
        proposesSlot: !this.fromBon(),
        offer: this.offer,
        settlement: this.settlementDraft,
        estimate: this.estimate,
        estimateReady: this.estimateReady,
        timeHint: this.supply.timeHint,
        pageBlockers: this.pageBlockers,
        contact: this.supply.draft() === null ? null : this.supply.contact,
        retryEstimate: () => void this.retryEstimate(),
      },
    });
    this.drawer = drawer;
    const asked = await drawer.closed;
    this.drawer = null;
    if (asked === true) {
      await this.onPlace();
      this.showOutcome();
    }
  }

  /** Le tiroir refermé, ce que dit la page peut être plus haut que l'écran : on y ramène. */
  private showOutcome(): void {
    afterNextRender(
      () => {
        const said = this.host.nativeElement.querySelector<HTMLElement>(
          '[data-placed], [data-supply-placed], [data-total-changed], [data-place-error]',
        );
        if (typeof said?.scrollIntoView === 'function') {
          said.scrollIntoView({ block: 'center' });
        }
      },
      { injector: this.injector },
    );
  }

  /** « Recalculer » : redemande un montant qui n'est pas venu. */
  protected async retryEstimate(): Promise<void> {
    await this.estimates.refresh();
  }

  /** Valider : la passation, sous la clé de ce geste, au total que le devis a montré. */
  protected async onPlace(): Promise<void> {
    const request = this.request();
    const total = this.estimate()?.amounts?.totalCents ?? null;
    if (request === null || total === null || !this.estimateReady()) {
      return;
    }
    const placing = this.placeBody(request.payload, total);
    if (placing === null) {
      return;
    }
    this.submitting.set(true);
    this.placeError.set(null);
    this.refusedTotal.set(null);
    try {
      const placed = await placing;
      this.placeIntents.done(PLACE_INTENT);
      this.draft.placed(request.payload.payload.buyerUserId);
      const choice = settlementChoiceOf(this.settlementDraft);
      this.placed.set({
        ...placed,
        settlementMention: settlementMentionOf(choice.mode, chosenAppNameOf(choice)),
      });
    } catch (error: unknown) {
      if (isTotalChangedRefusal(error)) {
        // Pas une panne : garder l'ancien total ferait refuser chaque clic suivant.
        this.refusedTotal.set({ key: request.key, cents: total });
        await this.estimates.refresh();
        return;
      }
      if (isItemLimitReasonRefusal(error)) {
        // Une limite passée pendant la saisie : on ouvre le motif, et le devis la nomme.
        this.route.itemLimitOverriding.set(true);
        void this.estimates.refresh();
      } else if (isDeliveryClosedRefusal(error)) {
        // Fermée pendant la saisie : le réglage se relit, et le choix se grise avec sa raison.
        void this.loadDeliveryAvailability();
      }
      this.placeError.set(
        httpErrorMessage(error, 'La commande n’a pas pu être enregistrée. Réessayez.'),
      );
    } finally {
      this.submitting.set(false);
    }
  }

  /** La passation, par la route du corps estimé, sous la clé de ce geste. */
  private placeBody(
    body: ParticularEstimateBody,
    total: number,
  ): Promise<PlacedParticularOrder> | null {
    const limits = itemLimitReasonPayloadOf(
      this.route.itemLimitOverriding(),
      this.route.itemLimitReason(),
    );
    if (!body.offered) {
      const key = this.placeIntents.keyFor(PLACE_INTENT);
      return this.api.place({ ...body.payload, ...limits, expectedTotalCents: total }, key);
    }
    const { offer } = body.payload;
    // Sans motif complet, rien ne part : le panier le dit déjà.
    if (offer === undefined) {
      return null;
    }
    const key = this.placeIntents.keyFor(PLACE_INTENT);
    return this.offeredApi.place(
      { ...body.payload, ...limits, offer, expectedTotalCents: total },
      key,
    );
  }

  /** La commande est notée, le client servi : retour à l'écran d'où l'on vient. */
  protected finish(): void {
    void this.router.navigateByUrl(this.returnTarget());
  }

  /** Le client suivant : tout repart de zéro, sauf le point du comptoir et le mode de règlement. */
  protected next(): void {
    this.placed.set(null);
    this.person.set(null);
    this.draft.forget();
    this.clearEntry();
    // La tablette reste ouverte d'un client à l'autre : le réglage a pu changer.
    void this.loadDeliveryAvailability();
  }

  /** Une saisie vide, sauf le point du comptoir et le mode de règlement. */
  private clearEntry(): void {
    this.cart.clear();
    this.offerDraft.clear();
    this.settlementDraft.nextCustomer();
    const point = this.route.pickupId();
    this.route.reset();
    this.route.pickupId.set(point);
  }
}
