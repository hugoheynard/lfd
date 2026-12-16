import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  FolieShopReplenishmentRuleView,
  FolieShopStockWithBinsView,
  FolieShopVariantWithoutStockView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldComboboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { PanelGesture } from '../../../purchasing/data/gestures';
import { namedSku } from '../../data/article-name';
import { StockCatalogueService } from '../../data/stock-catalogue.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { STOCK_PIECES_MAX } from '../../data/stock-pieces';
import { PickList } from '../../pick-list/pick-list';
import { articleChoices, levelsProblem, productChoices } from '../data/rule-choices';
import { ReplenishmentService, RULES_MAX } from '../data/replenishment.service';

export interface ReplenishmentRulePanelData {
  readonly location: { readonly id: string; readonly name: string };
  /** Où chercher des articles à proposer : le point de vente et les entrepôts. */
  readonly sourceIds: readonly string[];
  /** Le seuil à corriger ; `null` : en poser de nouveaux. */
  readonly rule: FolieShopReplenishmentRuleView | null;
}

type Scope = 'items' | 'product';

/**
 * **Poser un minimum et une cible** (`plan-stock.md`, § 10.1), pour des
 * articles ou pour un produit entier. Un article déjà réglé prend les nouveaux
 * nombres. Se ferme sur `true` quand c'est fait.
 *
 * Pour proposer des articles : **1 appel** par emplacement source, 1 pour ceux
 * qui n'ont plus une pièce, et 1 par code-barres saisi. Aucun en correction.
 */
@Component({
  selector: 'app-replenishment-rule-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldComboboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    PickList,
  ],
  templateUrl: './replenishment-rule-panel.html',
  styleUrl: './replenishment-rule-panel.scss',
})
export class ReplenishmentRulePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(ReplenishmentService);
  private readonly levels = inject(StockLevelsService);
  private readonly catalogue = inject(StockCatalogueService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<ReplenishmentRulePanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly scope = signal<Scope>('items');
  readonly skus = signal<readonly string[]>([]);
  readonly productId = signal<string | null>(null);
  readonly minimum = linkedSignal(() => this.data().rule?.minimum ?? null);
  readonly target = linkedSignal(() => this.data().rule?.target ?? null);

  protected readonly max = STOCK_PIECES_MAX;
  protected readonly rulesMax = RULES_MAX;
  private readonly stock = signal<readonly FolieShopStockWithBinsView[]>([]);
  private readonly without = signal<readonly FolieShopVariantWithoutStockView[]>([]);
  protected readonly choicesFailed = signal(false);
  protected readonly articles = computed(() => articleChoices(this.stock(), this.without()));
  protected readonly products = computed(() => productChoices(this.stock(), this.without()));
  protected readonly corrected = computed(() => {
    const { rule } = this.data();
    return rule === null ? null : namedSku(rule.sku, rule.article);
  });
  protected readonly targetErrors = computed(() => {
    const message = levelsProblem(this.minimum(), this.target());
    return message === null ? [] : [{ kind: 'levels', message }];
  });
  protected readonly tooMany = computed(
    () => this.scope() === 'items' && this.skus().length > RULES_MAX,
  );
  private readonly list = viewChild(PickList);
  /** Un code-barres se cherche encore : son article n'est pas dans la liste. */
  protected readonly searching = computed(() => this.list()?.search.busy() ?? false);
  private readonly aimed = computed(() => {
    if (this.data().rule !== null) {
      return true;
    }
    return this.scope() === 'product'
      ? this.productId() !== null
      : this.skus().length > 0 && !this.tooMany();
  });
  private readonly changed = computed(() => {
    const { rule } = this.data();
    return rule === null || rule.minimum !== this.minimum() || rule.target !== this.target();
  });
  readonly canSubmit = computed(
    () =>
      this.aimed() &&
      this.changed() &&
      this.minimum() !== null &&
      this.target() !== null &&
      this.targetErrors().length === 0 &&
      !this.searching() &&
      !this.gesture.busy(),
  );

  constructor() {
    effect(() => {
      const { rule, sourceIds } = this.data();
      if (rule === null) {
        untracked(() => void this.loadChoices(sourceIds));
      }
    });
  }

  chooseScope(value: string | null): void {
    this.scope.set(value === 'product' ? 'product' : 'items');
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [minimum, target] = [this.minimum(), this.target()];
    if (minimum === null || target === null || !this.canSubmit()) {
      return;
    }
    const { location, rule } = this.data();
    const productId = this.productId();
    await this.gesture.run('Le seuil n’a pas pu être posé.', async () => {
      if (rule === null && this.scope() === 'product' && productId !== null) {
        await this.api.setForProduct({ locationId: location.id, productId, minimum, target });
      } else {
        const skus = rule === null ? this.skus() : [rule.sku];
        await this.api.setRules({
          locationId: location.id,
          lines: skus.map((sku) => ({ sku, minimum, target })),
        });
      }
      this.ref.close(true);
    });
  }

  private async loadChoices(sourceIds: readonly string[]): Promise<void> {
    this.choicesFailed.set(false);
    try {
      const [without, ...stock] = await Promise.all([
        this.catalogue.withoutStock(),
        ...sourceIds.map((id) => this.levels.at(id)),
      ]);
      this.without.set(without);
      this.stock.set(stock.flat());
    } catch {
      this.choicesFailed.set(true);
    }
  }
}
