import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

let bars = 0;

/**
 * **Un choix parmi deux ou trois**, à la taille du pouce. De vrais boutons
 * radio : le clavier et le lecteur d'écran les connaissent déjà.
 */
@Component({
  selector: 'app-choice-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend>{{ label() }}</legend>
      @for (option of options(); track option.value) {
        <label [class.on]="option.value === value()">
          <input
            type="radio"
            [name]="name"
            [value]="option.value"
            [checked]="option.value === value()"
            (change)="value.set(option.value)"
          />
          {{ option.label }}
        </label>
      }
    </fieldset>
  `,
  styleUrl: './choice-bar.scss',
})
export class ChoiceBar<T extends string> {
  readonly label = input.required<string>();
  readonly options = input.required<readonly { readonly value: T; readonly label: string }[]>();
  readonly value = model.required<T>();

  protected readonly name = `choice-${String((bars += 1))}`;
}
