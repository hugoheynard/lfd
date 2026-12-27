import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import type { OrderCutoffView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSelectComponent,
  type FoldPanelDefaults,
} from 'fold-ng';

import { NotifyService } from '../../../../notify.service';
import { OrderCutoffsService } from '../../order-cutoffs.service';
import {
  cutoffSentence,
  GRACE_CHOICES,
  graceEndSentence,
  graceLabel,
} from '../../cutoffs-section/cutoff-format';

/** Charge d'ouverture : la règle générale, sans laquelle il n'y a rien à rattraper. */
export interface GraceDialogData {
  readonly rule: OrderCutoffView;
}

/**
 * **La durée du rattrapage** — le temps après l'heure limite où le client est
 * invité à appeler.
 *
 * Le rattrapage n'ouvre rien en libre-service, et le récapitulatif le dit :
 * « 45 minutes » se lirait sinon comme « 45 minutes de plus pour commander ».
 * L'heure est relue en base juste avant d'écrire, comme dans `CutoffDialog`.
 */
@Component({
  selector: 'app-grace-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldSelectComponent,
  ],
  templateUrl: './grace-dialog.html',
  styleUrl: './grace-dialog.scss',
})
export class GraceDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'sm', surface: 'solid' };

  private readonly api = inject(OrderCutoffsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);

  readonly data = input.required<GraceDialogData>();

  protected readonly graceMinutes = linkedSignal(() => this.data().rule.graceMinutes);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly subtitle = computed(
    () => `Heure limite : ${cutoffSentence(this.data().rule).toLowerCase()}`,
  );

  /** Les paliers, plus la durée en vigueur si elle n'en est pas un : elle doit rester lisible. */
  protected readonly choices = computed(() => {
    const current = this.data().rule.graceMinutes;
    return GRACE_CHOICES.some((choice) => choice.value === current)
      ? GRACE_CHOICES
      : [...GRACE_CHOICES, { value: current, label: graceLabel(current) }].sort(
          (left, right) => left.value - right.value,
        );
  });

  protected readonly recap = computed(() => {
    const rule = { ...this.data().rule, graceMinutes: this.graceMinutes() };
    const from = cutoffSentence(rule).toLowerCase();
    if (rule.graceMinutes === 0) {
      return `Dès ${from}, la commande est refusée net, et aucune dérogation ne peut la laisser passer.`;
    }
    const until = graceEndSentence(rule).toLowerCase();
    return `De ${from} jusqu'à ${until}, la commande est refusée avec une invitation à appeler. Elle ne passe qu'avec une dérogation.`;
  });

  protected readonly canSubmit = computed(() => !this.saving());

  protected onGrace(value: string): void {
    this.graceMinutes.set(Number(value));
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      const { daysBefore, time } = (await this.api.general()) ?? this.data().rule;
      await this.api.define({
        pickupAddressId: null,
        weekday: null,
        daysBefore,
        time,
        graceMinutes: this.graceMinutes(),
      });
      this.notify.success('Rattrapage mis à jour.');
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "Le rattrapage n'a pas pu être enregistré."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
