import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { PointageHoldView } from '@lfd/contracts';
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
import { holdSentence } from '../../pointage-wording';

/**
 * **Le réglage « Le pointage retient la facture »** (plan
 * `plan-pointage-avant-facture.md`, § 28) : allumé, la facture d'un client
 * est retenue tant que ses bons ne sont pas pointés, et seuls les bons
 * soldés à partir de la mise en service (`enabledFrom`) sont tenus de
 * l'être ; éteint, rien n'est retenu. On l'éteint sans déploiement si
 * l'équipe ne suit pas.
 *
 * S'enregistre d'un geste, comme l'interrupteur du réassort : la case cochée
 * part aussitôt, puis le réglage se relit (la mise en service change quand on
 * allume) ; un refus remet la case à l'état servi. Lire demande
 * `b2b_accounting:read`, changer `b2b_accounting:write`.
 */
@Component({
  selector: 'app-pointage-hold-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './pointage-hold-card.html',
})
export class PointageHoldCard {
  private readonly api = inject(AccountingAdjustmentsService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly view = signal<PointageHoldView | null>(null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly canWrite = computed(() => this.permissions.can('b2b_accounting:write'));

  /** Le réglage a changé : ce qu'il retient aussi, l'hôte relit ses verdicts. */
  readonly changed = output<void>();

  /** Par l'identité : un refus remet une valeur neuve, et la case revient à l'état servi. */
  protected readonly shown = linkedSignal<readonly { readonly holds: boolean }[]>(() => [
    { holds: this.view()?.holds ?? false },
  ]);

  protected readonly hint = computed(() => {
    const view = this.view();
    return view === null ? '' : holdSentence(view);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loadError.set(null);
    try {
      this.view.set(await this.api.pointageHold());
    } catch (caught) {
      this.loadError.set(httpErrorMessage(caught, 'Le réglage du pointage est illisible.'));
    }
  }

  protected async set(holds: boolean): Promise<void> {
    if (!this.canWrite() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      await this.api.setPointageHold(holds);
      this.view.set(await this.api.pointageHold());
      this.changed.emit();
    } catch (caught) {
      this.refusal.set(
        httpErrorMessage(caught, 'Le réglage du pointage n’a pas pu être allumé ou éteint.'),
      );
      this.shown.set([{ holds: this.view()?.holds ?? false }]);
    } finally {
      this.busy.set(false);
    }
  }
}
