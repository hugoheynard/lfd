import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import type {
  DeliveryAvailabilityView,
  DeliveryContact,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';
import { FoldPanelHeaderComponent, FoldPanelRef, type FoldPanelDefaults } from 'fold-ng';

import type { CartStore } from '../../commandes/nouvelle-commande/cart.store';
import type { DraftStore } from '../../commandes/nouvelle-commande/draft.store';
import { EventSupplyContact } from '../event-supply-contact/event-supply-contact';
import { ParticularCart } from '../particular-cart/particular-cart';
import type { ParticularOfferDraft } from '../particular-offer-draft';
import type { ParticularSettlementDraft } from '../particular-settlement-draft';

/** Ce que la page confie au tiroir : les entrées mêmes de la colonne de droite. */
export interface ParticularCartPanelData {
  readonly personName: string;
  readonly cart: CartStore;
  readonly route: DraftStore;
  readonly pickups: readonly PickupAddressView[];
  readonly zones: readonly DeliveryZoneView[] | null;
  readonly deliveryAvailability: Signal<
    Pick<DeliveryAvailabilityView, 'openToB2b' | 'openToB2c' | 'openToB2cStaff' | 'windowMode'>
  >;
  readonly deliveryClosedReason: Signal<string | null>;
  readonly canDeliver: Signal<boolean>;
  readonly proposesSlot: boolean;
  readonly offer: Signal<ParticularOfferDraft | null>;
  readonly settlement: ParticularSettlementDraft;
  readonly estimate: Signal<AdminOrderEstimateView | null>;
  readonly estimateReady: Signal<boolean>;
  readonly timeHint: Signal<string | null>;
  readonly pageBlockers: Signal<readonly string[]>;
  /** Qui reçoit la livraison d'un événement ; `null` hors d'un bon. */
  readonly contact: WritableSignal<DeliveryContact> | null;
  readonly retryEstimate: () => void;
}

/**
 * Le panier d'un particulier **en tiroir**, sur un petit écran — la feuille par le
 * bas de la saisie pro (`PanierPanel`). Rien n'est gardé ici : ce qui est réglé vit
 * dans la page et survit à la fermeture. Il ne passe pas la commande : il ferme en
 * rendant `true`, et la page enchaîne.
 */
@Component({
  selector: 'app-particular-cart-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EventSupplyContact, FoldPanelHeaderComponent, ParticularCart],
  templateUrl: './particular-cart-panel.html',
  styleUrl: './particular-cart-panel.scss',
})
export class ParticularCartPanel {
  static readonly foldPanel: FoldPanelDefaults = { modal: false, surface: 'solid', side: 'bottom' };

  readonly data = input.required<ParticularCartPanelData>();

  private readonly ref = inject(FoldPanelRef<true>);

  protected close(): void {
    this.ref.close();
  }

  protected onPlace(): void {
    this.ref.close(true);
  }
}
