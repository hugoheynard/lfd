import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PayerMeansToConfirm } from '@lfd/backoffice-contracts';
import { FoldCalloutComponent, FoldDisclosureComponent } from 'fold-ng';

import { PayerCollectionMeansService } from '../../../../fiche-client/facturation/payer-collection-means.service';
import { informationTabParams } from '../../../../fiche-client/informations/information-tabs';

/**
 * **« Moyen à confirmer »** : les clients au compte dont personne n'a dit
 * comment ils règlent. Rien ne s'affiche quand il n'y en a pas ; un échec de
 * lecture se dit, sans quoi le silence se lirait « tout est confirmé ».
 */
@Component({
  selector: 'app-means-to-confirm-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCalloutComponent, FoldDisclosureComponent, RouterLink],
  templateUrl: './means-to-confirm-card.html',
  styleUrl: './means-to-confirm-card.scss',
})
export class MeansToConfirmCard {
  private readonly api = inject(PayerCollectionMeansService);

  readonly entityId = input.required<string>();

  protected readonly payers = signal<readonly PayerMeansToConfirm[]>([]);
  protected readonly failed = signal(false);
  protected readonly billingTab = informationTabParams('billing');

  protected readonly summary = computed(() => {
    const count = this.payers().length;
    return count === 1
      ? '1 client au compte a un moyen à confirmer'
      : `${String(count)} clients au compte ont un moyen à confirmer`;
  });

  constructor() {
    effect(() => void this.load(this.entityId()));
  }

  private async load(entityId: string): Promise<void> {
    try {
      this.payers.set(await this.api.toConfirm(entityId));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
