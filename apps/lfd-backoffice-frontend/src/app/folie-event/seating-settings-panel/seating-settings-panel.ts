import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { SeatingPlanSettingsPayload, SeatingPlanView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldNumberInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { SeatingApi } from '../data/seating-api';

export interface SeatingSettingsPanelData {
  readonly plan: SeatingPlanView;
  readonly canWrite: boolean;
}

interface SettingsDraft extends Omit<SeatingPlanSettingsPayload, 'guestDeadlineHours'> {
  readonly guestDeadlineHours: number | null;
}

/**
 * **Les réglages du plan** : les tarifs à table, le repas, la date limite. Un
 * refus reste dans le panneau, la saisie avec. Ferme sur `true` une fois
 * enregistré.
 */
@Component({
  selector: 'app-fe-seating-settings-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldNumberInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './seating-settings-panel.html',
  styleUrl: './seating-settings-panel.scss',
})
export class SeatingSettingsPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SeatingApi);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new Gesture();

  readonly data = input.required<SeatingSettingsPanelData>();
  readonly draft = linkedSignal<SettingsDraft>(() => {
    const { seatedCategoryIds, servesMeal, guestDeadlineHours } = this.data().plan;
    return { seatedCategoryIds, servesMeal, guestDeadlineHours };
  });

  private readonly payload = computed<SeatingPlanSettingsPayload | null>(() => {
    const { guestDeadlineHours, ...rest } = this.draft();
    return guestDeadlineHours === null ? null : { ...rest, guestDeadlineHours };
  });
  /** Un tarif décoché : ses convives assis perdent leur place, on le dit avant. */
  protected readonly unseats = computed(() => {
    const { plan } = this.data();
    const kept = this.draft().seatedCategoryIds;
    return plan.bookings
      .flatMap(({ guests }) => guests)
      .filter(({ seat, categoryId }) => seat !== null && !kept.includes(categoryId)).length;
  });
  readonly canSubmit = computed(() => {
    const { seatedCategoryIds, servesMeal, guestDeadlineHours } = this.data().plan;
    const payload = this.payload();
    return (
      this.data().canWrite &&
      !this.gesture.busy() &&
      payload !== null &&
      (payload.servesMeal !== servesMeal ||
        payload.guestDeadlineHours !== guestDeadlineHours ||
        !sameSet(payload.seatedCategoryIds, seatedCategoryIds))
    );
  });

  set(change: Partial<SettingsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  toggle(id: string, checked: boolean): void {
    const others = this.draft().seatedCategoryIds.filter((held) => held !== id);
    this.set({ seatedCategoryIds: checked ? [...others, id] : others });
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const payload = this.payload();
    if (!this.canSubmit() || payload === null) {
      return;
    }
    const done = await this.gesture.run('Les réglages n’ont pas pu être enregistrés.', () =>
      this.api.configure(this.data().plan.subject, payload),
    );
    if (done) {
      this.notify.success('Réglages enregistrés.');
      this.ref.close(true);
    }
  }
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}
