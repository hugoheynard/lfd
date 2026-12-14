import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import type {
  FolieShopProductView,
  FolieShopSizeChartView,
  GenerateFolieShopVariantsPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldInputComponent,
  FoldMultiselectComponent,
} from 'fold-ng';

import { priceCentsOf } from '../data/price-input';
import { missingCombinations, type AxisNames } from '../data/variant-grid';

/**
 * **La grille en un geste** (`plan-catalogue.md`, § 5.4) : toutes les
 * combinaisons des tailles, couleurs et formats choisis, à un prix commun —
 * les exceptions (le XXL plus cher) se corrigent ensuite. Seules les
 * combinaisons absentes naissent : rejouer le geste avec une couleur de plus
 * ne crée que les siennes. Tout est choisi par défaut ; une taille retirée de
 * la grille n'est pas proposée.
 */
@Component({
  selector: 'app-variant-grid-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldInputComponent,
    FoldMultiselectComponent,
  ],
  templateUrl: './variant-grid-card.html',
  styleUrl: './variant-grid-card.scss',
})
export class VariantGridCard {
  readonly product = input.required<FolieShopProductView>();
  /** La grille du produit, si elle est en service. */
  readonly chart = input<FolieShopSizeChartView | null>(null);
  readonly names = input.required<AxisNames>();
  readonly busy = input(false);

  readonly generate = output<GenerateFolieShopVariantsPayload>();

  protected readonly sizeOptions = computed(() =>
    (this.chart()?.sizes ?? [])
      .filter((size) => !size.retired)
      .map((size) => ({ value: size.id, label: size.code })),
  );
  protected readonly colourOptions = computed(() =>
    this.product().axes.colourIds.map((id) => ({
      value: id,
      label: this.names().colours.get(id) ?? 'Couleur archivée',
    })),
  );
  protected readonly formatOptions = computed(() =>
    this.product().axes.formats.map((format) => ({ value: format.id, label: format.label.fr })),
  );
  protected readonly hasAxes = computed(
    () => this.sizeOptions().length + this.colourOptions().length + this.formatOptions().length > 0,
  );

  /** Les choix — publics pour que la spec joue le geste sans le DOM de fold. */
  readonly sizeIds = signal<readonly string[]>([]);
  readonly colourIds = signal<readonly string[]>([]);
  readonly formatIds = signal<readonly string[]>([]);
  readonly price = signal('');

  /** Un prix vide : les déclinaisons naissent sans prix ; illisible : on ne génère pas. */
  protected readonly priceCents = computed(() => {
    const raw = this.price().trim();
    return raw === '' ? null : priceCentsOf(raw);
  });
  protected readonly priceInvalid = computed(
    () => this.price().trim() !== '' && this.priceCents() === null,
  );
  protected readonly toCreate = computed(() =>
    missingCombinations(
      this.product().variants,
      this.sizeIds(),
      this.colourIds(),
      this.formatIds(),
    ),
  );

  constructor() {
    effect(() => {
      this.sizeIds.set(this.sizeOptions().map((option) => option.value));
      this.colourIds.set(this.colourOptions().map((option) => option.value));
      this.formatIds.set(this.formatOptions().map((option) => option.value));
    });
  }

  submit(): void {
    if (this.toCreate() === 0 || this.priceInvalid()) {
      return;
    }
    this.generate.emit({
      sizeIds: this.sizeIds(),
      colourIds: this.colourIds(),
      formatIds: this.formatIds(),
      priceCents: this.priceCents(),
    });
  }
}
