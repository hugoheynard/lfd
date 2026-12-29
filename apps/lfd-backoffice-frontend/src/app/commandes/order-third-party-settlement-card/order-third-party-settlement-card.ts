import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { AdminOrderView } from '@lfd/contracts';
import { SectionTitle } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInputComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterParticularsService } from '../../comptoir/counter-particulars.service';
import { GestureIntents } from '../../shared/gesture-intents';

/** Ce que la carte lit de la fiche. */
export type ThirdPartySettlementOrder = Pick<AdminOrderView, 'id' | 'settledOutside'>;

/** Le règlement par une application tierce, tel que la fiche l'affiche. */
interface ThirdPartySettlement {
  readonly appName: string;
  readonly orderReference: string | null;
}

const RECORD_INTENT = 'third-party-reference';

/**
 * **Réglée par une application tierce** sur la fiche commande
 * (`commande-particulier-reglee-en-boutique.md`, § 8.2 et § 8.7) : le nom de
 * l'application, sa référence — ou son absence, signalée — et le geste qui la
 * note, une seule fois. L'application tient la relation : la fiche le dit, et
 * aucun e-mail ne part chez nous.
 *
 * La référence se note sous le droit de la saisie (`b2b_place_order:write`) ;
 * le serveur refuse une référence déjà notée ou mal formée, avec sa phrase.
 */
@Component({
  selector: 'app-order-third-party-settlement-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SectionTitle,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInputComponent,
  ],
  templateUrl: './order-third-party-settlement-card.html',
  styleUrl: './order-third-party-settlement-card.scss',
})
export class OrderThirdPartySettlementCard {
  readonly order = input.required<ThirdPartySettlementOrder>();
  /** La référence est notée : au parent de relire la fiche. */
  readonly recorded = output<void>();

  private readonly api = inject(CounterParticularsService);
  private readonly permissions = inject(PermissionsStore);
  private readonly intents = new GestureIntents();

  /** Le règlement par une application, `null` pour tout autre mode. */
  protected readonly settlement = computed<ThirdPartySettlement | null>(() => {
    const outside = this.order().settledOutside ?? null;
    if (outside === null) {
      return null;
    }
    switch (outside.venue) {
      case 'shop_till':
      case 'shop_till_prepaid':
      case 'billed_outside':
        return null;
      case 'third_party_app':
        return { appName: outside.appName, orderReference: outside.orderReference };
    }
  });

  protected readonly canRecord = computed(
    () =>
      this.settlement()?.orderReference === null && this.permissions.can('b2b_place_order:write'),
  );

  protected readonly draft = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async record(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.recordThirdPartyReference(
        this.order().id,
        this.draft().trim(),
        this.intents.keyFor(RECORD_INTENT),
      );
      this.intents.done(RECORD_INTENT);
      this.draft.set('');
      this.recorded.emit();
    } catch (error: unknown) {
      this.error.set(httpErrorMessage(error, 'La référence n’a pas été notée. Réessayez.'));
    } finally {
      this.saving.set(false);
    }
  }
}
