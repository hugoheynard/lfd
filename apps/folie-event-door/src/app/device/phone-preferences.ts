import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';

export const LANGUAGES = ['fr', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const THEMES = ['auto', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

const LANGUAGE_KEY = 'folie-event-door.language';
const THEME_KEY = 'folie-event-door.theme';
/** Le thème clair de fold ; sans attribut, le sombre. */
const FOLD_LIGHT = 'lumen';
/** La barre du téléphone prend le fond de la page : `--door-bg` des deux thèmes. */
const BAR = { light: '#f4f4f6', dark: '#0a0a0b' } as const;

/**
 * **La langue et le thème de ce téléphone.** Ils appartiennent à qui le tient,
 * pas à la soirée : « Rendre le téléphone » les garde, et rien n'en part.
 */
@Injectable({ providedIn: 'root' })
export class PhonePreferences {
  private readonly document = inject(DOCUMENT);
  private readonly systemLight = signal(false);

  readonly language = signal<Language>(read(LANGUAGE_KEY, LANGUAGES) ?? 'fr');
  readonly theme = signal<Theme>(read(THEME_KEY, THEMES) ?? 'auto');
  readonly light = computed(() =>
    this.theme() === 'auto' ? this.systemLight() : this.theme() === 'light',
  );

  constructor() {
    const system = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: light)');
    this.systemLight.set(system?.matches ?? false);
    system?.addEventListener('change', ({ matches }) => this.systemLight.set(matches));
    effect(() => {
      this.document.documentElement.lang = this.language();
    });
    effect(() => this.paint(this.light()));
  }

  speak(language: Language): void {
    this.language.set(language);
    keep(LANGUAGE_KEY, language);
  }

  show(theme: Theme): void {
    this.theme.set(theme);
    keep(THEME_KEY, theme);
  }

  private paint(light: boolean): void {
    const root = this.document.documentElement;
    if (light) {
      root.dataset['theme'] = FOLD_LIGHT;
    } else {
      delete root.dataset['theme'];
    }
    this.document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', light ? BAR.light : BAR.dark);
  }
}

/** Ce qui est relu n'est cru que s'il est connu ; un stockage refusé vaut « rien choisi ». */
function read<T extends string>(key: string, known: readonly T[]): T | null {
  try {
    const kept = localStorage.getItem(key);
    return known.find((value) => value === kept) ?? null;
  } catch {
    return null;
  }
}

function keep(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Le choix vaut pour cette ouverture : la porte marche sans lui.
  }
}
