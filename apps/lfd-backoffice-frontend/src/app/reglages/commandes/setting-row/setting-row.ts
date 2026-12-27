import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * **Un réglage, une ligne** : son libellé, sa valeur en vigueur, ce qu'elle
 * change, et son geste projeté à droite. Toutes les cartes de « Heure limite de
 * commande » s'écrivent avec elle, pour se lire de la même façon.
 */
@Component({
  selector: 'app-setting-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="text">
      <p class="label">{{ label() }}</p>
      @if (value(); as shown) {
        <p class="value">{{ shown }}</p>
      }
      @if (hint(); as shown) {
        <p class="hint">{{ shown }}</p>
      }
    </div>
    <ng-content />
  `,
  styleUrl: './setting-row.scss',
})
export class SettingRow {
  readonly label = input.required<string>();
  readonly value = input<string | null>(null);
  readonly hint = input<string | null>(null);
}
