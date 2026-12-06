import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  NewAccountGap,
  NewAccountReadinessView,
  NewAccountsReadinessView,
} from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  type FoldTableColumn,
  type FoldTableEmpty,
} from 'fold-ng';

import { DailySummaryService } from '../daily-summary.service';
import { GAP_LABELS } from './gap-labels';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les comptes entrés aujourd'hui** (créés ou activés) et ce qui leur manque
 * pour commander demain : un manque commercial, à régler le jour même. Les
 * étapes sont celles du Suivi commercial ; la mercuriale ne bloque pas la
 * commande, mais son oubli se dit aussi.
 */
@Component({
  selector: 'app-new-accounts',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    RouterLink,
  ],
  templateUrl: './new-accounts.html',
  styleUrl: './new-accounts.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewAccounts {
  private readonly api = inject(DailySummaryService);

  protected readonly state = signal<LoadState>('loading');
  protected readonly view = signal<NewAccountsReadinessView | null>(null);
  protected gapLabel(gap: NewAccountGap): string {
    return GAP_LABELS[gap];
  }

  protected readonly columns: readonly FoldTableColumn<NewAccountReadinessView>[] = [
    { key: 'name', label: 'Compte' },
    { key: 'entered', label: 'Entré', width: '7rem' },
    { key: 'gaps', label: 'Ce qui manque' },
  ];
  protected readonly rowKey = (row: NewAccountReadinessView): string => row.companyId;
  protected readonly nobodyEntered: FoldTableEmpty = { title: "Aucun compte entré aujourd'hui" };

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.view.set(await this.api.newAccounts());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
