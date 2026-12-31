import { computed, signal } from '@angular/core';
import type { FoldViewToggleOption } from 'fold-ng';
import { clockOf, fromTimeWindowOf, nextQuarterOf, slotsAheadOf } from '../../immediate-pickup';
import { pickupFulfillment, type FulfillmentChoice } from '../fulfillment-choice';
import type { AcheminementInputs } from './acheminement-inputs';
import type { PickupPoint } from './pickup-point';
import { isTime, pickupSlotOption, windowId } from './window-format';

/** Comment l'heure d'un retrait sur stock se pose. */
type ShelfTiming = 'slot' | 'from';

/**
 * **Le retrait sur stock** : pris sur la vitrine du point choisi, à une heure à venir —
 * un créneau pas encore fini, ou « à partir de ». Rien n'est proposé d'office : c'est
 * l'heure que le client a dite au téléphone.
 */
export class ShelfPickup {
  constructor(
    private readonly inputs: Pick<AcheminementInputs, 'draft'>,
    private readonly point: PickupPoint,
  ) {}

  readonly shelfTiming = signal<ShelfTiming>('slot');

  readonly shelfTimingOptions: readonly FoldViewToggleOption[] = [
    { value: 'slot', label: 'Un créneau' },
    { value: 'from', label: 'À partir de' },
  ];

  /** L'heure tapée pour « à partir de », `HH:mm` ou `''`. */
  readonly fromTime = signal('');

  /** Les créneaux du point qui ne sont pas encore finis — ceux qu'on peut promettre. */
  readonly shelfSlotOptions = computed(() =>
    slotsAheadOf(this.point.slots(), clockOf(new Date())).map(pickupSlotOption),
  );

  /** Le créneau à venir retenu, ou `''`. */
  readonly shelfSlotChoice = computed<string>(() => {
    const window = this.inputs.draft().window();
    if (window === null || this.shelfTiming() !== 'slot') {
      return '';
    }
    const id = windowId(window);
    return this.shelfSlotOptions().some((option) => option.value === id) ? id : '';
  });

  /** « Jusqu’à 19 h 00 » sous l'heure tapée, ou pourquoi elle ne vaut rien. */
  readonly fromHint = computed<string | undefined>(() => {
    const window = this.inputs.draft().window();
    if (!isTime(this.fromTime())) {
      return undefined;
    }
    return window === null
      ? this.closedAtFromTime()
      : `Le client peut passer jusqu’à ${window.end}, la fermeture du point.`;
  });

  onShelfTiming(value: string): void {
    this.shelfTiming.set(value === 'from' ? 'from' : 'slot');
    this.inputs.draft().window.set(null);
    if (value === 'from') {
      this.onFromTime(this.fromTime() === '' ? nextQuarterOf(new Date()) : this.fromTime());
    }
  }

  onShelfSlot(value: string): void {
    this.point.takeSlot(value);
  }

  /** « À partir de » : de l'heure tapée à la fermeture du point qui la contient. */
  onFromTime(time: string): void {
    this.fromTime.set(time);
    const point = this.point.pickup();
    this.inputs
      .draft()
      .window.set(point !== null && isTime(time) ? fromTimeWindowOf(point.opening, time) : null);
  }

  /** Le point a changé : « à partir de » se rejuge sur ses heures. */
  rejudge(): void {
    if (this.shelfTiming() === 'from') {
      this.onFromTime(this.fromTime());
    }
  }

  /** Oublie ce qui était tapé. */
  forget(): void {
    this.shelfTiming.set('slot');
    this.fromTime.set('');
  }

  choice(): FulfillmentChoice {
    const point = this.point.pickup();
    return pickupFulfillment(point?.id ?? null, {
      window: this.inputs.draft().window(),
      issue: point === null ? this.point.noPickupIssue() : this.windowIssue(),
    });
  }

  /** Pourquoi l'heure ne va pas — `null` quand elle va. */
  private windowIssue(): string | null {
    if (this.point.slots().length === 0) {
      return 'Ce point n’a aucune heure d’ouverture déclarée — impossible de convenir d’une heure (Réglages › Sites).';
    }
    if (this.inputs.draft().window() !== null) {
      return null;
    }
    if (this.shelfTiming() === 'from' && isTime(this.fromTime())) {
      return this.closedAtFromTime();
    }
    return this.shelfSlotOptions().length === 0 && this.shelfTiming() === 'slot'
      ? 'Plus aucun créneau à venir à ce point aujourd’hui : posez une heure « à partir de », ou choisissez un autre point.'
      : 'Heure de retrait à choisir — un créneau à venir, ou « à partir de ».';
  }

  private closedAtFromTime(): string {
    return `Le point est fermé à ${this.fromTime()} : choisissez une heure d’ouverture.`;
  }
}
