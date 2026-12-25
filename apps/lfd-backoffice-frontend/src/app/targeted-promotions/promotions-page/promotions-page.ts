import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  PromotionLifecycleState,
  PromotionListView,
  PromotionView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldNavLayoutComponent,
  FoldPageLayoutComponent,
  FoldTabPanelComponent,
  FoldTabsComponent,
  type FoldTabItem,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterFicheAudienceCard } from '../counter-fiche-audience-card/counter-fiche-audience-card';
import { namesCompanies, viewBrief, type PromotionBrief } from '../promotion-brief';
import { PromotionBriefPanel } from '../promotion-brief-panel/promotion-brief-panel';
import { STATE_LABEL, STATE_VARIANT } from '../promotion-format';
import { PromotionsService } from '../promotions.service';

/** Une carte de la liste. */
interface PromotionCard {
  readonly promotion: PromotionView;
  readonly brief: PromotionBrief;
}

type LoadState = 'loading' | 'error' | 'ready';

/** Les onglets : un par état, les terminées rangées avec les archivées. */
export type PromotionsTab = 'active' | 'scheduled' | 'paused' | 'closed';

const TAB_STATES: Readonly<Record<PromotionsTab, readonly PromotionLifecycleState[]>> = {
  active: ['active'],
  scheduled: ['scheduled'],
  paused: ['paused'],
  closed: ['ended', 'archived'],
};

const TAB_LABELS: Readonly<Record<PromotionsTab, string>> = {
  active: 'Actives',
  scheduled: 'Programmées',
  paused: 'En pause',
  closed: 'Terminées et archivées',
};

const TAB_KEYS: readonly PromotionsTab[] = ['active', 'scheduled', 'paused', 'closed'];

/**
 * **Promotions** — la liste (`documentation/promotions/promotions.md`, § 2.9, lot L7) : par public, par acheminement, par portée.
 *
 * « Nouvelle promotion » ne s'offre qu'une fois la bascule faite
 * (`editable`, dit par le serveur, lot L8). Le
 * paramètre `pickupId` restreint la liste à un point de retrait — le
 * raccourci de la fiche d'un site.
 */
@Component({
  selector: 'app-promotions-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CounterFicheAudienceCard,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldNavLayoutComponent,
    FoldPageLayoutComponent,
    FoldTabPanelComponent,
    FoldTabsComponent,
    PromotionBriefPanel,
    RouterLink,
  ],
  templateUrl: './promotions-page.html',
  styleUrl: './promotions-page.scss',
})
export class PromotionsPage {
  private readonly api = inject(PromotionsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le point de retrait, depuis la fiche d'un site (paramètre de requête). */
  readonly pickupId = input<string | undefined>();

  protected readonly state = signal<LoadState>('loading');
  private readonly view = signal<PromotionListView | null>(null);
  protected readonly pickupNames = signal<ReadonlyMap<string, string>>(new Map());
  private readonly zoneNames = signal<ReadonlyMap<string, string>>(new Map());
  private readonly companyNames = signal<ReadonlyMap<string, string>>(new Map());
  protected readonly tab = signal<PromotionsTab>('active');

  /** La carte « Fiches du comptoir » : un réglage de `b2b_pricing`, pas de `lfc_site_settings`. */
  protected readonly showsCounterFiche = computed(
    () => this.pickupId() === undefined && this.permissions.can('b2b_pricing:read'),
  );
  protected readonly editable = computed(() => this.view()?.editable ?? false);
  protected readonly promotions = computed(() => this.view()?.promotions ?? []);
  protected readonly tabs = computed<readonly FoldTabItem<PromotionsTab>[]>(() =>
    TAB_KEYS.map((key) => ({ key, label: TAB_LABELS[key], badge: this.inTab(key).length })),
  );
  /** Les promotions de l'onglet, chacune avec ce qu'on en lit d'un coup d'œil. */
  protected readonly shown = computed(() => {
    const names = {
      pickups: this.pickupNames(),
      zones: this.zoneNames(),
      companies: this.companyNames(),
    };
    return this.inTab(this.tab()).map((promotion): PromotionCard => ({
      promotion,
      brief: viewBrief(promotion, names),
    }));
  });
  protected readonly pointName = computed(() => {
    const id = this.pickupId();
    return id === undefined ? null : (this.pickupNames().get(id) ?? id);
  });

  protected readonly stateLabel = (view: PromotionView): string => STATE_LABEL[view.state];
  protected readonly stateVariant = (view: PromotionView) => STATE_VARIANT[view.state];

  constructor() {
    // Le point vient de l'URL : relire quand il change, y compris au premier passage.
    effect(() => {
      const pickupId = this.pickupId() ?? null;
      untracked(() => void this.load(pickupId));
    });
  }

  protected reload(): void {
    void this.load(this.pickupId() ?? null);
  }

  private async load(pickupId: string | null): Promise<void> {
    this.state.set('loading');
    try {
      const [view, names, zones] = await Promise.all([
        this.api.list(pickupId),
        this.api.pickupNames(),
        this.api.zoneNames(),
      ]);
      this.view.set(view);
      this.pickupNames.set(names);
      this.zoneNames.set(zones);
      this.state.set('ready');
      await this.loadCompanyNames(view.promotions);
    } catch {
      this.state.set('error');
    }
  }

  /** Lus seulement si une promotion les nomme : la liste des comptes est longue. */
  private async loadCompanyNames(promotions: readonly PromotionView[]): Promise<void> {
    if (promotions.some((promotion) => namesCompanies(promotion.audiences))) {
      this.companyNames.set(await this.api.companyNames());
    }
  }

  private inTab(key: PromotionsTab): readonly PromotionView[] {
    return this.promotions().filter((promotion) => TAB_STATES[key].includes(promotion.state));
  }
}
