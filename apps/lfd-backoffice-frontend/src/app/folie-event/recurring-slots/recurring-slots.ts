import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldDisclosureComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldTimeComponent,
} from 'fold-ng';

import { endHint } from '../data/end-time';
import { WEEKDAYS, weekdaysLabel } from '../data/labels';
import { NEW_SLOT, type SlotDraft } from '../data/recurring-draft';
import { EMPTY_TEXT } from '../data/text-draft';
import { PosterField } from '../poster-field/poster-field';
import { TextFields } from '../text-fields/text-fields';

interface Option {
  readonly value: string;
  readonly label: string;
}

/**
 * **Les créneaux d'un événement récurrent** : pour chacun, ses jours, son heure, sa jauge et
 * ses thèmes. Un même cours à deux heures est un récurrent à deux créneaux, pas deux récurrents.
 */
@Component({
  selector: 'app-fe-recurring-slots',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldDisclosureComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
    FoldTimeComponent,
    PosterField,
    TextFields,
  ],
  templateUrl: './recurring-slots.html',
  styleUrl: './recurring-slots.scss',
})
export class RecurringSlots {
  protected readonly endHint = endHint;
  readonly slots = model.required<readonly SlotDraft[]>();
  readonly themes = input.required<readonly Option[]>();

  protected readonly weekdays = WEEKDAYS;

  protected titleOf({ title, weekdays, startTime }: SlotDraft): string {
    const when =
      weekdays.length === 0 ? 'Choisissez les jours' : `${weekdaysLabel(weekdays)} ${startTime}`;
    const name = title.fr.trim();
    return name === '' ? when : `${name} · ${when}`;
  }

  /** Ce que ses dates montrent, sans ouvrir le volet. */
  protected lookOf({ posterUrl, text }: SlotDraft): string {
    const own = [
      ...(text.fr.trim() === '' ? [] : ['son texte']),
      ...(posterUrl === null ? [] : ['son affiche']),
    ];
    return own.length === 0 ? 'ceux de l’événement récurrent' : own.join(' et ');
  }

  /**
   * Il reprend l'heure, la durée et les places du dernier ; pas ce que le public lit, qu'on
   * oublierait de changer.
   */
  add(): void {
    const last = this.slots().at(-1) ?? NEW_SLOT;
    this.slots.update((slots) => [
      ...slots,
      {
        ...last,
        id: null,
        weekdays: [],
        title: EMPTY_TEXT,
        text: EMPTY_TEXT,
        posterUrl: null,
        themeIds: [],
      },
    ]);
  }

  set(index: number, change: Partial<SlotDraft>): void {
    this.slots.update((slots) =>
      slots.map((slot, i) => (i === index ? { ...slot, ...change } : slot)),
    );
  }

  remove(index: number): void {
    this.slots.update((slots) => slots.filter((_, i) => i !== index));
  }

  toggle(index: number, day: number, held: boolean): void {
    const weekdays = this.slots()[index]?.weekdays ?? [];
    const next = held ? [...weekdays, day] : weekdays.filter((other) => other !== day);
    this.set(index, { weekdays: next.sort((a, b) => a - b) });
  }

  addTheme(index: number, themeId: string): void {
    this.set(index, { themeIds: [...(this.slots()[index]?.themeIds ?? []), themeId] });
  }

  setTheme(index: number, rank: number, themeId: string): void {
    const themeIds = this.slots()[index]?.themeIds ?? [];
    this.set(index, { themeIds: themeIds.map((id, i) => (i === rank ? themeId : id)) });
  }

  removeTheme(index: number, rank: number): void {
    const themeIds = this.slots()[index]?.themeIds ?? [];
    this.set(index, { themeIds: themeIds.filter((_, i) => i !== rank) });
  }
}
