import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  type OnInit,
} from '@angular/core';
import type {
  FolieShopSeasonBudgetLineView,
  FolieShopSeasonBudgetView,
} from '@lfd/backoffice-contracts';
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

import { CategoryField } from '../category-field/category-field';
import { CatalogueChoices } from '../data/catalogue-choices';
import { PanelGesture } from '../../data/gestures';
import { minorUnitsErrors, minorUnitsField, minorUnitsOf } from '../../data/minor-units';
import { knownName } from '../data/planning-words';
import { SeasonBudgetsService } from '../data/season-budgets.service';

const EURO_EXPONENT = 2;

export interface SeasonBudgetPanelData {
  readonly budget: FolieShopSeasonBudgetView;
  /** La catégorie à régler ; `null` : en choisir une. */
  readonly line: FolieShopSeasonBudgetLineView | null;
}

/**
 * **Le budget d'une catégorie pour une saison** (`plan-stock.md`, § 10.3 bis),
 * en euros de coût. Le retirer n'est pas le mettre à zéro : sans budget, plus
 * rien ne se compare. Le geste pose un état, sans clé d'intention.
 */
@Component({
  selector: 'app-season-budget-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CategoryField,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './season-budget-panel.html',
  styleUrl: './season-budget-panel.scss',
})
export class SeasonBudgetPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'sm' };

  private readonly api = inject(SeasonBudgetsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly choices = new CatalogueChoices();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<SeasonBudgetPanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly categoryId = linkedSignal(() => this.data().line?.categoryId ?? null);
  readonly amount = linkedSignal(() => {
    const cents = this.data().line?.budgetCents ?? null;
    return cents === null ? '' : minorUnitsField(cents, EURO_EXPONENT);
  });

  protected readonly title = computed(() => {
    const { line } = this.data();
    return line === null ? 'Ajouter un budget' : `Budget de ${knownName(line.categoryName)}`;
  });
  /** Les catégories qui ont déjà une ligne se règlent depuis elle. */
  protected readonly taken = computed(() =>
    this.data().budget.categories.flatMap(({ categoryId }) =>
      categoryId === null ? [] : [categoryId],
    ),
  );
  protected readonly amountErrors = computed(() => minorUnitsErrors(this.amount(), EURO_EXPONENT));
  private readonly cents = computed(() => minorUnitsOf(this.amount(), EURO_EXPONENT));
  readonly canSubmit = computed(
    () => this.categoryId() !== null && this.cents() !== null && !this.gesture.busy(),
  );

  ngOnInit(): void {
    if (this.data().line === null) {
      void this.choices.load();
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (this.canSubmit()) {
      await this.set(this.cents());
    }
  }

  async withdraw(): Promise<void> {
    await this.set(null);
  }

  private async set(cents: number | null): Promise<void> {
    const categoryId = this.categoryId();
    if (categoryId === null) {
      return;
    }
    await this.gesture.run('Le budget n’a pas pu être enregistré.', async () => {
      await this.api.setBudget(this.data().budget.seasonId, categoryId, cents);
      this.ref.close(true);
    });
  }
}
