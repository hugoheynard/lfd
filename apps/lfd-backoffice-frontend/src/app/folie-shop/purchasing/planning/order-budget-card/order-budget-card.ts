import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopOrderBudgetLineView,
  FolieShopOrderBudgetView,
  FolieShopPurchaseOrderView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { NotifyService } from '../../../../notify.service';
import { GestureIntents, sentOnce } from '../../../../shared/gesture-intents';
import { instantDayLabel } from '../../../stock/data/instant-day';
import { PanelGesture } from '../../data/gestures';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import {
  budgetLineName,
  type Exponents,
  needsAcceptance,
  seenOf,
  verdictLabel,
} from '../data/order-budget-words';
import { Reading } from '../data/reading';
import { SeasonBudgetsService } from '../data/season-budgets.service';
import { ReadingSection } from '../reading-section/reading-section';

type Line = FolieShopOrderBudgetLineView;

interface OrderBudget {
  readonly view: FolieShopOrderBudgetView;
  readonly exponents: Exponents;
}

/**
 * **Ce qu'une commande fait au budget de sa saison** (`plan-stock.md`,
 * § 10.3 bis), et l'accord de passer outre. La page ne monte cette carte que
 * sous `folie_shop_stock_value:read` ; accepter demande `:write`.
 *
 * L'accord part avec ce que l'écran montrait. Refusé, le dépassement se relit et
 * se remontre : on n'accepte jamais un montant qu'on n'a pas vu.
 *
 * **1 appel** à l'ouverture et à chaque relecture de la commande, 1 de plus pour
 * les décimales d'une devise sans taux.
 */
@Component({
  selector: 'app-order-budget-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    ReadingSection,
    RouterLink,
  ],
  templateUrl: './order-budget-card.html',
  styleUrl: './order-budget-card.scss',
})
export class OrderBudgetCard {
  private readonly api = inject(SeasonBudgetsService);
  private readonly references = inject(PurchasingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  /** Le dépassement est accepté : la commande peut se passer. */
  readonly accepted = output();

  protected readonly reading = new Reading(() => this.read(this.order().id));
  protected readonly budget = computed(() => this.reading.value()?.view ?? null);
  protected readonly canAccept = computed(() =>
    this.permissions.can('folie_shop_stock_value:write'),
  );
  protected readonly rowKey = (row: Line): string => row.categoryId ?? '';
  protected readonly rowTone = (row: Line): 'warning' | null =>
    needsAcceptance(row) ? 'warning' : null;
  protected readonly columns = computed<readonly FoldTableColumn<Line>[]>(() => {
    const exponents = this.reading.value()?.exponents ?? new Map<string, number>();
    return [
      { key: 'name', label: 'Catégorie', value: budgetLineName },
      {
        key: 'budget',
        label: 'Budget',
        numeric: true,
        value: ({ budgetCents }) => (budgetCents === null ? 'Aucun' : formatCents(budgetCents)),
      },
      {
        key: 'spent',
        label: 'Déjà commandé ou reçu',
        numeric: true,
        value: (row) => formatCents(row.engagedCents + row.receivedCents),
      },
      {
        key: 'order',
        label: 'Cette commande',
        numeric: true,
        value: (row) => formatCents(row.orderCents),
      },
      { key: 'verdict', label: 'Résultat', value: (row) => verdictLabel(row, exponents) },
    ];
  });
  /** Où en est l'accord ; `null` : rien à en dire. */
  protected readonly acceptanceNote = computed(() => {
    const budget = this.budget();
    const acceptance = budget?.acceptance ?? null;
    if (budget === null || acceptance === null) {
      return null;
    }
    const given = `Un accord a été donné le ${instantDayLabel(acceptance.acceptedAt)}.`;
    return budget.acceptanceNeeded
      ? `${given} Il ne suffit plus : la commande, le budget ou les taux ont changé depuis.`
      : given;
  });

  constructor() {
    effect(() => {
      this.order();
      untracked(() => void this.reading.refresh());
    });
  }

  async accept(): Promise<void> {
    const budget = this.budget();
    if (budget === null || !budget.acceptanceNeeded || !this.canAccept()) {
      return;
    }
    const payload = seenOf(budget);
    await this.gesture.run('L’accord n’a pas pu être enregistré.', async () => {
      // Un autre dépassement est une autre intention : sa clé change avec lui.
      await sentOnce(this.intents, JSON.stringify([budget.orderId, payload]), (key) =>
        this.api.accept(budget.orderId, payload, key),
      );
      this.notify.success('Dépassement accepté : la commande peut être passée.');
      this.accepted.emit();
    });
    await this.reading.refresh();
  }

  private async read(orderId: string): Promise<OrderBudget> {
    const view = await this.api.ofOrder(orderId);
    const foreign = view.categories.some(({ uncounted }) => uncounted.length > 0);
    const currencies = foreign ? await this.references.currencies() : [];
    return { view, exponents: new Map(currencies.map(({ code, exponent }) => [code, exponent])) };
  }
}
