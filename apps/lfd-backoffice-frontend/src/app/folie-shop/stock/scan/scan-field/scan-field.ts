import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldInputComponent } from 'fold-ng';

import { isStrayTyping } from '../data/stray-typing';
import { ScanSignal } from '../data/scan-signal';
import type { ScanVerdict } from '../data/scan-verdict';
import { ScanCamera } from '../scan-camera/scan-camera';

/**
 * **Le champ de scan** de tout écran de comptage (`plan-stock.md`, § 6). Une
 * douchette y tape le code puis « Entrée » ; on peut aussi l'écrire à la main,
 * ou le lire par la caméra. Il garde le focus, et y ramène une frappe partie
 * ailleurs.
 *
 * Il ne sait pas ce qu'est un code : l'écran reçoit `scanned`, et répond par
 * `verdict`, rendu en son, en couleur et en texte.
 */
@Component({
  selector: 'app-scan-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldInputComponent, ScanCamera],
  templateUrl: './scan-field.html',
  styleUrl: './scan-field.scss',
  host: { '(document:keydown)': 'catchStray($event)' },
})
export class ScanField {
  private readonly signals = inject(ScanSignal);
  private readonly input = viewChild.required(FoldInputComponent);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly label = input('Scanner un code');
  readonly hint = input<string>();
  /** Le mot du bouton, pour un écran qui ne compte pas. */
  readonly action = input('Compter');
  /** La réponse à la dernière lecture. */
  readonly verdict = input<ScanVerdict | null>(null);
  readonly scanned = output<string>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly code = signal('');

  constructor() {
    afterNextRender(() => {
      // Au doigt, prendre le focus ouvrirait le clavier de l'écran sur la moitié de la page.
      if (typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) {
        this.focus();
      }
    });
    effect(() => {
      const verdict = this.verdict();
      if (verdict !== null) {
        untracked(() => this.tell(verdict));
      }
    });
  }

  submit(): void {
    const code = this.code().trim();
    this.empty();
    this.focus();
    if (code !== '') {
      this.scanned.emit(code);
    }
  }

  protected catchStray(event: KeyboardEvent): void {
    if (isStrayTyping(event)) {
      this.focus();
    }
  }

  private tell({ tone, message, quiet }: ScanVerdict): void {
    if (tone === 'refused') {
      this.signals.refused(message);
    } else {
      this.signals.accepted(message, quiet);
    }
  }

  /**
   * Vide les trois étages : la saisie, le champ fold et l'`input`. Une
   * douchette tape tout un code avant le rendu suivant : Angular compare alors
   * deux valeurs vides, ne réécrit rien, et le code resterait, collé au suivant.
   */
  private empty(): void {
    this.code.set('');
    this.input().value.set('');
    const field = this.field();
    if (field !== null) {
      field.value = '';
    }
  }

  private focus(): void {
    this.field()?.focus();
  }

  private field(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector('input');
  }
}
