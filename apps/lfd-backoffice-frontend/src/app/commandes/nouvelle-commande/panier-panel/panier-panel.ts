import { ChangeDetectionStrategy, Component, inject, input, type Signal } from '@angular/core';
import { FoldPanelHeaderComponent, FoldPanelRef, type FoldPanelDefaults } from 'fold-ng';
import type {
  BudgetCommitmentRequirementsView,
  CustomerAudience,
  DeliveryAddressView,
  DeliveryAvailabilityView,
  DeliveryZoneView,
  PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView } from '@lfd/backoffice-contracts';

import type { CartStore } from '../cart.store';
import type { DraftStore } from '../draft.store';
import type { OrderEntryBuyer } from '../order-entry-customer';
import { PanierCommande, type OrderDraft } from '../panier-commande/panier-commande';

/** Ce que la page confie au tiroir — les mêmes entrées que la colonne de droite. */
export interface PanierPanelData {
  readonly cart: CartStore;
  readonly draft: DraftStore;
  readonly companyName: string;
  readonly buyers: readonly OrderEntryBuyer[];
  readonly pickups: readonly PickupAddressView[];
  readonly addresses: readonly DeliveryAddressView[];
  readonly zones: readonly DeliveryZoneView[];
  readonly deliveryAvailability: DeliveryAvailabilityView;
  readonly audience: CustomerAudience;
  /** Le point préféré du client, pour la présélection du retrait. */
  readonly preferredPickupId: string | null;
  readonly settlesOnAccount: boolean;
  /** La case « au carnet » — absente au comptoir. */
  readonly canKeepAddress: boolean;
  /** Le point du comptoir quand le « Retrait immédiat » est proposé (lot L6). */
  readonly counterPlaceId: string | null;
  /** Ce que la vitrine ne couvre pas, au retrait immédiat. */
  readonly shelfIssue: Signal<string | null>;
  /** Le stock de la vitrine n'a pas pu être lu : dit, sans retenir la validation. */
  readonly shelfUnread: Signal<boolean>;
  readonly retryShelf: () => void;
  readonly retryEstimate: () => void;
  /** Le nom du point de départ, dont la livraison sur stock prend la vitrine. */
  readonly shelfSourceLabel: Signal<string | null>;
  /** L'estimation du serveur (lot P2), qui vit pendant que le tiroir est ouvert. */
  readonly estimate: Signal<AdminOrderEstimateView | null>;
  /** L'estimation répond-elle à la saisie courante ? (plan total vu, T3). */
  readonly estimateReady: Signal<boolean>;
  /** Le « Lien de règlement » est-il proposé ? Faux au comptoir (E4). */
  readonly linkOffered: boolean;
  /** Un organisme public : au compte, facture Chorus. */
  readonly payerIsPublic: boolean;
  /** Un de nos restaurants : commande interne, sans facturation. */
  readonly payerIsInHouse: boolean;
  /** Ce que le payeur public exige de son engagement — `null` tant que non lu. */
  readonly commitmentRequirements: Signal<BudgetCommitmentRequirementsView | null>;
  readonly commitmentRequirementsFailed: Signal<boolean>;
  /** La société donne une référence de commande : le champ paraît. */
  readonly externalOrderNumberAccepted: Signal<boolean>;
  /** Le brouillon s'enregistre-t-il ? Le bouton du tiroir le dit. */
  readonly savingDraft: Signal<boolean>;
  /** Enregistre le brouillon, le tiroir restant ouvert. */
  readonly saveDraft: () => void;
}

/**
 * Le panier **en tiroir**, pour les écrans étroits.
 *
 * En mobile, trois colonnes n'en font qu'une, et le panier poussait les sources
 * hors de l'écran : on saisissait à l'aveugle. Il se replie donc derrière une
 * barre qui dit ce qu'il contient, et s'ouvre en **bottom sheet** (`side: 'auto'`
 * s'en charge : tiroir latéral sur large, feuille par le bas sur étroit).
 *
 * **Non modal** : la page continue de défiler derrière, et un clic dehors ne
 * ferme pas — on ajoute un article, on rouvre, on continue. Ce qui a été réglé
 * survit à la fermeture parce que rien n'est gardé ici : le panier et le
 * brouillon sont des **stores** de la page, et ce panneau n'en est qu'une vue.
 *
 * Il ne passe pas la commande : il **ferme en rendant** le brouillon, et c'est la
 * page qui poste. Le tiroir disparaît alors sous le doigt qui vient de valider,
 * ce qui est exactement ce qu'on veut voir arriver.
 */
@Component({
  selector: 'app-panier-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelHeaderComponent, PanierCommande],
  templateUrl: './panier-panel.html',
  styleUrl: './panier-panel.scss',
})
export class PanierPanel {
  static readonly foldPanel: FoldPanelDefaults = {
    modal: false,
    surface: 'solid',
    // `auto` = tiroir latéral sur large, **feuille par le bas** sur étroit.
    side: 'auto',
  };

  readonly data = input.required<PanierPanelData>();

  private readonly ref = inject(FoldPanelRef<OrderDraft>);

  protected close(): void {
    this.ref.close();
  }

  protected onPlace(draft: OrderDraft): void {
    this.ref.close(draft);
  }
}
