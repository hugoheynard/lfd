import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldIconComponent } from 'fold-ng';

import { ChoiceBar } from '../choice-bar/choice-bar';
import { LANGUAGES, PhonePreferences, THEMES } from '../device/phone-preferences';
import { Words } from '../words/words';

/**
 * **Le menu de la porte** : le thème et la langue du téléphone, et ce que l'écran
 * y glisse. Un `<dialog>` du navigateur : il retient le focus et se ferme à Échap.
 */
@Component({
  selector: 'app-door-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoiceBar, FoldButtonComponent, FoldIconComponent],
  templateUrl: './door-menu.html',
  styleUrl: './door-menu.scss',
})
export class DoorMenu {
  protected readonly t = inject(Words).t;
  protected readonly preferences = inject(PhonePreferences);
  private readonly sheet = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');

  /** Ouvert, l'écran dessous ne lit plus de billet. */
  readonly opened = signal(false);

  protected readonly themes = computed(() =>
    THEMES.map((value) => ({ value, label: this.t().menu.themes[value] })),
  );
  protected readonly languages = computed(() =>
    LANGUAGES.map((value) => ({ value, label: this.t().menu.languages[value] })),
  );

  open(): void {
    this.sheet().nativeElement.showModal();
    this.opened.set(true);
  }

  close(): void {
    this.sheet().nativeElement.close();
  }

  /** Toucher à côté ferme : seul le fond vise le `<dialog>` lui-même. */
  protected closeOutside(event: MouseEvent): void {
    if (event.target === this.sheet().nativeElement) {
      this.close();
    }
  }
}
