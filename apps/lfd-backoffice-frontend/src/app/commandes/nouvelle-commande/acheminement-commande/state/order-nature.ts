import { computed } from '@angular/core';
import type { FoldViewToggleOption } from 'fold-ng';
import { deliveryOpenTo } from '@lfd/contracts';
import { entryKindOf } from '../../immediate-pickup';
import type { AcheminementInputs } from './acheminement-inputs';

/** La valeur du choix « Commande sur stock » : jamais un mode d'acheminement. */
export const SHELF_ENTRY = 'shelf';

/**
 * **La nature de la commande** : programmée, retrait immédiat au comptoir, ou prise
 * sur le stock d'une vitrine — et, dans chaque cas, retrait ou livraison.
 */
export class OrderNature {
  constructor(
    private readonly inputs: Pick<
      AcheminementInputs,
      | 'draft'
      | 'audience'
      | 'counterPlaceId'
      | 'shelfOffered'
      | 'closedReason'
      | 'deliveryAvailability'
    >,
  ) {}

  readonly method = computed(() => this.inputs.draft().method());

  readonly isCourier = computed(() => this.method() === 'delivery');

  /** Le raccourci du comptoir est-il choisi ? Jamais sans point du comptoir. */
  readonly immediate = computed(
    () => this.inputs.counterPlaceId() !== null && this.inputs.draft().entry() === 'immediate',
  );

  /**
   * **« Commande sur stock »** (décidé par Hugo le 2026-12-13) : le commercial prend
   * aujourd'hui sur une vitrine, en **retrait** — celle du point où le client passera —
   * ou en **livraison** — celle du point de départ des tournées, que le serveur fige.
   */
  readonly shelfEntry = computed(
    () =>
      this.inputs.shelfOffered() &&
      entryKindOf(this.inputs.draft().entry(), this.inputs.counterPlaceId() !== null) === 'shelf',
  );

  /** La livraison sur stock : prise sur la vitrine du départ, « jetée dans le camion ». */
  readonly shelfDelivery = computed(() => this.shelfEntry() && this.isCourier());

  /**
   * Pourquoi le coursier est fermé, en clair — `null` quand il est proposé.
   *
   * Deux phrases parce que deux causes : une société active se heurte au réglage des
   * pros ; une société qui ne l'est pas suit les règles des particuliers, et le
   * commercial doit l'apprendre ici plutôt que chercher pourquoi « les pros » sont
   * pourtant ouverts.
   */
  readonly deliveryClosedReason = computed<string | null>(() => {
    const known = this.inputs.closedReason();
    if (known !== null) {
      return known;
    }
    if (deliveryOpenTo(this.inputs.deliveryAvailability(), this.inputs.audience(), 'staff')) {
      return null;
    }
    return this.inputs.audience() === 'b2b'
      ? 'La livraison n’est pas proposée aux pros (Réglages › Livraison › Zones de livraison).'
      : 'Ce client suit les règles des particuliers, que l’équipe ne peut pas livrer (Réglages › Commandes › Qui commande).';
  });

  /** La valeur du choix d'acheminement : la nature « sur stock », sinon le mode. */
  readonly methodValue = computed(() => (this.shelfEntry() ? SHELF_ENTRY : this.method()));

  readonly methods = computed<readonly FoldViewToggleOption[]>(() => [
    ...this.modes('Retrait boutique', 'Livraison coursier'),
    // Hors du comptoir seulement : au comptoir, le client est là, et c'est le
    // retrait immédiat.
    ...(this.inputs.shelfOffered() && this.inputs.counterPlaceId() === null
      ? [{ value: SHELF_ENTRY, icon: 'basket' as const, label: 'Commande sur stock' }]
      : []),
  ]);

  /** Le second temps de la commande sur stock : retrait ou livraison. */
  readonly shelfModes = computed<readonly FoldViewToggleOption[]>(() =>
    this.modes('Retrait', 'Livraison'),
  );

  private modes(pickup: string, delivery: string): readonly FoldViewToggleOption[] {
    return [
      { value: 'pickup', icon: 'store', label: pickup },
      {
        value: 'delivery',
        icon: 'truck',
        label: delivery,
        disabled: this.deliveryClosedReason() !== null,
      },
    ];
  }
}
