import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CustomerAudience, OrderOpeningView } from '@lfd/contracts';
import type { OrderOpeningExemptionView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { OrderOpeningExemptionsCard } from '../order-opening-exemptions-card/order-opening-exemptions-card';
import { OrderOpeningExemptionsService } from '../order-opening-exemptions.service';
import { OrderOpeningService } from '../order-opening.service';
import { parisToday } from '../../../shared/paris-today';
import { closureNotice, type ClosureNotice } from './closure-notice';
import { AUDIENCE_TITLES, OPENING_BADGES, openingRule, type OpeningRule } from './opening-rule';

type LoadState = 'loading' | 'ready' | 'error';

/** Une ligne d'état : une clientèle, et la règle en vigueur. */
interface AudienceRow {
  readonly audience: CustomerAudience;
  readonly title: string;
  readonly rule: OpeningRule;
}

/**
 * **Ouverture du e-commerce** — Réglages › Commandes, sous `lfc_order_opening`.
 *
 * Les interrupteurs ① ② se règlent dans « Qui commande », leur seul endroit
 * (`documentation/commandes/passation/qui-commande.md`,
 * § 3.4) : cette page dit l'état de chaque clientèle et y renvoie. Elle garde
 * ce qui n'a pas sa place dans une grille — l'encadré qui dit, quand la
 * boutique est fermée, à qui et combien d'exemptions jouent (décision de Hugo
 * du 2026-10-26), et la liste des exemptions (③), qui s'ajoutent et se
 * retirent ici.
 *
 * Fermée, la boutique garde son catalogue et ses prix : seules les passations
 * de la clientèle sont refusées (409). L'écran ne décide rien.
 */
@Component({
  selector: 'app-order-opening-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    OrderOpeningExemptionsCard,
    RouterLink,
  ],
  templateUrl: './order-opening-page.html',
  styleUrl: './order-opening-page.scss',
})
export class OrderOpeningPage {
  private readonly service = inject(OrderOpeningService);
  private readonly exemptionsApi = inject(OrderOpeningExemptionsService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** Les exemptions s'ajoutent et se retirent sous `lfc_order_opening:write`. */
  protected readonly canWrite = computed(() => this.permissions.can('lfc_order_opening:write'));

  protected readonly badges = OPENING_BADGES;
  /** Le jour à Paris : une date qui ne le dépasse pas ne restreint rien. */
  protected readonly today = signal(parisToday());

  protected readonly state = signal<LoadState>('loading');
  protected readonly settings = signal<OrderOpeningView | null>(null);
  protected readonly exemptions = signal<readonly OrderOpeningExemptionView[]>([]);

  /** Une ligne d'état par clientèle, dans les mots de la règle (`opening-rule.ts`). */
  protected readonly rows = computed<readonly AudienceRow[]>(() => {
    const view = this.settings();
    if (view === null) {
      return [];
    }
    const exemptions = this.exemptions();
    const today = this.today();
    const row = (audience: CustomerAudience, open: boolean, day?: string | null): AudienceRow => ({
      audience,
      title: AUDIENCE_TITLES[audience],
      rule: openingRule({ audience, open, firstDay: day ?? null, today, exemptions }),
    });
    return [
      row('b2b', view.ordersOpenToB2b, view.firstServiceDayB2b),
      row('b2c', view.ordersOpenToB2c, view.firstServiceDayB2c),
    ];
  });

  /** L'encadré d'en-tête ; `null` quand tout est ouvert. */
  protected readonly notice = computed<ClosureNotice | null>(() => {
    const view = this.settings();
    return view === null ? null : closureNotice(view, this.exemptions().length);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [settings, exemptions] = await Promise.all([
        this.service.read(),
        this.exemptionsApi.list(),
      ]);
      this.settings.set(settings);
      this.exemptions.set(exemptions);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Après un ajout ou un retrait : la liste relue, l'encadré recompté. Un échec garde l'ancienne. */
  protected async reloadExemptions(): Promise<void> {
    try {
      this.exemptions.set(await this.exemptionsApi.list());
    } catch (error) {
      // Le geste a abouti ; seule la relecture a échoué, et la liste affichée reste l'ancienne.
      this.notify.error(
        error,
        'La liste des exemptions n’a pas pu être relue : rechargez la page.',
      );
    }
  }
}
