import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { type DeliveryAvailabilityView, type OrderOpeningView } from '@lfd/contracts';
import {
  orderingGridOf,
  type CounterSettingsView,
  type OrderCutoffSettingsView,
  type OrderingGrid,
  type OrderingGridPoint,
  type OrderOpeningExemptionView,
  type SiteView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
  FoldPageSectionComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAudiencesCard } from '../../../b2b/reglages/delivery-audiences-card/delivery-audiences-card';
import { DeliveryAvailabilityService } from '../../../b2b/reglages/delivery-availability.service';
import { parisToday } from '../../../shared/paris-today';
import { CounterSettingsService } from '../../comptoir/counter-settings.service';
import { SitesService } from '../../sites/sites.service';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { OrderOpeningAudiencesCard } from '../order-opening-audiences-card/order-opening-audiences-card';
import { OrderOpeningExemptionsService } from '../order-opening-exemptions.service';
import { OrderOpeningService } from '../order-opening.service';
import {
  OrderingClientCard,
  type ClientChoice,
} from '../ordering-client-card/ordering-client-card';
import { OrderingCodeRulesCard } from '../ordering-code-rules-card/ordering-code-rules-card';
import { OrderingGridCard } from '../ordering-grid-card/ordering-grid-card';
import { OrderingPointsCard } from '../ordering-points-card/ordering-points-card';
import { OrderingTeamCard } from '../ordering-team-card/ordering-team-card';
import { SameDayCircuitCard } from '../same-day-circuit-card/same-day-circuit-card';

type LoadState = 'loading' | 'ready';

/** La valeur du choix « Tous les points ». */
const ALL_POINTS = 'all';

/**
 * **Qui commande, et comment** — Réglages › Commandes
 * (`documentation/commandes/passation/qui-commande.md`).
 *
 * La page COMPOSE : chaque réglage reste dans sa table, sous son droit et sa
 * route. Elle lit ceux que l'on a le droit de lire, les passe à
 * `orderingGridOf` (`@lfd/contracts`, les prédicats mêmes de la passation),
 * et met la grille en mots. Elle ne recalcule aucune règle.
 *
 * - Un réglage non lu — droit absent ou échec — entre à `null` : ses cases
 *   disent « non lu », jamais « fermé » (le vide qui ment).
 * - Chaque bloc ne s'affiche qu'à qui a son droit de lecture, et ne se règle
 *   qu'à qui a l'écriture (chaque carte le lit elle-même).
 * - Les interrupteurs simples (① ② ④ ⑥ ⑦ ⑧) n'existent plus qu'ici (§ 3.4) ;
 *   après un envoi accepté, la carte relit son réglage et le rend, et la
 *   grille se recalcule. Un refus reste dans la carte et ne change rien.
 */
@Component({
  selector: 'app-ordering-grid-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DeliveryAudiencesCard,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    FoldPageSectionComponent,
    FoldViewToggleComponent,
    OrderOpeningAudiencesCard,
    OrderingClientCard,
    OrderingCodeRulesCard,
    OrderingGridCard,
    OrderingPointsCard,
    OrderingTeamCard,
    SameDayCircuitCard,
  ],
  templateUrl: './ordering-grid-page.html',
})
export class OrderingGridPage {
  private readonly permissions = inject(PermissionsStore);
  private readonly openingApi = inject(OrderOpeningService);
  private readonly exemptionsApi = inject(OrderOpeningExemptionsService);
  private readonly deliveryApi = inject(DeliveryAvailabilityService);
  private readonly sameDayApi = inject(OrderCutoffSettingsService);
  private readonly sitesApi = inject(SitesService);
  private readonly counterApi = inject(CounterSettingsService);

  protected readonly canReadOpening = computed(() =>
    this.permissions.can('lfc_order_opening:read'),
  );
  protected readonly canReadSettings = computed(() =>
    this.permissions.can('lfc_order_settings:read'),
  );
  protected readonly canReadDelivery = computed(() =>
    this.permissions.can('delivery_availability:read'),
  );
  protected readonly canReadSites = computed(() => this.permissions.can('lfc_site_settings:read'));
  protected readonly canReadRoles = computed(() => this.permissions.can('staff_access:read'));
  /** « Voir pour un client » : sous le droit de la fiche client, comme sa route. */
  protected readonly canReadCompanies = computed(() => this.permissions.can('b2b_companies:read'));

  /** Le jour à Paris : un premier jour commandable passé ne restreint plus rien. */
  protected readonly today = signal(parisToday());
  protected readonly state = signal<LoadState>('loading');

  // Les réglages lus ; `null` = non lu (droit absent ou échec).
  protected readonly opening = signal<OrderOpeningView | null>(null);
  protected readonly exemptions = signal<readonly OrderOpeningExemptionView[] | null>(null);
  protected readonly delivery = signal<DeliveryAvailabilityView | null>(null);
  protected readonly sameDay = signal<OrderCutoffSettingsView | null>(null);
  /** Les points de retrait : sites `pickup`, non archivés. */
  protected readonly sites = signal<readonly SiteView[] | null>(null);
  protected readonly counter = signal<CounterSettingsView | null>(null);

  /** Le point regardé ; `null` : tous les points. */
  protected readonly pointId = signal<string | null>(null);
  /** Le client regardé ; `null` : la grille de principe. */
  protected readonly clientChoice = signal<ClientChoice | null>(null);
  protected readonly client = computed(() => this.clientChoice()?.client ?? null);

  protected readonly points = computed<readonly OrderingGridPoint[] | null>(() => {
    const sites = this.sites();
    if (sites === null) {
      return null;
    }
    const counter = this.counter();
    return sites.map((site) => ({
      id: site.id,
      label: site.label,
      pickupAudiences: site.pickupAudiences,
      immediateWithoutStock:
        counter?.sites.find((line) => line.siteId === site.id)?.immediateWithoutStock ?? null,
      publicOnlineWithoutStock:
        counter?.sites.find((line) => line.siteId === site.id)?.publicOnlineWithoutStock ?? null,
    }));
  });

  protected readonly grid = computed<OrderingGrid>(() =>
    orderingGridOf({
      opening: this.opening(),
      delivery: this.delivery(),
      sameDay: this.sameDay(),
      points: this.points(),
      pointId: this.pointId(),
      today: this.today(),
      client: this.client() ?? undefined,
    }),
  );

  protected readonly pointOptions = computed<readonly FoldViewToggleOption[]>(() => [
    { value: ALL_POINTS, label: 'Tous les points' },
    ...(this.sites() ?? []).map((site) => ({ value: site.id, label: site.label })),
  ]);

  protected readonly pointValue = computed(() => this.pointId() ?? ALL_POINTS);

  /** Ce que la grille regarde, en mots. */
  protected readonly scope = computed(() => {
    const id = this.pointId();
    const site = this.sites()?.find((candidate) => candidate.id === id);
    const where = site === undefined ? 'tous les points' : `au point « ${site.label} »`;
    const chosen = this.clientChoice();
    return chosen === null ? where : `${where}, pour ${chosen.label}`;
  });

  /** Les réglages qu'on a le droit de lire, et qui n'ont pas pu l'être. */
  protected readonly unread = computed<readonly string[]>(() => {
    if (this.state() !== 'ready') {
      return [];
    }
    return [
      this.canReadOpening() && this.opening() === null ? 'l’ouverture' : null,
      this.canReadOpening() && this.exemptions() === null ? 'les exemptions' : null,
      this.canReadDelivery() && this.delivery() === null ? 'la livraison' : null,
      this.canReadSettings() && this.sameDay() === null ? 'le jour même' : null,
      this.canReadSites() && this.sites() === null ? 'les points de retrait' : null,
      this.canReadSettings() && this.counter() === null ? 'la vente sans stock' : null,
    ].filter((name): name is string => name !== null);
  });

  constructor() {
    void this.load();
  }

  /** Lit chaque réglage permis ; un échec ne retient pas les autres. */
  protected async load(): Promise<void> {
    await Promise.all([
      this.read(this.canReadOpening(), () => this.openingApi.read(), this.opening),
      this.read(this.canReadOpening(), () => this.exemptionsApi.list(), this.exemptions),
      this.read(this.canReadDelivery(), () => this.deliveryApi.read(), this.delivery),
      this.read(this.canReadSettings(), () => this.sameDayApi.read(), this.sameDay),
      this.read(this.canReadSites(), () => this.pickupSites(), this.sites),
      this.read(this.canReadSettings(), () => this.counterApi.read(), this.counter),
    ]);
    this.state.set('ready');
  }

  protected choosePoint(value: string): void {
    this.pointId.set(value === ALL_POINTS ? null : value);
  }

  /** Les sites qui remettent des commandes, et qui ne sont pas archivés. */
  private async pickupSites(): Promise<readonly SiteView[]> {
    const sites = await this.sitesApi.list();
    return sites.filter((site) => site.pickup && site.archivedAt === null);
  }

  /** Lit un réglage permis ; non permis ou en échec, il reste `null` : « non lu ». */
  private async read<T>(
    allowed: boolean,
    load: () => Promise<T>,
    into: { set(value: T | null): void },
  ): Promise<void> {
    if (!allowed) {
      into.set(null);
      return;
    }
    try {
      into.set(await load());
    } catch {
      into.set(null);
    }
  }
}
