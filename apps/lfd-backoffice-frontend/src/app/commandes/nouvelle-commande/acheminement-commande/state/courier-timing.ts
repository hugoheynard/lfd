import { computed, signal } from '@angular/core';
import type { FoldViewToggleOption } from 'fold-ng';
import {
  isExactWindow,
  resolveWindowMode,
  weekdayOfDate,
  type AddressWindowMode,
  type FulfillmentWindow,
} from '@lfd/contracts';
import { clockOf } from '../../immediate-pickup';
import type { AcheminementInputs } from './acheminement-inputs';
import type { CourierAddress } from './courier-address';
import type { OrderNature } from './order-nature';
import type { GeneratedDayWindows, ZoneDayAnswer } from './zone-day-answer';

/** Les trois façons de convenir d'une heure, sur une adresse libre. */
const TIMING_OPTIONS: readonly FoldViewToggleOption[] = [
  { value: 'deadline', label: 'Échéance' },
  { value: 'slot', label: 'Créneau' },
  { value: 'exact', label: 'Heure fixe' },
];

/** Le mode qu'une heure déjà convenue dit d'elle-même. */
function timingOf(window: FulfillmentWindow): AddressWindowMode {
  if (window.start === null) {
    return 'deadline';
  }
  return isExactWindow(window) ? 'exact' : 'slot';
}

/** **Comment l'heure d'une livraison se convient** : son mode, sa grille, son jour. */
export class CourierTiming {
  constructor(
    private readonly inputs: Pick<
      AcheminementInputs,
      'draft' | 'audience' | 'deliveryAvailability' | 'timingChoice'
    >,
    private readonly nature: OrderNature,
    private readonly address: CourierAddress,
    private readonly zoneDay: ZoneDayAnswer,
  ) {}

  readonly timingOptions = TIMING_OPTIONS;

  /** Le mode cliqué ; `null` : celui de l'heure reprise, sinon le réglage. */
  readonly chosen = signal<AddressWindowMode | null>(null);

  /** Le mode se choisit ici : l'équipe, sur une adresse hors carnet. */
  readonly freeTiming = computed(
    () =>
      this.inputs.timingChoice() && this.nature.isCourier() && this.address.bookEntry() === null,
  );

  /** Créneau, échéance ou heure précise : celui de l'adresse, sinon le réglage général. */
  readonly windowMode = computed<AddressWindowMode>(() => {
    const ruled = resolveWindowMode(
      this.address.bookEntry()?.specs.windowMode,
      this.inputs.deliveryAvailability().windowMode,
    );
    if (!this.freeTiming()) {
      return ruled;
    }
    const window = this.inputs.draft().window();
    return this.chosen() ?? (window === null ? ruled : timingOf(window));
  });

  /**
   * L'heure libre (« une autre heure », un créneau tapé) est-elle admise ? Pas en
   * livraison sur stock pour un pro : la saisie de l'équipe n'y admet que les fenêtres
   * inscrites sur l'adresse (`ensureRegisteredWindow`), et une heure tapée serait
   * refusée une fois le client raccroché.
   */
  readonly freeTimeAllowed = computed(
    () => !(this.nature.shelfDelivery() && this.inputs.audience() === 'b2b'),
  );

  /**
   * La grille de la zone livrée ce jour-là quand elle génère ses fenêtres, sinon `null`.
   * Elle **remplace** les fenêtres du carnet : le serveur ne juge plus que la grille,
   * pour tout requérant. Sauf à heure précise : l'adresse garde ses heures. Et quand
   * l'équipe choisit le mode, la grille ne propose que ses échéances.
   */
  readonly zoneGrid = computed<GeneratedDayWindows | null>(() =>
    this.windowMode() === 'exact' || (this.freeTiming() && this.windowMode() === 'slot')
      ? null
      : this.zoneDay.generated(),
  );

  /** Le jour de la semaine livré, ou `null` sans date. */
  readonly day = computed(() => {
    const date = this.inputs.draft().requestedDate();
    return date === '' ? null : weekdayOfDate(date);
  });

  /**
   * Cette heure peut-elle encore se promettre ? En livraison sur stock, le serveur
   * refuse une heure passée (`orders.shelf.delivery_slot_past`).
   */
  isAhead(time: string): boolean {
    return !this.nature.shelfDelivery() || time > clockOf(new Date());
  }
}
