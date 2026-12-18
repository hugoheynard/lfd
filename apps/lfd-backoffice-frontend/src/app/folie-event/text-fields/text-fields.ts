import { booleanAttribute, ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FoldInputComponent, FoldTextareaComponent } from 'fold-ng';

import type { TextDraft } from '../data/text-draft';

/** **Un texte public, dans ses deux langues** : le français fait foi, l'anglais est facultatif. */
@Component({
  selector: 'app-fe-text-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldTextareaComponent],
  templateUrl: './text-fields.html',
  styleUrl: './text-fields.scss',
})
export class TextFields {
  readonly label = input.required<string>();
  readonly value = model.required<TextDraft>();
  readonly required = input(false, { transform: booleanAttribute });
  readonly multiline = input(false, { transform: booleanAttribute });
  readonly readOnly = input(false);

  protected readonly languages = [
    { key: 'fr', name: 'français' },
    { key: 'en', name: 'anglais' },
  ] as const;

  set(language: keyof TextDraft, text: string): void {
    this.value.update((draft) => ({ ...draft, [language]: text }));
  }
}
