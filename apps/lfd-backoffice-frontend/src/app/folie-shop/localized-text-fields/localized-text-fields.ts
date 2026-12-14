import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FoldInputComponent, FoldTextareaComponent } from 'fold-ng';

import type { LocalizedDraft } from '../data/localized-draft';

type Locale = keyof LocalizedDraft;

/**
 * **Un texte du catalogue de la Folie Shop, dans ses trois langues** : le
 * français, qui fait foi, puis l'anglais et l'italien, facultatifs
 * (`plan-catalogue.md`, § 9.4). La boutique retombe sur le français quand une
 * traduction manque.
 */
@Component({
  selector: 'app-localized-text-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldTextareaComponent],
  templateUrl: './localized-text-fields.html',
  styleUrl: './localized-text-fields.scss',
})
export class LocalizedTextFields {
  /** Le nom du texte, tel que l'écran le montre : « Nom », « Titre »… */
  readonly label = input.required<string>();
  readonly value = model.required<LocalizedDraft>();
  readonly readOnly = input(false);
  /** Le français est exigé ; faux pour un texte facultatif (le titre SEO). */
  readonly required = input(true);
  /** Plusieurs lignes : une description. */
  readonly multiline = input(false);

  set(locale: Locale, text: string): void {
    this.value.update((draft) => ({ ...draft, [locale]: text }));
  }
}
