import { Component, computed, input, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldDateComponent,
  FoldInputComponent,
  FoldListboxComponent,
} from 'fold-ng';

import {
  ANY_LOT,
  hasFilters,
  MEANS_FILTER_OPTIONS,
  NO_FILTERS,
  NO_LOT,
  type RecapFilters,
  STATE_FILTER_OPTIONS,
} from '../recap-filters';

/**
 * **Les filtres du récap**, sur une ligne. Ils portent sur la liste, jamais sur
 * les chiffres du mois. « Effacer » ne paraît que s'il y a quelque chose à
 * effacer.
 */
@Component({
  selector: 'app-recap-filter-bar',
  imports: [FoldButtonComponent, FoldDateComponent, FoldInputComponent, FoldListboxComponent],
  templateUrl: './recap-filter-bar.html',
  styleUrl: './recap-filter-bar.scss',
})
export class RecapFilterBar {
  readonly filters = input.required<RecapFilters>();
  /** Les codes des lots présents dans les pièces lues. */
  readonly lots = input.required<readonly string[]>();
  /** Les jours du mois affiché (`AAAA-MM-JJ`) ; `null` sur « Tous les mois ». */
  readonly bounds = input<{ readonly first: string; readonly last: string } | null>(null);
  readonly filtersChange = output<RecapFilters>();

  protected readonly meansOptions = MEANS_FILTER_OPTIONS;
  protected readonly stateOptions = STATE_FILTER_OPTIONS;
  protected readonly active = computed(() => hasFilters(this.filters()));
  protected readonly lotOptions = computed(() => {
    const asked = this.filters().lot;
    // Un lot venu de l'adresse reste nommé, même absent des pièces : sans quoi
    // la liste serait vide sans dire par quel filtre.
    const missing = asked !== ANY_LOT && asked !== NO_LOT && !this.lots().includes(asked);
    return [
      { value: ANY_LOT, label: 'Tous les lots' },
      ...[...this.lots(), ...(missing ? [asked] : [])].map((code) => ({
        value: code,
        label: `Lot ${code}`,
      })),
      { value: NO_LOT, label: 'Sans lot' },
    ];
  });

  protected set<K extends keyof RecapFilters>(key: K, value: RecapFilters[K]): void {
    this.filtersChange.emit({ ...this.filters(), [key]: value });
  }

  protected clear(): void {
    this.filtersChange.emit(NO_FILTERS);
  }
}
