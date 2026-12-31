import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { CounterParticularCard } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CART_DRAWER_MEDIA } from '../../commandes/nouvelle-commande/cart-drawer-media';
import { CartDrawer } from '../../commandes/nouvelle-commande/cart-drawer';
import { DraftNotice } from '../../commandes/nouvelle-commande/draft-notice/draft-notice';
import { EstimateDesk } from '../../commandes/nouvelle-commande/estimate-desk';
import { itemLimitReasonPayloadOf } from '../../commandes/nouvelle-commande/item-limits';
import { pointOf, returnTargetOf } from '../../commandes/nouvelle-commande/order-entry-return';
import { OrderEntryShell } from '../../commandes/nouvelle-commande/order-entry-shell/order-entry-shell';
import { OrderPlacing } from '../../commandes/nouvelle-commande/order-placing';
import { narrowViewport } from '../../shared/viewport/narrow-viewport';
import { CounterParticularsService } from '../counter-particulars.service';
import { EventSupplyContact } from '../event-supply-contact/event-supply-contact';
import { backLinkOf, opensFromBon, supplyHomeOf } from '../event-supply-draft';
import { EventSupplyPlaced } from '../event-supply-placed/event-supply-placed';
import { EventSupplySummary } from '../event-supply-summary/event-supply-summary';
import { OfferedParticularOrdersService } from '../offered-particular-orders.service';
import { ParticularCart } from '../particular-cart/particular-cart';
import { particularTotalRowsOf } from '../particular-cart/particular-total-rows';
import { ParticularCartPanel } from '../particular-cart-panel/particular-cart-panel';
import { ParticularDrafting } from '../particular-drafting';
import { ParticularEntryState } from '../particular-entry-state';
import { ParticularEventSupply } from '../particular-event-supply';
import type { ParticularEstimateBody } from '../particular-offer-draft';
import { defaultPickupIdOf } from '../particular-order-draft';
import { ParticularPersonCard } from '../particular-person-card/particular-person-card';
import { ParticularPicker } from '../particular-picker/particular-picker';
import {
  ParticularPlaced,
  type PlacedParticularOrder,
} from '../particular-placed/particular-placed';
import { ParticularReadings } from '../particular-readings';
import {
  chosenAppNameOf,
  settlementChoiceOf,
  settlementMentionOf,
} from '../particular-settlement-draft';
import { ParticularWaitingDrafts } from '../particular-waiting-drafts/particular-waiting-drafts';

type LoadState = 'loading' | 'ready' | 'error';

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
 * la personne (`ParticularDrafting`).
 *
 * La page assemble : `ParticularReadings` lit, `ParticularEntryState` porte la saisie et
 * compose la demande, `OrderPlacing` envoie.
 */
@Component({
  selector: 'app-particular-order-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DraftNotice,
    EventSupplyContact,
    EventSupplyPlaced,
    EventSupplySummary,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OrderEntryShell,
    ParticularCart,
    ParticularPersonCard,
    ParticularPicker,
    ParticularPlaced,
    ParticularWaitingDrafts,
    RouterLink,
  ],
  templateUrl: './particular-order-page.html',
  styleUrl: './particular-order-page.scss',
  providers: [ParticularEventSupply],
})
export class ParticularOrderPage {
  private readonly api = inject(CounterParticularsService);
  private readonly offeredApi = inject(OfferedParticularOrdersService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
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
  /** Écran étroit : le panier passe en tiroir, derrière la barre du bas, comme pour un pro. */
  protected readonly narrow = narrowViewport(CART_DRAWER_MEDIA);
  private readonly drawer = new CartDrawer(ParticularCartPanel);

  protected readonly state = signal<LoadState>('loading');
  protected readonly person = signal<CounterParticularCard | null>(null);
  protected readonly placed = signal<PlacedParticularOrder | null>(null);

  private readonly mayOffer = computed(() => this.permissions.can('b2b_offer_order:write'));
  protected readonly readings = new ParticularReadings();
  protected readonly entry = new ParticularEntryState(this.person, this.mayOffer, this.supply);
  protected readonly cart = this.entry.cart;
  protected readonly route = this.entry.route;
  protected readonly settlementDraft = this.entry.settlement;
  /** L'offre : présente avec le droit d'offrir seulement. */
  protected readonly offer = computed(() => (this.mayOffer() ? this.entry.offer : null));
  protected readonly drafting = new ParticularDrafting(this.entry, this.readings);
  protected readonly draft = this.drafting.keeper;

  /** Le devis de la saisie, par la route de son corps : au comptoir, ou offerte. */
  protected readonly estimates = new EstimateDesk(
    this.entry.request,
    (body: ParticularEstimateBody) =>
      body.offered ? this.offeredApi.estimate(body.payload) : this.api.estimate(body.payload),
  );
  protected readonly estimate = computed(() => this.estimates.view());
  protected readonly estimateReady = computed(() => this.estimates.ready());
  /** L'envoi, et ses refus. */
  protected readonly placing = new OrderPlacing<ParticularEstimateBody, PlacedParticularOrder>({
    request: this.entry.request,
    estimates: this.estimates,
    send: (body, total, key) => this.send(body, total, key),
    // Le total seul, en TTC : le détail du devis est en HT, que ce client ne lit pas.
    changeText: (refused, current) =>
      refused.totalCents === current.totalCents
        ? 'Les prix ont été vérifiés : validez à nouveau.'
        : `Le total TTC est passé de ${formatCents(refused.totalCents)} à ${formatCents(current.totalCents)} : les prix ont été mis à jour.`,
    askLimitReason: () => {
      this.route.itemLimitOverriding.set(true);
    },
    deliveryClosed: () => void this.readings.readDelivery(),
  });

  /** Le récapitulatif que la barre du bas résume. */
  protected readonly totalRows = computed(() => {
    const pickupId = this.route.fulfillment()?.pickupAddressId;
    return particularTotalRowsOf(this.estimate()?.amounts ?? null, {
      offering: this.entry.offering(),
      mode: this.settlementDraft.mode(),
      delivered: this.route.method() === 'delivery',
      pickup: this.readings.pickups().find((point) => point.id === pickupId) ?? null,
    });
  });
  /** Ce que le bon d'un événement retient en plus des règles du panier. */
  protected readonly pageBlockers = computed(() =>
    this.supply.blockersOf(this.route.method() === 'delivery'),
  );

  constructor() {
    this.entry.keepDeliverable();
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const shelf = await this.readings.read();
      await this.supply.open(this.evenement(), this.bon());
      this.readings.show(shelf);
      // Le point du comptoir qui saisit ; sinon le seul ouvert ; sinon on choisit.
      const only = shelf.pickups.length === 1 ? shelf.pickups[0]?.id : undefined;
      this.route.pickupId.set(
        defaultPickupIdOf(shelf.pickups, pointOf(this.point())) ?? only ?? '',
      );
      this.supply.fill(this.entry, shelf);
      await this.openFromDrafts();
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Ouverte depuis l'onglet « Brouillons » : la personne du brouillon est déjà choisie. */
  private async openFromDrafts(): Promise<void> {
    const buyerUserId = this.brouillon();
    if (buyerUserId === undefined || this.fromBon()) {
      return;
    }
    const found = await this.drafting.waitingFor(buyerUserId);
    if (found !== null) {
      this.choose(found.person);
    }
  }

  protected choose(card: CounterParticularCard): void {
    this.person.set(card);
    if (!this.fromBon()) {
      void this.drafting.open(card.id);
    }
  }

  protected onSaveDraft(buyerUserId: string): Promise<void> {
    // Le total affiché s'il répond à la saisie ; jamais celui d'une saisie d'avant.
    const total = this.estimateReady() ? (this.estimate()?.amounts?.totalCents ?? null) : null;
    return this.drafting.save(buyerUserId, total);
  }

  /** Une autre personne : le panier reste, la personne se rechoisit. */
  protected changePerson(): void {
    this.drawer.close();
    this.draft.forget();
    this.person.set(null);
  }

  /** Ouvre le panier en tiroir, puis passe la commande s'il le demande. */
  protected async openCart(who: CounterParticularCard): Promise<void> {
    const { readings, entry, supply } = this;
    const asked = await this.drawer.asksToPlace({
      personName: `${who.firstName} ${who.lastName}`.trim(),
      cart: this.cart,
      route: this.route,
      pickups: readings.pickups(),
      zones: readings.zones(),
      deliveryAvailability: readings.deliveryAvailability,
      deliveryClosedReason: readings.deliveryClosedReason,
      canDeliver: entry.canDeliver,
      proposesSlot: !this.fromBon(),
      offer: this.offer,
      settlement: this.settlementDraft,
      estimate: this.estimate,
      estimateReady: this.estimateReady,
      timeHint: supply.timeHint,
      pageBlockers: this.pageBlockers,
      contact: supply.draft() === null ? null : supply.contact,
      retryEstimate: () => void this.estimates.refresh(),
    });
    if (asked) {
      await this.onPlace();
      this.drawer.showOutcome();
    }
  }

  /** Valider : la commande part au total que le devis a montré, et se confirme à l'écran. */
  protected async onPlace(): Promise<void> {
    const done = await this.placing.place();
    if (done === null) {
      return;
    }
    this.draft.placed(done.payload.payload.buyerUserId);
    const choice = settlementChoiceOf(this.settlementDraft);
    this.placed.set({
      ...done.placed,
      settlementMention: settlementMentionOf(choice.mode, chosenAppNameOf(choice)),
    });
  }

  /** La passation, par la route du corps estimé. */
  private send(
    body: ParticularEstimateBody,
    expectedTotalCents: number,
    key: string,
  ): Promise<PlacedParticularOrder> | null {
    const limits = itemLimitReasonPayloadOf(
      this.route.itemLimitOverriding(),
      this.route.itemLimitReason(),
    );
    if (!body.offered) {
      return this.api.place({ ...body.payload, ...limits, expectedTotalCents }, key);
    }
    const { offer } = body.payload;
    // Sans motif complet, rien ne part : le panier le dit déjà.
    return offer === undefined
      ? null
      : this.offeredApi.place({ ...body.payload, ...limits, offer, expectedTotalCents }, key);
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
    this.entry.clear();
    // La tablette reste ouverte d'un client à l'autre : le réglage a pu changer.
    void this.readings.readDelivery();
  }
}
