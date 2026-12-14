import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { AdjustmentFourEyesView } from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';

/** L'effet du réglage, dit sous la case. */
export function fourEyesSentence(enabled: boolean): string {
  return enabled
    ? 'Une correction d’argent attend une autre personne.'
    : 'Une correction d’argent s’applique tout de suite ; le pointage la relit avant la facture.';
}

/**
 * **Le réglage « Validation à quatre yeux »** (`le-pointage-et-les-rattrapages.md`,
 * décidé par Hugo le 2026-12-14), sur le modèle de « Le pointage retient la
 * facture » : la case part aussitôt, puis le réglage se relit ; un refus
 * remet la case à l'état servi et se dit tel quel — le 409 « les deux
 * s'éteindraient ensemble » nomme la sortie. Lire demande
 * `b2b_accounting:read`, changer `b2b_accounting:write`.
 */
@Component({
  selector: 'app-four-eyes-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './four-eyes-card.html',
})
export class FourEyesCard {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly view = signal<AdjustmentFourEyesView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));

  /** Par l'identité : un refus remet une valeur neuve, et la case revient à l'état servi. */
  protected readonly shown = linkedSignal<readonly { readonly enabled: boolean }[]>(() => [
    { enabled: this.view()?.enabled ?? true },
  ]);

  protected readonly hint = computed(() => {
    const view = this.view();
    return view === null ? '' : fourEyesSentence(view.enabled);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.view.set(await this.api.adjustmentFourEyes());
    } catch (caught) {
      this.loadError.set(
        httpErrorMessage(caught, 'Le réglage de la validation à quatre yeux est illisible.'),
      );
    }
  }

  protected async set(enabled: boolean): Promise<void> {
    if (!this.canWrite() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await this.api.setAdjustmentFourEyes(enabled);
      this.view.set(await this.api.adjustmentFourEyes());
    } catch (caught) {
      this.refusal.set(
        httpErrorMessage(caught, 'La validation à quatre yeux n’a pas pu être allumée ou éteinte.'),
      );
      this.shown.set([{ enabled: this.view()?.enabled ?? true }]);
    } finally {
      this.busy.set(false);
    }
  }
}
