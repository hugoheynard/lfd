import { Component, computed, input, output } from '@angular/core';
import { FoldButtonComponent, FoldInputComponent } from 'fold-ng';

import type { RecapFilters } from '../recap-filters';
import { activeChip, FILTER_CHIPS, type FilterChip, filtersOfChip } from '../recap-mobile';

/** **Les filtres au téléphone** : la recherche, et une pastille par question courante. */
@Component({
  selector: 'app-recap-mobile-filters',
  imports: [FoldButtonComponent, FoldInputComponent],
  templateUrl: './recap-mobile-filters.html',
  styleUrl: './recap-mobile-filters.scss',
})
export class RecapMobileFilters {
  readonly filters = input.required<RecapFilters>();
  readonly filtersChange = output<RecapFilters>();

  protected readonly chips = FILTER_CHIPS;
  protected readonly active = computed(() => activeChip(this.filters()));

  protected search(client: string): void {
    this.filtersChange.emit({ ...this.filters(), client });
  }

  protected choose(chip: FilterChip): void {
    this.filtersChange.emit(filtersOfChip(chip, this.filters().client));
  }
}
