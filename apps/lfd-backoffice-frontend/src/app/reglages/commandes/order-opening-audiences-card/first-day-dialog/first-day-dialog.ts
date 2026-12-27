import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { CustomerAudience, OrderOpeningPatch, OrderOpeningView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { AUDIENCE_TITLES, firstDayEffect } from '../../opening-rule';
import { OrderOpeningService } from '../../order-opening.service';

/** Charge d'ouverture : la clientèle, sa date servie, et le jour à Paris. */
export interface FirstDayDialogData {
  readonly audience: CustomerAudience;
  /** `AAAA-MM-JJ` ; `null` = aucune date. */
  readonly firstDay: string | null;
  readonly today: string;
}

/**
 * **② — le premier jour servi d'une clientèle.** Il borne la JOURNÉE servie,
 * pas le moment où l'on commande : le récapitulatif le dit avant d'enregistrer.
 *
 * Un champ vidé ou incomplet ne s'enregistre pas ; retirer la date est un geste
 * à part, sans quoi une saisie à moitié tapée ouvrirait tous les jours.
 */
@Component({
  selector: 'app-first-day-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './first-day-dialog.html',
  styleUrl: './first-day-dialog.scss',
})
export class FirstDayDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly api = inject(OrderOpeningService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<OrderOpeningView>>(FoldPanelRef);

  readonly data = input.required<FirstDayDialogData>();

  /** La saisie ; `null` = retirer la date, `''` = champ incomplet. */
  protected readonly day = linkedSignal<string | null>(() => this.data().firstDay);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly subtitle = computed(() => AUDIENCE_TITLES[this.data().audience]);
  protected readonly recap = computed(() =>
    this.day() === '' ? null : firstDayEffect(this.data().audience, this.day(), this.data().today),
  );
  protected readonly canSubmit = computed(
    () => !this.saving() && this.day() !== '' && this.day() !== this.data().firstDay,
  );

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const day = this.day();
    const patch: OrderOpeningPatch =
      this.data().audience === 'b2b' ? { firstServiceDayB2b: day } : { firstServiceDayB2c: day };
    this.saving.set(true);
    this.refusal.set(null);
    try {
      await this.api.update(patch);
      const view = await this.api.read();
      this.notify.success(day === null ? 'Date retirée.' : 'Date mise à jour.');
      this.ref.close(view);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "La date n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
