import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { CurrencyList } from '../data/currency-list';
import { codeLabel, currencyName } from '../data/iso-names';

/**
 * **Choisir une devise** parmi celles que le serveur accepte, par son nom ou
 * par son code. Aucun appel : la liste est lue par l'écran.
 */
@Component({
  selector: 'app-currency-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './currency-field.html',
})
export class CurrencyField {
  readonly list = input.required<CurrencyList>();
  readonly label = input('Devise');
  readonly hint = input<string>();
  readonly code = model<string | null>(null);

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() =>
    this.list()
      .currencies()
      .map(({ code }) => ({ value: code, label: codeLabel(code, currencyName(code)) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  );
}
