import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FoldButtonComponent, FoldFieldsetComponent, FoldInputComponent } from 'fold-ng';

const HEX = /^#[0-9a-f]{6}$/u;

/**
 * **La couleur de l'affiche** : la pastille, le sélecteur et le code. Vide, elle
 * suit `inherited`, et l'écran dit d'où elle vient. Le site choisit lui-même une
 * encre lisible par-dessus.
 *
 * fold n'a pas de sélecteur de couleur (vérifié dans la 0.43.0 le 2027-01-01) :
 * le natif, encadré par le fieldset fold.
 */
@Component({
  selector: 'app-fe-poster-color-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldFieldsetComponent, FoldInputComponent],
  templateUrl: './poster-color-field.html',
  styleUrl: './poster-color-field.scss',
})
export class PosterColorField {
  readonly color = input.required<string | null>();
  /** Celle du thème, quand la soirée n'a pas la sienne. */
  readonly inherited = input<string | null>(null);
  /** Ce qui vaut quand elle est vide et que rien ne se suit. */
  readonly whenEmpty = input('Aucune : le site prend l’orange de Folie Events.');
  readonly readOnly = input(false);
  readonly colorChange = output<string | null>();

  protected readonly shown = computed(() => {
    const color = this.color() ?? this.inherited();
    return color !== null && HEX.test(color) ? color : null;
  });
  protected readonly source = computed(() => {
    if (this.color() !== null) {
      return null;
    }
    return this.inherited() === null ? this.whenEmpty() : 'Celle du thème.';
  });

  protected change(typed: string): void {
    const color = typed.trim().toLowerCase();
    this.colorChange.emit(color === '' ? null : color);
  }
}
