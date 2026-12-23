import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { RecordSeatingCelebrationPayload, SeatingSubjectRef } from '@lfd/backoffice-contracts';
import { type CelebratingBooking, CelebrationForm } from '@lfd/seating-ui';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInlineConfirmComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { Gesture } from '../data/gesture';
import { SeatingApi } from '../data/seating-api';

export interface SeatingCelebrationPanelData {
  readonly subject: SeatingSubjectRef;
  readonly bookings: readonly CelebratingBooking[];
  /** `null` : le panneau demande d'abord quelle réservation. */
  readonly bookingRef: string | null;
}

/**
 * **Ce qu'une réservation fête**, saisi ou effacé par l'équipe. Ferme sur ce qui a
 * été fait, à annoncer par la page.
 */
@Component({
  selector: 'app-fe-seating-celebration-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CelebrationForm,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInlineConfirmComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './seating-celebration-panel.html',
  styleUrl: './seating-celebration-panel.scss',
})
export class SeatingCelebrationPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeatingApi);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<SeatingCelebrationPanelData>();
  readonly chosen = linkedSignal(() => this.data().bookingRef);
  protected readonly booking = computed(
    () => this.data().bookings.find(({ ref }) => ref === this.chosen()) ?? null,
  );
  /** Une réservation qui fête déjà quelque chose le dit : la choisir la modifie. */
  protected readonly choices = computed(() =>
    this.data().bookings.map(({ ref, name, celebration }) => ({
      value: ref,
      label: celebration === null ? name : `${name} (déjà signalée)`,
    })),
  );
  protected readonly ready = signal(false);
  readonly canSubmit = computed(() => this.ready() && !this.gesture.busy());

  protected close(): void {
    this.ref.close();
  }

  async record(payload: RecordSeatingCelebrationPayload): Promise<void> {
    await this.play('Célébration enregistrée.', (bookingRef) =>
      this.api.recordCelebration(this.data().subject, bookingRef, payload),
    );
  }

  async erase(): Promise<void> {
    await this.play('Célébration effacée.', (bookingRef) =>
      this.api.eraseCelebration(this.data().subject, bookingRef),
    );
  }

  private async play(success: string, send: (bookingRef: string) => Promise<void>): Promise<void> {
    const bookingRef = this.chosen();
    if (
      bookingRef !== null &&
      (await this.gesture.run('Le geste n’a pas abouti : réessayez.', () => send(bookingRef)))
    ) {
      this.ref.close(success);
    }
  }
}
