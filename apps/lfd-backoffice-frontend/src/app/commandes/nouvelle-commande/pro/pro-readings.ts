import { computed, inject, signal } from '@angular/core';
import {
  audienceOf,
  DEFAULT_DELIVERY_AVAILABILITY,
  type AdminOrderRow,
  type BudgetCommitmentRequirementsView,
  type CatalogItemView,
  type CustomerSkuStat,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type OrderView,
  type PickupAddressView,
} from '@lfd/contracts';
import type { CustomerShelfPricesView } from '@lfd/backoffice-contracts';

import { DeliveryZonesService } from '../../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../../b2b/reglages/pickup-addresses.service';
import { AdminCatalogService } from '../../catalog.service';
import type { OrderEntrySource } from '../../order-entry-sources';
import { AdminOrdersService } from '../../orders.service';
import { loadShelfPrices } from '../customer-shelf-prices';
import type { OrderEntryCustomer } from '../order-entry-customer';

/** Combien de commandes passées la colonne de gauche propose comme modèles. */
const HISTORY_SIZE = 30;

/**
 * **Ce que la saisie d'un pro lit au serveur** : la société, ce qu'elle peut commander et à
 * quel prix, ses commandes, ses points, ses zones. Une instance par page, créée dans son
 * contexte d'injection.
 */
export class ProReadings {
  private readonly orders = inject(AdminOrdersService);
  private readonly catalogService = inject(AdminCatalogService);
  private readonly pickupsService = inject(PickupAddressesService);
  private readonly zonesService = inject(DeliveryZonesService);

  /** @param source la fiche du client, ou le détail du comptoir — selon les droits. */
  constructor(private readonly source: OrderEntrySource) {}

  readonly company = signal<OrderEntryCustomer | null>(null);
  readonly history = signal<readonly AdminOrderRow[]>([]);
  readonly habits = signal<readonly CustomerSkuStat[]>([]);
  readonly catalogue = signal<readonly CatalogItemView[]>([]);
  /** Les prix du rayon de ce client ; `null` si illisibles : la liste reste au prix d'étiquette. */
  readonly shelfPrices = signal<CustomerShelfPricesView | null>(null);
  readonly shelfPricesIssue = signal<string | null>(null);
  readonly pickups = signal<readonly PickupAddressView[]>([]);
  readonly zones = signal<readonly DeliveryZoneView[]>([]);
  readonly deliveryAvailability = signal<DeliveryAvailabilityView>(DEFAULT_DELIVERY_AVAILABILITY);
  /**
   * Ce que le payeur public exige de son engagement budgétaire, lu pour un organisme
   * public seulement. Illisible, la saisie reste : la passation dira ce qui manque.
   */
  readonly commitmentRequirements = signal<BudgetCommitmentRequirementsView | null>(null);
  readonly commitmentRequirementsFailed = signal(false);
  /** La société donne-t-elle une référence de commande ? Faux tant que ce n'est pas lu. */
  readonly externalOrderNumberAccepted = signal(false);
  /** La commande passée qu'on relit. */
  readonly selectedOrderId = signal<string | null>(null);
  readonly selectedOrder = signal<OrderView | null>(null);

  readonly companyName = computed(() => this.company()?.displayName ?? '');
  readonly buyers = computed(() => this.company()?.buyers ?? []);
  readonly addresses = computed(() => this.company()?.addresses ?? []);
  readonly preferredPickupId = computed(() => this.company()?.preferredPickupId ?? null);
  /** Dit pour ne pas proposer un bouton qui échouerait ; c'est le serveur qui décide. */
  readonly settlesOnAccount = computed(() => this.company()?.settlesOnAccount ?? false);
  readonly payerIsPublic = computed(() => this.company()?.payerIsPublic ?? false);
  readonly payerIsInHouse = computed(() => this.company()?.payerIsInHouse ?? false);
  /** Pro si la société est active, suspendue ou en attente ; la même règle que le serveur. */
  readonly audience = computed(() => audienceOf(this.company()?.status ?? null));

  /**
   * Lit tout ce que l'écran demande, ensemble : le commercial a le client en ligne. Seules
   * les zones attendent le client, leur frais est celui de SA clientèle.
   *
   * @returns la société, ou `null` si elle est inconnue.
   * @throws le refus du serveur, que la page montre.
   */
  async read(companyId: string): Promise<OrderEntryCustomer | null> {
    const customer = this.source.customer(companyId);
    const [company, history, catalogue, habits, pickups, zones, availability, prices] =
      await Promise.all([
        customer,
        this.orders.list({ companyId, limit: HISTORY_SIZE }),
        this.catalogService.list(),
        this.catalogService.habitsOf(companyId),
        this.pickupsService.listFor(companyId),
        customer.then((found) => this.zonesService.listFor(audienceOf(found?.status ?? null))),
        // Illisible : le défaut du contrat, ouvert. Le serveur refuse de toute façon une
        // livraison fermée, et ce refus-là est montré.
        this.source.deliveryAvailability().catch(() => DEFAULT_DELIVERY_AVAILABILITY),
        // Ne rejette jamais : sans elle, la liste reste au prix d'étiquette et le dit.
        loadShelfPrices(() => this.catalogService.shelfPricesOf(companyId)),
      ]);
    if (company === undefined) {
      return null;
    }
    this.company.set(company);
    this.history.set(history.rows);
    this.catalogue.set(catalogue);
    this.habits.set(habits);
    this.shelfPrices.set(prices.prices);
    this.shelfPricesIssue.set(prices.failure);
    this.pickups.set(pickups);
    this.zones.set(zones);
    this.deliveryAvailability.set(availability);
    return company;
  }

  /** Les exigences d'engagement du payeur, hors des lectures de l'écran ; `null` : illisibles. */
  async readCommitment(companyId: string): Promise<BudgetCommitmentRequirementsView | null> {
    this.commitmentRequirements.set(null);
    this.commitmentRequirementsFailed.set(false);
    try {
      const requirements = await this.orders.budgetCommitmentRequirements(companyId);
      this.commitmentRequirements.set(requirements);
      return requirements;
    } catch {
      this.commitmentRequirementsFailed.set(true);
      return null;
    }
  }

  /** Le réglage de la référence de commande ; illisible, le champ — facultatif — ne paraît pas. */
  async readExternalOrderNumber(companyId: string): Promise<void> {
    this.externalOrderNumberAccepted.set(false);
    try {
      this.externalOrderNumberAccepted.set(
        await this.source.externalOrderNumberAccepted(companyId),
      );
    } catch {
      this.externalOrderNumberAccepted.set(false);
    }
  }

  /** Relit le réglage de livraison ; un échec garde celui qu'on avait. */
  async rereadDelivery(): Promise<void> {
    try {
      this.deliveryAvailability.set(await this.source.deliveryAvailability());
    } catch {
      // Le refus de la passation vient d'être montré : rien à dire de plus.
    }
  }

  /** Relit une commande passée. L'échec remonte : l'écran le dit. */
  async openOrder(orderId: string): Promise<void> {
    this.selectedOrderId.set(orderId);
    this.selectedOrder.set(null);
    this.selectedOrder.set(await this.orders.byId(orderId));
  }
}
