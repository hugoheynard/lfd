import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { parisDay } from '../manual-invoice-format';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

/** L'activité qui reçoit la version. */
export interface ActivityAccountPanelData {
  readonly activityId: string;
  readonly activityName: string;
}

/**
 * **Ajouter une version de compte** à une activité (`plan-facture-libre.md`,
 * § 2.8, § 2.12 septies) : le compte de produit d'un taux, en vigueur à
 * partir d'un jour. Une version ne se modifie pas et ne s'antidate pas — un
 * mois déjà exporté changerait : la date est au plus tôt aujourd'hui (heure
 * de Paris), et le refus du serveur s'affiche tel quel.
 */
@Component({
  selector: 'app-activity-account-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './activity-account-panel.html',
  styleUrl: './activity-account-panel.scss',
})
export class ActivityAccountPanel {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  readonly data = input<ActivityAccountPanelData | undefined>(undefined);

  protected readonly today = parisDay(new Date());
  protected readonly ratePercent = signal<number | null>(null);
  protected readonly account = signal('');
  protected readonly effectiveFrom = signal(this.today);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly canSave = computed(
    () =>
      this.ratePercent() !== null &&
      this.account().trim() !== '' &&
      this.effectiveFrom() !== '' &&
      !this.saving(),
  );

  protected async save(): Promise<void> {
    const data = this.data();
    const ratePercent = this.ratePercent();
    if (data === undefined || ratePercent === null || !this.canSave()) {
      return;
    }
    const payload = {
      ratePercent,
      account: this.account().trim(),
      effectiveFrom: this.effectiveFrom(),
    };
    const subject = `${data.activityId}:${JSON.stringify(payload)}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.addAccount(data.activityId, payload, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success(`Compte ${payload.account} ajouté à « ${data.activityName} ».`);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "La version n'a pas pu être ajoutée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close(false);
  }
}
