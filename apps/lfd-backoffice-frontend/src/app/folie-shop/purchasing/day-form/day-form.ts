import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FoldButtonComponent, FoldDateComponent, FoldInlineConfirmComponent } from 'fold-ng';

/**
 * **Un jour et son geste** : constater un départ, une arrivée, ou corriger une
 * date prévue. Avec `confirmMessage`, le geste se confirme avant de partir.
 * Le jour déjà écrit ne se renvoie pas. Aucun appel : l'hôte l'envoie.
 */
@Component({
  selector: 'app-day-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDateComponent, FoldInlineConfirmComponent],
  templateUrl: './day-form.html',
  styleUrl: './day-form.scss',
})
export class DayForm {
  readonly label = input.required<string>();
  readonly action = input.required<string>();
  /** Le jour déjà écrit (`AAAA-MM-JJ`) ; `null` : pas encore connu. */
  readonly saved = input.required<string | null>();
  readonly hint = input<string>();
  readonly max = input<string>();
  readonly confirmMessage = input<string | null>(null);
  readonly busy = input(false);
  readonly submitted = output<string>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly day = linkedSignal(() => this.saved() ?? '');
  protected readonly asking = signal(false);
  readonly canSend = computed(
    () => this.day() !== '' && this.day() !== this.saved() && !this.busy(),
  );

  /** La touche Entrée passe par la confirmation, comme le bouton. */
  ask(): void {
    if (this.confirmMessage() === null) {
      this.send();
    } else if (this.canSend()) {
      this.asking.set(true);
    }
  }

  send(): void {
    if (this.canSend()) {
      this.submitted.emit(this.day());
    }
  }
}
