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
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { SeasonList } from '../data/season-list';

/** Une saison à proposer alors que la liste ne l'a pas : archivée depuis. */
export interface CurrentSeason {
  readonly id: string;
  readonly code: string;
}

/**
 * **Choisir une saison**, par son code. Aucun appel : la liste est lue par
 * l'écran. Facultative, elle peut s'effacer.
 */
@Component({
  selector: 'app-season-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './season-field.html',
})
export class SeasonField {
  readonly list = input.required<SeasonList>();
  readonly label = input('Saison');
  readonly hint = input<string>();
  readonly placeholder = input('Choisir une saison');
  readonly optional = input(false, { transform: booleanAttribute });
  /** La saison déjà choisie, si la liste ne la propose plus. */
  readonly current = input<CurrentSeason | null>(null);
  readonly seasonId = model<string | null>(null);

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const seasons = this.list()
      .seasons()
      .map(({ id, code, status }) => ({
        value: id,
        label: status === 'archived' ? `${code} (archivée)` : code,
      }));
    const current = this.current();
    return current === null || seasons.some(({ value }) => value === current.id)
      ? seasons
      : [...seasons, { value: current.id, label: `${current.code} (archivée)` }];
  });
}
