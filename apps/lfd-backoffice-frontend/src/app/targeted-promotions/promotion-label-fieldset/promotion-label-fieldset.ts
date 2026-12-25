import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { FoldDisclosureComponent, FoldInputComponent } from 'fold-ng';

/** Un texte client, dans les trois langues de la boutique. */
export interface PromotionLabelText {
  readonly fr: string;
  readonly en: string;
  readonly it: string;
}

/**
 * **Un texte que lit le client, ses traductions repliées** : le français suffit
 * le plus souvent, et l'anglais et l'italien s'y replient. Le volet s'ouvre de
 * lui-même quand une traduction existe, et ne se referme jamais seul — effacer
 * un champ ne doit pas le faire disparaître sous les doigts.
 */
@Component({
  selector: 'app-promotion-label-fieldset',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldDisclosureComponent, FoldInputComponent],
  templateUrl: './promotion-label-fieldset.html',
  styleUrl: './promotion-label-fieldset.scss',
})
export class PromotionLabelFieldset {
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  readonly text = input.required<PromotionLabelText>();
  readonly disabled = input(false);
  readonly textChange = output<PromotionLabelText>();

  protected readonly open = signal(false);

  constructor() {
    effect(() => {
      const { en, it } = this.text();
      if (en !== '' || it !== '') {
        this.open.set(true);
      }
    });
  }

  protected patch(change: Partial<PromotionLabelText>): void {
    this.textChange.emit({ ...this.text(), ...change });
  }
}
