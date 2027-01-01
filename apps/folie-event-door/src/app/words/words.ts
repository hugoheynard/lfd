import { computed, inject, Injectable } from '@angular/core';
import type { FolieEventPublicText } from '@lfd/folie-event-contracts';

import { type Language, PhonePreferences } from '../device/phone-preferences';
import { EN } from './en';
import { type Dictionary, FR } from './fr';

const DICTIONARIES: Readonly<Record<Language, Dictionary>> = { fr: FR, en: EN };
/** L'heure s'écrit sur 24 heures dans les deux langues. */
const LOCALES: Readonly<Record<Language, string>> = { fr: 'fr-FR', en: 'en-GB' };
const TIME_ZONE = 'Europe/Paris';

/**
 * **Ce que les écrans disent**, dans la langue du téléphone. Les deux langues
 * partent avec l'application : on en change sans réseau et sans recharger.
 */
@Injectable({ providedIn: 'root' })
export class Words {
  private readonly language = inject(PhonePreferences).language;
  readonly t = computed(() => DICTIONARIES[this.language()]);

  private readonly clock = computed(
    () =>
      new Intl.DateTimeFormat(LOCALES[this.language()], {
        timeZone: TIME_ZONE,
        hour: '2-digit',
        minute: '2-digit',
      }),
  );
  private readonly calendar = computed(
    () =>
      new Intl.DateTimeFormat(LOCALES[this.language()], {
        timeZone: TIME_ZONE,
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }),
  );
  private readonly percentage = computed(
    () => new Intl.NumberFormat(LOCALES[this.language()], { style: 'percent' }),
  );

  /** « 23:12 », à l'heure du lieu. */
  time(at: string | number | Date): string {
    return this.clock().format(new Date(at));
  }

  /** « Sam. 16 janv. ». */
  day(at: string): string {
    const day = this.calendar().format(new Date(at));
    return day.charAt(0).toUpperCase() + day.slice(1);
  }

  /** « 46 % », d'une part de 1. */
  percent(part: number): string {
    return this.percentage().format(part);
  }

  /** Un texte de l'équipe, dans cette langue ; écrit dans une autre, il se montre quand même. */
  of(text: FolieEventPublicText): string {
    return (
      text[this.language()] ??
      text.fr ??
      Object.values(text).find((value) => typeof value === 'string') ??
      ''
    );
  }
}
