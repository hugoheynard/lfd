import { computed } from '@angular/core';
import {
  pickupSlots,
  preselectedPickupId,
  type PickupAddressView,
  type PickupSlot,
} from '@lfd/contracts';
import { fulfillmentWindowLabel } from '../../../../shared/window-label';
import { pickupFulfillment, type FulfillmentChoice } from '../fulfillment-choice';
import type { AcheminementInputs } from './acheminement-inputs';
import { pickupSlotOption, windowId } from './window-format';

/** **Le point de retrait** et ses créneaux, déduits de ses heures d'ouverture. */
export class PickupPoint {
  constructor(
    private readonly inputs: Pick<
      AcheminementInputs,
      | 'draft'
      | 'audience'
      | 'pickups'
      | 'preferredPickupId'
      | 'explicitPickup'
      | 'publicSlotsOnly'
      | 'counterPlaceId'
    >,
  ) {}

  /** Le point du comptoir, s'il est ouvert à ce client — la liste est déjà la sienne. */
  readonly counterPoint = computed<PickupAddressView | null>(() =>
    this.pointOf(this.inputs.counterPlaceId()),
  );

  /**
   * Le point choisi, sinon celui du comptoir où l'on se tient (Hugo, 2026-11-03), sinon
   * la présélection de la boutique — le préféré du client, ou le seul ouvert
   * (`preselectedPickupId`, Hugo 2026-10-15) —, sinon AUCUN : le commercial choisit.
   */
  readonly pickup = computed<PickupAddressView | null>(() => {
    const chosen = this.pointOf(this.inputs.draft().pickupId());
    if (chosen !== null || this.inputs.explicitPickup()) {
      return chosen;
    }
    return (
      this.counterPoint() ??
      this.pointOf(preselectedPickupId(this.inputs.pickups(), this.inputs.preferredPickupId()))
    );
  });

  readonly pickupOptions = computed(() =>
    this.inputs.pickups().map((point) => ({ value: point.id, label: point.label || point.ville })),
  );

  /**
   * Les créneaux du point. Vide = il n'a déclaré aucune heure : l'écran le DIT au lieu
   * de proposer n'importe quand — `pickupSlots` refuse déjà d'inventer, et une liste
   * vide sans explication ferait chercher une panne.
   */
  readonly slots = computed<readonly PickupSlot[]>(() => {
    const point = this.pickup();
    const slots = point === null ? [] : pickupSlots(point.opening);
    return this.inputs.publicSlotsOnly() ? slots.filter((slot) => slot.access === 'public') : slots;
  });

  /** Les créneaux du point, et rien d'autre : il n'y a pas d'option « aucune ». */
  readonly slotOptions = computed(() => this.slots().map(pickupSlotOption));

  /** Le créneau retenu, ou `''` tant qu'aucun ne l'est. */
  readonly slotId = computed<string>(() => {
    const chosen = this.inputs.draft().window();
    if (chosen === null) {
      return '';
    }
    const id = windowId(chosen);
    // Une heure reprise qui n'est pas un créneau public du point se rechoisit.
    return this.inputs.publicSlotsOnly() && !this.slots().some((slot) => slot.id === id) ? '' : id;
  });

  /** Pourquoi aucun créneau ne se propose à ce point. */
  readonly noSlotLine = computed(() =>
    this.inputs.publicSlotsOnly()
      ? 'Ce point n’a aucun créneau ouvert aux particuliers — impossible de convenir d’une heure (Réglages › Sites).'
      : 'Ce point n’a aucune heure d’ouverture déclarée — aucun créneau ne peut être convenu, et le client non plus ne peut pas y commander (Réglages › Sites).',
  );

  /** Le libellé sous le créneau tant qu'il n'est qu'une proposition. */
  readonly slotHint = computed(() =>
    this.inputs.draft().windowProposed()
      ? 'Proposé : le premier créneau du point. À confirmer avec le client.'
      : undefined,
  );

  /** « — créneau 7 h 00 – 8 h 00 », ou rien tant qu'aucun n'est posé. */
  readonly immediateSlot = computed(() => {
    const window = this.inputs.draft().window();
    return window === null ? '' : ` — créneau ${fulfillmentWindowLabel(window)}`;
  });

  onSlot(value: string): void {
    if (this.takeSlot(value)) {
      this.inputs.draft().windowProposed.set(false);
    }
  }

  /** Pose ce créneau du point ; faux s'il n'en est pas un. */
  takeSlot(value: string): boolean {
    const slot = this.slots().find((entry) => entry.id === value);
    if (slot === undefined) {
      return false;
    }
    this.inputs.draft().window.set({ start: slot.start, end: slot.end });
    return true;
  }

  /**
   * Propose le premier créneau admis à ce client (Hugo, 2026-11-21) : le prix ne
   * s'estime que sur une commande complète. C'est une proposition, dite comme telle.
   */
  proposeFirstSlot(): void {
    const first = this.slots().find(
      (slot) => slot.access !== 'pro' || this.inputs.audience() === 'b2b',
    );
    if (first !== undefined) {
      this.inputs.draft().window.set({ start: first.start, end: first.end });
      this.inputs.draft().windowProposed.set(true);
    }
  }

  /**
   * Changer de point **efface la tranche** : les créneaux d'un point ne valent pas pour
   * un autre. Garder l'heure promettrait une porte close, et le serveur refuserait à la
   * passation, une fois le client raccroché.
   */
  choose(id: string): void {
    this.inputs.draft().pickupId.set(id);
    this.inputs.draft().window.set(null);
  }

  /** Le retrait programmé. */
  choice(): FulfillmentChoice {
    const point = this.pickup();
    return pickupFulfillment(point?.id ?? null, {
      window: this.inputs.draft().window(),
      issue: point === null ? this.noPickupIssue() : this.windowIssue(),
    });
  }

  /** Le retrait immédiat : le point du comptoir, ou rien — jamais un autre point. */
  immediateChoice(): FulfillmentChoice {
    const point = this.counterPoint();
    return pickupFulfillment(point?.id ?? null, {
      window: this.inputs.draft().window(),
      issue:
        point === null
          ? 'Le point du comptoir n’est pas ouvert aux commandes de ce client (Réglages › Sites).'
          : this.windowIssue(),
    });
  }

  /**
   * Pourquoi aucun point : plusieurs s'offrent et aucun n'est choisi, ou aucun n'est
   * ouvert à cette clientèle (la liste est déjà la sienne).
   */
  noPickupIssue(): string {
    if (this.inputs.pickups().length > 1) {
      return 'Choisissez le point de retrait : plusieurs sont ouverts à ce client.';
    }
    const who = this.inputs.audience() === 'b2b' ? 'aux professionnels' : 'aux particuliers';
    return `Aucun point de retrait n’est ouvert ${who} : proposez la livraison, ou ouvrez le retrait d’un site à cette clientèle (Réglages › Sites).`;
  }

  /**
   * **Le créneau est OBLIGATOIRE**, sans échappatoire : une commande sans heure n'a pas
   * de rang dans la file, et rien ne peut y être en retard. Un point sans heure déclarée
   * bloque donc aussi, comme au parcours client, et le message nomme le réglage qui
   * débloque.
   *
   * L'écran dit la règle avant l'envoi ; c'est `adminPlaceOrderPayloadSchema` qui la
   * tient (`hasWindowWhenPickedUp`).
   */
  private windowIssue(): string | null {
    if (this.slots().length === 0) {
      return this.inputs.publicSlotsOnly()
        ? this.noSlotLine()
        : 'Ce point n’a aucune heure d’ouverture déclarée — impossible de convenir d’un créneau (Réglages › Sites).';
    }
    return this.slotId() === '' ? 'Créneau de retrait à choisir.' : null;
  }

  private pointOf(id: string | null): PickupAddressView | null {
    return this.inputs.pickups().find((point) => point.id === id) ?? null;
  }
}
