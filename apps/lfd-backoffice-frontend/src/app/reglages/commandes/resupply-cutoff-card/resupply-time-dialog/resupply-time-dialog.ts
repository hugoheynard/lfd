import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { clockTimeSchema } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffSettingsService } from '../../order-cutoff-settings.service';

/** Charge d'ouverture : l'heure en vigueur. */
export interface ResupplyTimeDialogData {
  readonly time: string;
}

/** **L'heure limite du réassort « Pour demain »** — la veille, à l'heure choisie. */
@Component({
  selector: 'app-resupply-time-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './resupply-time-dialog.html',
  styleUrl: './resupply-time-dialog.scss',
})
export class ResupplyTimeDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly service = inject(OrderCutoffSettingsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);

  readonly data = input.required<ResupplyTimeDialogData>();

  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly time = linkedSignal(() => this.data().time);
  protected readonly timeIsValid = computed(() => clockTimeSchema.safeParse(this.time()).success);
  protected readonly canSubmit = computed(
    () => this.timeIsValid() && this.time() !== this.data().time && !this.saving(),
  );

  protected onTime(event: Event): void {
    this.time.set((event.target as HTMLInputElement).value);
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.service.update({ resupplyCutoffTime: this.time() });
      this.notify.success('Heure du réassort mise à jour.');
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "L'heure n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
