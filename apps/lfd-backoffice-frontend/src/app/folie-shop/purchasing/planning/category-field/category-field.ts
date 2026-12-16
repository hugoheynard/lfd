import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import type { CatalogueChoices } from '../data/catalogue-choices';

/**
 * **Choisir une catégorie du catalogue.** Aucun appel : la liste est lue par
 * l'écran. Sans le droit du catalogue, le champ le dit à la place.
 */
@Component({
  selector: 'app-category-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './category-field.html',
})
export class CategoryField {
  readonly choices = input.required<CatalogueChoices>();
  /** Celles qu'on ne propose pas. */
  readonly excluded = input<readonly string[]>([]);
  /** Un filtre s'efface ; une catégorie à régler, non. */
  readonly optional = input(false, { transform: booleanAttribute });
  readonly placeholder = input('Chercher une catégorie');
  readonly categoryId = model<string | null>(null);

  protected readonly options = computed(() =>
    this.choices()
      .categoryOptions()
      .filter(({ value }) => !this.excluded().includes(value)),
  );
}
