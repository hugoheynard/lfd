import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

export const HOLD_MS = 1_000;

/**
 * **Un bouton qu'on maintient** : un toucher par mégarde ne fait entrer
 * personne (décidé par Hugo le 2027-01-01). Au clavier et aux aides techniques,
 * qui n'ont pas d'appui long, l'activer suffit.
 */
@Component({
  selector: 'app-hold-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      aria-describedby="hold-hint"
      [class.holding]="holding()"
      (pointerdown)="press($event)"
      (pointerup)="letGo()"
      (pointerleave)="letGo()"
      (pointercancel)="letGo()"
      (contextmenu)="$event.preventDefault()"
      (click)="activate($event)"
      data-force
    >
      <span class="fill" aria-hidden="true"></span>
      <span class="label">{{ label() }}</span>
    </button>
    <p id="hold-hint">{{ hint() }}</p>
  `,
  styleUrl: './hold-button.scss',
})
export class HoldButton {
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  /** Maintenu jusqu'au bout. */
  readonly held = output();

  protected readonly holding = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private done = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected press(event: PointerEvent): void {
    if (event.button !== 0 || this.done) {
      return;
    }
    clearTimeout(this.timer);
    this.holding.set(true);
    this.timer = setTimeout(() => this.finish(), HOLD_MS);
  }

  protected letGo(): void {
    clearTimeout(this.timer);
    this.holding.set(false);
  }

  /** Un clic sans pointeur (`detail` à zéro) : Entrée, Espace, ou une aide technique. */
  protected activate({ detail }: MouseEvent): void {
    if (detail === 0) {
      this.finish();
    }
  }

  /** Une seule fois : deux activations compteraient deux personnes. */
  private finish(): void {
    if (!this.done) {
      this.done = true;
      this.letGo();
      this.held.emit();
    }
  }
}
