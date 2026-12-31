import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  audienceOf,
  DEFAULT_DELIVERY_AVAILABILITY,
  ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH,
  type AdminOrderView,
  type CatalogItemView,
  type CustomerSkuStat,
  type DeliveryAddressView,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type OrderRevisionChange,
  type AdminOrderRevisionQuotePayload,
  type OrderRevisionQuoteView,
  type PickupAddressView,
} from '@lfd/contracts';
import { type CustomerShelfPricesView } from '@lfd/backoffice-contracts';
import { CartRow } from '@lfd/b2b-ui/cart';
import { LineOptionsPicker } from '@lfd/b2b-ui/line-options';
import { formatCents, orderGiftsOf, paidLinesOf } from '@lfd/b2b-ui/order';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';

import { NotifyService } from '../../../notify.service';
import { DeliveryZonesService } from '../../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../../b2b/reglages/pickup-addresses.service';
import { ORDER_REVISION_CHANGE } from '../../../shared/journal/values/orders-values';
import { AdminOrdersService } from '../../orders.service';
import { AdminCatalogService } from '../../catalog.service';
import { CommercialOrderEntrySource } from '../../order-entry-sources';
import {
  AcheminementCommande,
  type FulfillmentChoice,
} from '../../nouvelle-commande/acheminement-commande/acheminement-commande';
import { CartStore, saleLineOf, type CartLine } from '../../nouvelle-commande/cart.store';
import { DraftStore } from '../../nouvelle-commande/draft.store';
import {
  loadShelfPrices,
  NO_SHELF_PRICES,
  optionGroupsIndexOf,
} from '../../nouvelle-commande/customer-shelf-prices';
import type { OrderEntryCustomer } from '../../nouvelle-commande/order-entry-customer';
import {
  SourceProduits,
  type SourceKind,
} from '../../nouvelle-commande/source-produits/source-produits';
import type { ProposedLine } from '../../nouvelle-commande/source-produits/proposed-line';
import {
  bookAddressIdOf,
  revisedQuantityOf,
  revisionCartOf,
  revisionFloorOf,
  revisionContentOf,
  revisionDraftOf,
  revisionOptionGroupsOf,
} from '../revision-draft';
import { isTotalChangedRefusal } from '../../nouvelle-commande/total-changed-refusal';
import {
  isItemLimitReasonRefusal,
  itemLimitReasonBlockerOf,
  itemLimitReasonPayloadOf,
  noticesAskReason,
  noticesHoldClosedLine,
  revisionItemLimitNoticesOf,
} from '../../nouvelle-commande/item-limits';
import {
  hasRefusal,
  refusalsBySku,
  settlementRefundOf,
  settlementRefusalOf,
} from '../revision-refusals';
import { outsideSettlementGapOf } from '../outside-settlement-gap';

type LoadState = 'loading' | 'ready' | 'error';

/** Pourquoi « Valider » reste fermé quand une ligne ne se commande plus pour ce jour. */
const CLOSED_LINE_BLOCKER =
  'Un produit ne se commande plus pour ce jour : retirez sa ligne ou changez la date pour valider.';

/** Le refus « modifiée ailleurs » (R7) : on ne recalcule pas, on relit. */
const STALE_REVISION = 'orders.revise.stale_revision';

/** L'acheminement tant que le sélecteur n'a rien émis — le temps d'un rendu. */
const NO_FULFILLMENT: FulfillmentChoice = {
  method: 'pickup',
  pickupAddressId: null,
  deliveryAddress: null,
  saveToBook: false,
  window: null,
  issue: 'Acheminement non déterminé.',
};

/** Un devis, et la commande voulue qu'il chiffre — sérialisée pour comparer. */
interface QuotedRevision {
  readonly view: OrderRevisionQuoteView;
  readonly content: string;
}

/**
 * **Modifier une commande passée** — le parcours de l'équipe (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification »).
 *
 * La saisie par l'équipe, préremplie : les mêmes sources d'articles, le même
 * panier, le même sélecteur d'acheminement — seuls l'interlocuteur et le
 * règlement disparaissent, parce qu'ils ne changent pas (R2).
 *
 * **Le devis avant la validation, et lié à ce qu'il chiffre.** Un devis ne vaut
 * que pour la commande voulue qu'il a reçue : le moindre changement l'efface,
 * et « Valider » n'existe qu'avec un devis à jour. Sa révision part telle
 * quelle en `expectedRevision` ; si la commande a bougé ailleurs (409), on ne
 * recalcule pas par-dessus — on propose de relire.
 */
@Component({
  selector: 'app-modifier-commande-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AcheminementCommande,
    CartRow,
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldTextareaComponent,
    LineOptionsPicker,
    RouterLink,
    SourceProduits,
  ],
  templateUrl: './modifier-commande-page.html',
  styleUrl: './modifier-commande-page.scss',
})
export class ModifierCommandePage {
  readonly orderId = input.required<string>();

  private readonly orders = inject(AdminOrdersService);
  private readonly catalogService = inject(AdminCatalogService);
  private readonly customers = inject(CommercialOrderEntrySource);
  private readonly pickupsService = inject(PickupAddressesService);
  private readonly zonesService = inject(DeliveryZonesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly cart = new CartStore();
  protected readonly draft = new DraftStore();

  protected readonly state = signal<LoadState>('loading');
  protected readonly order = signal<AdminOrderView | null>(null);
  protected readonly customer = signal<OrderEntryCustomer | null>(null);
  /** La quantité PAYÉE de chaque article dans la commande d'origine — le repère des planchers. */
  private readonly originalQuantities = computed(() => {
    const totals = new Map<string, number>();
    for (const line of paidLinesOf(this.order()?.lines ?? [])) {
      totals.set(line.sku, (totals.get(line.sku) ?? 0) + line.quantity);
    }
    return totals;
  });

  private originalOf(sku: string): number | null {
    return this.originalQuantities().get(sku) ?? null;
  }

  /** Le plancher d'une ligne — cf. `revisionFloorOf`. */
  protected floorOf(line: CartLine): number {
    return revisionFloorOf(line, this.originalOf(line.sku));
  }

  /** Le champ d'une ligne, borné par le minimum du jour — cf. `revisedQuantityOf`. */
  protected onQuantity(line: CartLine, requested: number): void {
    this.cart.setQuantity(line.sku, revisedQuantityOf(line, this.originalOf(line.sku), requested));
  }

  protected readonly catalogue = signal<readonly CatalogItemView[]>([]);
  protected readonly habits = signal<readonly CustomerSkuStat[]>([]);
  /** Les prix du rayon du client, posés sur la liste comme à la saisie (L2b). */
  protected readonly shelfPrices = signal<CustomerShelfPricesView | null>(null);
  protected readonly shelfPricesIssue = signal<string | null>(null);
  protected readonly pickups = signal<readonly PickupAddressView[]>([]);
  protected readonly zones = signal<readonly DeliveryZoneView[]>([]);
  protected readonly deliveryAvailability = signal<DeliveryAvailabilityView>(
    DEFAULT_DELIVERY_AVAILABILITY,
  );
  protected readonly source = signal<SourceKind>('catalogue');
  protected readonly fulfillment = signal<FulfillmentChoice>(NO_FULFILLMENT);

  /** « Offrir la livraison » est coché (Hugo, 2026-12-29). */
  protected readonly offerDelivery = signal(false);
  /** Le choix ne paraît qu'en livraison, avec le droit d'offrir. */
  protected readonly canOfferDelivery = computed(
    () => this.fulfillment().method === 'delivery' && this.permissions.can('b2b_offer_order:write'),
  );
  /** Ce qui part : la case cochée, et encore à l'écran. */
  protected readonly offersDelivery = computed(
    () => this.canOfferDelivery() && this.offerDelivery(),
  );

  protected readonly quoting = signal(false);
  protected readonly submitting = signal(false);
  protected readonly quoted = signal<QuotedRevision | null>(null);
  /** Le dernier refus du serveur, dans ses mots. */
  protected readonly refusal = signal<string | null>(null);
  /** Le refus était « modifiée ailleurs » : seule la relecture en sort. */
  protected readonly stale = signal(false);
  /**
   * Le total vu au clic, refusé par le serveur (409 `orders.total_changed`,
   * plan S2, R14 bis), et la commande voulue qu'il chiffrait. Le devis se
   * relit ; tant qu'il chiffre la même commande, l'écran dit l'écart avec les
   * mots de la saisie, et « Valider » repart au nouveau total.
   */
  private readonly refusedTotal = signal<{
    readonly cents: number;
    readonly content: string;
  } | null>(null);

  /** « Le total TTC est passé de X à Y » — une fois le devis relu, et seulement s'il a bougé. */
  protected readonly totalChanged = computed(() => {
    const refused = this.refusedTotal();
    const quoted = this.quoted();
    const quote = this.quote();
    if (refused === null || quote === null || quoted?.content !== refused.content) {
      return null;
    }
    return quote.totalCents === refused.cents
      ? null
      : `Le total TTC est passé de ${formatCents(refused.cents)} à ${formatCents(quote.totalCents)} : les prix ont été mis à jour. Vérifiez le devis, puis validez à nouveau.`;
  });

  protected readonly addresses = computed<readonly DeliveryAddressView[]>(
    () => this.customer()?.addresses ?? [],
  );
  protected readonly audience = computed(() => audienceOf(this.customer()?.status ?? null));
  protected readonly preferredPickupId = computed(() => this.customer()?.preferredPickupId ?? null);

  /** Le retour : la commande dans le dossier de son compte, sinon en pleine page. */
  protected readonly back = computed(() => {
    const order = this.order();
    const companyId = order?.companyId ?? null;
    return companyId === null
      ? ['/commandes', this.orderId()]
      : ['/comptes-clients', companyId, 'commandes', this.orderId()];
  });

  protected readonly title = computed(() => {
    const order = this.order();
    return order === null ? 'Modifier la commande' : `Modifier la commande ${order.orderNumber}`;
  });

  protected readonly dateLabel = computed(() =>
    this.fulfillment().method === 'delivery' ? 'Livraison souhaitée le' : 'Retrait souhaité le',
  );

  /**
   * Plan A2 (§ 7) : la commande est inscrite au plan du fournil — seules les
   * quantités changent. La phrase du serveur, ou `null` : tout se modifie.
   */
  protected readonly quantitiesOnly = computed<string | null>(() => {
    const revisability = this.order()?.revisability;
    return revisability?.revisable === true ? (revisability.quantitiesOnly ?? null) : null;
  });

  /** Ce qui empêche de demander le devis, dit en clair. */
  protected readonly blockers = computed<readonly string[]>(() => {
    const issues: string[] = [];
    if (this.cart.isEmpty()) {
      issues.push('Le panier est vide : pour tout retirer, annulez la commande.');
    }
    const changed = this.quantitiesOnly() === null ? [] : this.articlesChanged();
    if (changed.length > 0) {
      issues.push(
        `Après l’arrêt du plan, un article ne s’ajoute ni ne se retire : ${changed.join(', ')}. ` +
          'Remettez la commande à ses articles d’origine, ou annulez-la.',
      );
    }
    if (this.draft.requestedDate() === '') {
      issues.push('Aucun jour de retrait/livraison.');
    }
    const acheminement = this.fulfillment().issue;
    if (acheminement !== null) {
      issues.push(acheminement);
    }
    return issues;
  });

  /** La commande voulue, telle qu'elle partirait — `null` tant qu'elle est incomplète. */
  protected readonly content = computed<AdminOrderRevisionQuotePayload | null>(() => {
    const order = this.order();
    if (order === null || this.blockers().length > 0) {
      return null;
    }
    const content = revisionContentOf(
      order,
      {
        fulfillment: this.fulfillment(),
        bookAddressId: bookAddressIdOf(this.draft.addressId(), this.addresses()),
        requestedDeliveryDate: this.draft.requestedDate(),
        note: this.draft.note(),
      },
      this.cart.lines(),
    );
    return this.offersDelivery() ? { ...content, offerDelivery: true } : content;
  });

  /** Le devis, seulement s'il chiffre encore la commande voulue. */
  protected readonly quote = computed<OrderRevisionQuoteView | null>(() => {
    const quoted = this.quoted();
    const content = this.content();
    return quoted !== null && content !== null && quoted.content === JSON.stringify(content)
      ? quoted.view
      : null;
  });

  /** Les refus du devis par SKU — prix qui changerait, article retiré, remise perdue (§ 10.4). */
  protected readonly refusals = computed(() => {
    const quote = this.quote();
    return quote === null ? new Map<string, readonly string[]>() : refusalsBySku(quote);
  });

  /**
   * Le règlement du devis refuse l'équipe (plan S2, R15) : une commande payée
   * par carte ne se modifie pas d'ici. La phrase, ou `null`.
   */
  protected readonly settlementRefusal = computed(() => {
    const quote = this.quote();
    return quote === null ? null : settlementRefusalOf(quote);
  });

  /** Une commande prépayée hors système : l'écart se règle ailleurs, rien n'est noté ici. */
  protected readonly outsideSettlementGap = computed(() => {
    const quote = this.quote();
    const order = this.order();
    return quote === null || order === null
      ? null
      : outsideSettlementGapOf(order.settlement, quote.differenceCents);
  });

  /** Une baisse carte : ce qui sera remboursé au client, à valider quand même (plan S1). */
  protected readonly settlementRefund = computed(() => {
    const quote = this.quote();
    return quote === null ? null : settlementRefundOf(quote);
  });

  /**
   * La commande ne se modifie pas, dit par le serveur (`revisability`) — dont
   * la carte encaissée (`increase_by_staff`, R15) : la phrase avant la saisie,
   * plutôt qu'au refus de « Valider ».
   */
  protected readonly revisabilityBlock = computed(() => {
    const revisability = this.order()?.revisability;
    return revisability?.revisable === false ? revisability.reason : null;
  });

  /** Un refus dans le devis : « Valider » reste fermé, le serveur refuserait (409). */
  protected readonly refused = computed(() => {
    const quote = this.quote();
    return quote !== null && (hasRefusal(quote) || this.settlementRefusal() !== null);
  });

  /**
   * Les lignes que la limite de leur produit ferme, dites par SKU (doc
   * `passer-outre-la-limite-d-un-produit.md`, § 2.5) : le devis les annonce
   * sans refuser — dépassables (« Passer outre », motif) ou non (« ne se
   * commande plus »). Servies à l'équipe seulement.
   */
  protected readonly limitNotices = computed(() => revisionItemLimitNoticesOf(this.quote()));
  /** Le devis passe une limite de produit : le motif a lieu d'être. */
  protected readonly asksReason = computed(() => noticesAskReason(this.limitNotices()));
  protected readonly reasonHint = computed(
    () =>
      `Obligatoire, consigné sur la commande. ${String(this.draft.itemLimitReason().trim().length)} / ${String(ITEM_LIMIT_OVERRIDE_REASON_MAX_LENGTH)} caractères.`,
  );
  /**
   * Ce qui retient « Valider » du côté des limites de produit — `null` quand
   * rien. Une ligne qu'on ne peut pas passer outre passe avant le motif : le
   * serveur la refuserait (`orders.cutoff.item_limit_past`) quoi qu'on écrive.
   */
  protected readonly limitBlocker = computed(() =>
    noticesHoldClosedLine(this.limitNotices())
      ? CLOSED_LINE_BLOCKER
      : itemLimitReasonBlockerOf(
          this.asksReason(),
          this.draft.itemLimitOverriding(),
          this.draft.itemLimitReason(),
        ),
  );

  protected readonly changes = computed(() =>
    (this.quote()?.changes ?? []).map((change: OrderRevisionChange) => ({
      key: change,
      label: ORDER_REVISION_CHANGE.labels[change] ?? change,
    })),
  );

  /**
   * Le cadeau, à lire : celui du devis quand il est à jour — absent s'il est perdu —,
   * celui de la commande sinon. Il n'est ni au panier, ni dans ce qui est envoyé.
   */
  protected readonly gifts = computed(() => {
    const source = this.quote() ?? this.order();
    return source === null
      ? []
      : orderGiftsOf(source).map((gift) => ({
          sku: gift.sku,
          text: `${String(gift.quantity)} × ${gift.productName}`,
        }));
  });

  /** « + 4,20 € » / « − 3,10 € » / « aucun » — le signe est le sujet. */
  protected readonly difference = computed(() => {
    const cents = this.quote()?.differenceCents ?? 0;
    if (cents === 0) {
      return 'Aucun';
    }
    return `${cents > 0 ? '+' : '−'} ${formatCents(Math.abs(cents))}`;
  });

  protected readonly cents = formatCents;

  /** Les articles ajoutés ou retirés par rapport à la commande, nommés. */
  private articlesChanged(): readonly string[] {
    const before = paidLinesOf(this.order()?.lines ?? []);
    const now = this.cart.lines();
    const kept = new Set(now.map((line) => line.sku));
    const known = new Set(before.map((line) => line.sku));
    return [
      ...before
        .filter((line) => !kept.has(line.sku))
        .map((line) => `« ${line.productName} » retiré`),
      ...now.filter((line) => !known.has(line.sku)).map((line) => `« ${line.name} » ajouté`),
    ];
  }

  constructor() {
    effect(() => {
      const id = this.orderId();
      untracked(() => void this.load(id));
    });
  }

  protected async load(id: string = this.orderId()): Promise<void> {
    this.state.set('loading');
    this.quoted.set(null);
    this.refusal.set(null);
    this.stale.set(false);
    this.refusedTotal.set(null);
    // Un motif vaut pour la modification en cours, jamais après une relecture.
    this.draft.itemLimitOverriding.set(false);
    this.draft.itemLimitReason.set('');
    this.offerDelivery.set(false);
    try {
      const order = await this.orders.byId(id);
      const companyId = order.companyId;
      // Les zones attendent le client : leur frais est celui de SA clientèle
      // (0c) — un particulier, sans société, est servi en b2c.
      const reading =
        companyId === null ? Promise.resolve(undefined) : this.customers.customer(companyId);
      const [customer, catalogue, habits, pickups, zones, availability, shelfPrices] =
        await Promise.all([
          reading,
          this.catalogService.list(),
          companyId === null ? Promise.resolve([]) : this.catalogService.habitsOf(companyId),
          companyId === null ? this.pickupsService.list() : this.pickupsService.listFor(companyId),
          reading.then((found) => this.zonesService.listFor(audienceOf(found?.status ?? null))),
          this.customers.deliveryAvailability().catch(() => DEFAULT_DELIVERY_AVAILABILITY),
          // Un particulier, sans société, n'a pas de rayon à lui : prix d'étiquette.
          companyId === null
            ? Promise.resolve(NO_SHELF_PRICES)
            : loadShelfPrices(() => this.catalogService.shelfPricesOf(companyId)),
        ]);
      this.order.set(order);
      this.customer.set(customer ?? null);
      this.catalogue.set(catalogue);
      this.habits.set(habits);
      this.shelfPrices.set(shelfPrices.prices);
      this.shelfPricesIssue.set(shelfPrices.failure);
      this.pickups.set(pickups);
      this.zones.set(zones);
      this.deliveryAvailability.set(availability);
      this.cart.offerOptions(
        revisionOptionGroupsOf(optionGroupsIndexOf(shelfPrices.prices), order),
      );
      this.cart.restore(revisionCartOf(order, catalogue));
      this.draft.restore(revisionDraftOf(order, pickups, customer?.addresses ?? []));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected onAdd(line: ProposedLine): void {
    this.cart.add(
      {
        sku: line.product.id,
        name: line.product.name,
        unitPriceMillicents: line.unitPriceMillicents,
        // Au poids (P5) : la quantité est en grammes, au pas et au minimum de l'article.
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

  protected async askQuote(): Promise<void> {
    const content = this.content();
    if (content === null) {
      return;
    }
    this.quoting.set(true);
    this.refusal.set(null);
    try {
      const view = await this.orders.quoteRevision(this.orderId(), content);
      this.quoted.set({ view, content: JSON.stringify(content) });
    } catch (error) {
      this.refuse(error, "Le devis n'a pas pu être calculé.");
    } finally {
      this.quoting.set(false);
    }
  }

  protected async validate(): Promise<void> {
    const content = this.content();
    const quote = this.quote();
    if (content === null || quote === null || this.refused() || this.limitBlocker() !== null) {
      return;
    }
    this.submitting.set(true);
    this.refusal.set(null);
    this.refusedTotal.set(null);
    try {
      // Le total envoyé est celui du devis affiché : `quote()` n'existe que
      // pour la commande voulue qu'il chiffre.
      const revised = await this.orders.revise(this.orderId(), {
        ...content,
        expectedRevision: quote.revision,
        expectedTotalCents: quote.totalCents,
        // Le motif part avec la modification seule : le devis ne le lit pas.
        ...itemLimitReasonPayloadOf(this.draft.itemLimitOverriding(), this.draft.itemLimitReason()),
      });
      const refund = settlementRefundOf(quote);
      this.notify.success(
        `Commande modifiée — nouveau total ${formatCents(revised.totalCents)}.` +
          (refund === null ? '' : ` ${refund}`),
      );
      await this.router.navigate(this.back());
    } catch (error) {
      if (isTotalChangedRefusal(error)) {
        // Pas une panne : un écart à montrer. Le devis se relit.
        this.refusedTotal.set({ cents: quote.totalCents, content: JSON.stringify(content) });
        this.quoted.set(null);
        void this.askQuote();
        return;
      }
      if (isItemLimitReasonRefusal(error)) {
        // Pas une panne : le champ du motif. On l'ouvre et on y ramène ; le
        // devis se relit pour nommer la ligne.
        // Le devis relu efface le refus affiché : la phrase se pose après.
        const said = httpErrorMessage(
          error,
          'Indiquez pourquoi vous passez outre la limite du produit.',
        );
        this.draft.itemLimitOverriding.set(true);
        this.quoted.set(null);
        await this.askQuote();
        if (this.refusal() === null) {
          this.refusal.set(said);
        }
        this.focusReason();
        return;
      }
      // `orders.cutoff.item_limit_past` compris : son message nomme le
      // produit et les sorties, sans SKU pour le situer sur une ligne.
      this.refuse(error, "La modification n'a pas abouti. Réessayez.");
    } finally {
      this.submitting.set(false);
    }
  }

  /** Amène au champ du motif, une fois rendu. */
  private focusReason(): void {
    afterNextRender(
      () => {
        const field = this.host.nativeElement.querySelector<HTMLElement>(
          '[data-item-limit-reason] textarea',
        );
        // `focus()` amène le champ à l'écran.
        field?.focus();
      },
      { injector: this.injector },
    );
  }

  private refuse(error: unknown, fallback: string): void {
    this.stale.set(httpErrorCode(error) === STALE_REVISION);
    this.refusal.set(httpErrorMessage(error, fallback));
  }
}
