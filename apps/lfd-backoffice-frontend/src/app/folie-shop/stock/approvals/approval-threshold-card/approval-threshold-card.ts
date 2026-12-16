import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { PageGestures } from '../../../purchasing/data/gestures';
import { minorUnitsField, minorUnitsOf } from '../../../purchasing/data/minor-units';
import { StockApprovalsService } from '../data/stock-approvals.service';

const EURO_EXPONENT = 2;

/**
 * **Le seuil d'approbation** (`plan-stock.md`, § 5.8) : un seul, pour toute la
 * Folie Shop. Pas réglé, il ne se devine pas : tout attend une deuxième
 * personne, et la carte le dit. **1 appel** à l'ouverture.
 */
@Component({
  selector: 'app-approval-threshold-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './approval-threshold-card.html',
  styleUrl: './approval-threshold-card.scss',
})
export class ApprovalThresholdCard {
  private readonly api = inject(StockApprovalsService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly saved = signal<number | null>(null);
  protected readonly canWrite = computed(() =>
    this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly label = computed(() => {
    const cents = this.saved();
    return cents === null ? null : formatCents(cents);
  });

  /** La saisie, en euros — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly amount = linkedSignal(() => {
    const cents = this.saved();
    return cents === null ? '' : minorUnitsField(cents, EURO_EXPONENT);
  });
  private readonly cents = computed(() => minorUnitsOf(this.amount(), EURO_EXPONENT));
  protected readonly errors = computed(() =>
    this.amount().trim() === '' || this.cents() !== null
      ? []
      : [{ kind: 'amount', message: 'Un montant en euros, comme 150 ou 150,50.' }],
  );
  readonly canSave = computed(
    () => this.cents() !== null && this.cents() !== this.saved() && !this.gestures.busy(),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.saved.set((await this.api.threshold()).amountCents);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async save(): Promise<void> {
    const cents = this.cents();
    if (cents === null || !this.canSave()) {
      return;
    }
    const done = await this.gestures.run(
      'Seuil enregistré.',
      'Le seuil n’a pas pu être enregistré.',
      () => this.api.setThreshold(cents),
    );
    if (done) {
      this.saved.set(cents);
    }
  }
}
