import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopSeasonProductView, FolieShopSeasonView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldComboboxComponent,
  FoldLoadingStateComponent,
  FoldMultiselectComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
  type FoldSelectOption,
} from 'fold-ng';

import { PanelGesture } from '../../data/gestures';
import { knownName } from '../data/planning-words';
import { ProductChoices } from '../data/product-choices';
import { SeasonsService } from '../data/seasons.service';

export interface SeasonProductPanelData {
  readonly season: FolieShopSeasonView;
  /** La ligne à corriger ; `null` : en ajouter une. */
  readonly product: FolieShopSeasonProductView | null;
}

/**
 * **Un produit de la saison** (`plan-stock.md`, § 10.3 bis) : permanent ou non,
 * la quantité visée, et les produits auxquels il ressemble. Le geste pose la
 * ligne entière, sans clé d'intention.
 *
 * Choisir un produit lit le catalogue, sous son droit à lui : sans ce droit, on
 * corrige une ligne sans toucher à ses produits de référence.
 */
@Component({
  selector: 'app-season-product-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldComboboxComponent,
    FoldLoadingStateComponent,
    FoldMultiselectComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './season-product-panel.html',
  styleUrl: './season-product-panel.scss',
})
export class SeasonProductPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeasonsService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly choices = new ProductChoices();
  protected readonly gesture = new PanelGesture();

  readonly data = input.required<SeasonProductPanelData>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly productId = linkedSignal(() => this.data().product?.productId ?? null);
  readonly carryOver = linkedSignal(() => this.data().product?.carryOver ?? false);
  readonly targetPieces = linkedSignal(() => this.data().product?.targetPieces ?? null);
  readonly references = linkedSignal<readonly string[]>(
    () => this.data().product?.referenceProductIds ?? [],
  );

  protected readonly title = computed(() => {
    const { product } = this.data();
    return product === null ? 'Ajouter un produit' : knownName(product.productName);
  });
  /** Un produit n'est qu'une fois dans une saison. */
  protected readonly productOptions = computed(() => {
    const present = new Set(this.data().season.products.map(({ productId }) => productId));
    return this.choices.sellable().filter(({ value }) => !present.has(value));
  });
  protected readonly referenceOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const known = this.choices.all();
    const missing = (this.data().product?.referenceProductIds ?? [])
      .filter((id) => !known.some(({ value }) => value === id))
      .map((id) => ({ value: id, label: 'Produit supprimé du catalogue' }));
    return [...known.filter(({ value }) => value !== this.productId()), ...missing];
  });
  readonly canSubmit = computed(() => this.productId() !== null && !this.gesture.busy());

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const productId = this.productId();
    if (productId === null || !this.canSubmit()) {
      return;
    }
    await this.gesture.run('Le produit n’a pas pu être enregistré.', async () => {
      await this.api.setProduct(this.data().season.id, productId, {
        carryOver: this.carryOver(),
        targetPieces: this.targetPieces(),
        referenceProductIds: this.references(),
      });
      this.ref.close(true);
    });
  }
}
