import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  signal,
} from '@angular/core';
import { FoldInputComponent, FoldTextareaComponent } from 'fold-ng';

import { type Lang, LangSwitch } from '../../shared/lang-switch/lang-switch';
import { LOCALE_NAMES } from '../../shared/lang-switch/locale-names';
import type { TextDraft } from '../data/text-draft';

/**
 * **Un texte public, une langue à la fois** : le français fait foi, l'anglais est
 * facultatif. Le sélecteur porte un point sur la langue où il manque.
 */
@Component({
  selector: 'app-fe-text-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldTextareaComponent, LangSwitch],
  templateUrl: './text-fields.html',
  styleUrl: './text-fields.scss',
})
export class TextFields {
  readonly label = input.required<string>();
  readonly value = model.required<TextDraft>();
  readonly required = input(false, { transform: booleanAttribute });
  readonly multiline = input(false, { transform: booleanAttribute });
  readonly readOnly = input(false);

  protected readonly langs: readonly Lang[] = ['fr', 'en'];
  protected readonly lang = signal<keyof TextDraft>('fr');

  /** Un texte facultatif laissé vide partout n'est pas mal traduit : il n'y en a pas. */
  protected readonly missing = computed<readonly (keyof TextDraft)[]>(() => {
    const { fr, en } = this.value();
    const [noFrench, noEnglish] = [fr.trim() === '', en.trim() === ''];
    if (noFrench) {
      return this.required() || !noEnglish ? ['fr'] : [];
    }
    return noEnglish ? ['en'] : [];
  });
  protected readonly hint = computed(() => {
    switch (this.missing()[0]) {
      case 'fr':
        return 'Le français manque.';
      case 'en':
        return 'L’anglais manque : le français s’affichera à sa place.';
      default:
        return undefined;
    }
  });
  protected readonly fieldLabel = computed(() => `${this.label()} (${LOCALE_NAMES[this.lang()]})`);
  protected readonly needed = computed(() => this.required() && this.lang() === 'fr');

  protected look(lang: Lang): void {
    this.lang.set(lang === 'en' ? 'en' : 'fr');
  }

  set(text: string): void {
    this.value.update((draft) => ({ ...draft, [this.lang()]: text }));
  }
}
