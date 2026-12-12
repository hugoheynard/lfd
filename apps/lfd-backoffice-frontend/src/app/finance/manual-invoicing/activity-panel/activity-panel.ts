import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';
import { ManualInvoicingReferencesService } from '../manual-invoicing-references.service';

/**
 * **Ouvrir une activité** (`plan-facture-libre.md`, § 2.8) : un nom, unique.
 * Elle naît sans compte ; ses comptes de produit s'ajoutent ensuite, taux
 * par taux, en versions datées.
 */
@Component({
  selector: 'app-activity-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './activity-panel.html',
  styleUrl: './activity-panel.scss',
})
export class ActivityPanel {
  private readonly api = inject(ManualInvoicingReferencesService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  protected readonly name = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly canSave = computed(() => this.name().trim() !== '' && !this.saving());

  protected async save(): Promise<void> {
    const name = this.name().trim();
    if (!this.canSave()) {
      return;
    }
    const subject = `activity:${name}`;
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.createActivity({ name }, this.intents.keyFor(subject));
      this.intents.done(subject);
      this.notify.success(`Activité « ${name} » ouverte.`);
      this.ref.close(true);
    } catch (caught) {
      this.error.set(httpErrorMessage(caught, "L'activité n'a pas pu être ouverte."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close(false);
  }
}
