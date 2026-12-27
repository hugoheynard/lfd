import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';

/** Les délais, en minutes, que ce dialogue sait régler. */
export type DelayKey =
  'lateToleranceMinutes' | 'pickupReminderDelayMinutes' | 'delayWarningDelayMinutes';

/** Charge d'ouverture : un délai, ses mots, sa valeur en vigueur. */
export interface DelayDialogData {
  readonly key: DelayKey;
  readonly title: string;
  /** Depuis quand il se compte : « Minutes après la fin du créneau ». */
  readonly field: string;
  readonly hint: string;
  readonly minutes: number;
}

/** **Un délai d'un retrait en retard** — un seul nombre de minutes, et seule sa clé part. */
@Component({
  selector: 'app-delay-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './delay-dialog.html',
  styleUrl: './delay-dialog.scss',
})
export class DelayDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly service = inject(OrderCutoffSettingsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);

  readonly data = input.required<DelayDialogData>();

  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** `null` quand le champ est vidé : rien ne s'enregistre alors, le serveur exige un entier. */
  protected readonly minutes = linkedSignal<number | null>(() => this.data().minutes);
  protected readonly canSubmit = computed(
    () => this.minutes() !== null && this.minutes() !== this.data().minutes && !this.saving(),
  );

  protected async submit(): Promise<void> {
    const minutes = this.minutes();
    if (minutes === null || !this.canSubmit()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.service.update({ [this.data().key]: minutes });
      this.notify.success('Délai mis à jour.');
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "Le délai n'a pas pu être enregistré."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
