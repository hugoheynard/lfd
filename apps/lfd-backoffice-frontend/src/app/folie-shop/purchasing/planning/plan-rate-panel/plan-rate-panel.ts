import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { CurrencyField } from '../../currency-field/currency-field';
import { CurrencyList } from '../../data/currency-list';
import { perEuroErrors, perEuroOf } from '../../data/exchange-rate';
import { PanelGesture } from '../../data/gestures';
import { SeasonBudgetsService } from '../data/season-budgets.service';

export interface PlanRatePanelData {
  readonly seasonId: string;
  /** Le code de la saison. */
  readonly code: string;
  /** `null` : à choisir. */
  readonly currencyCode: string | null;
  /** Le taux en vigueur ; `null` : aucun. */
  readonly perEuro: string | null;
}

/**
 * **Le taux de plan d'une devise** (`plan-stock.md`, § 10.3 bis) : combien elle
 * en vaut pour un euro, sur toute la saison. Jamais un flottant : le texte part
 * tel quel. **1 appel** à l'ouverture, les devises acceptées.
 */
@Component({
  selector: 'app-plan-rate-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CurrencyField,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './plan-rate-panel.html',
  styleUrl: './plan-rate-panel.scss',
})
export class PlanRatePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(SeasonBudgetsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly currencies = new CurrencyList();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<PlanRatePanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly currencyCode = linkedSignal(() => this.data().currencyCode);
  readonly perEuro = linkedSignal(() => this.data().perEuro?.replace('.', ',') ?? '');

  protected readonly rateErrors = computed(() => perEuroErrors(this.perEuro()));
  private readonly rate = computed(() => perEuroOf(this.perEuro()));
  readonly canSubmit = computed(
    () => this.currencyCode() !== null && this.rate() !== null && !this.gesture.busy(),
  );

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (this.canSubmit()) {
      await this.set(this.rate());
    }
  }

  async withdraw(): Promise<void> {
    await this.set(null);
  }

  private async set(perEuro: string | null): Promise<void> {
    const currencyCode = this.currencyCode();
    if (currencyCode === null) {
      return;
    }
    await this.gesture.run('Le taux n’a pas pu être enregistré.', async () => {
      await this.api.setRate(this.data().seasonId, currencyCode, perEuro);
      this.ref.close(true);
    });
  }
}
