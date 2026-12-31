import { computed, signal } from '@angular/core';
import {
  deadlinesFor,
  exactWindowOf,
  isExactWindow,
  slotsFor,
  type FulfillmentWindow,
} from '@lfd/contracts';
import { fulfillmentWindowLabel } from '../../../../shared/window-label';
import type { AcheminementInputs } from './acheminement-inputs';
import type { CourierAddress } from './courier-address';
import type { CourierTiming } from './courier-timing';
import { isTime, windowId } from './window-format';

const NOTHING_TYPED = { start: '', end: '' };

/**
 * **Le créneau d'une livraison**, listé ou tapé. Une heure précise s'y lit comme un
 * créneau sans largeur.
 */
export class CourierSlots {
  constructor(
    private readonly inputs: Pick<AcheminementInputs, 'draft'>,
    private readonly address: CourierAddress,
    private readonly timing: CourierTiming,
  ) {}

  /**
   * Les créneaux du jour livré : ceux de la zone quand elle les génère, sinon ceux que
   * le CARNET déclare — plusieurs possibles, la commande n'en porte qu'un.
   */
  readonly bookSlots = computed<readonly FulfillmentWindow[]>(() =>
    this.listed().filter((slot) => this.timing.isAhead(slot.end)),
  );

  private readonly listed = computed<readonly FulfillmentWindow[]>(() => {
    const grid = this.timing.zoneGrid();
    if (grid !== null) {
      return grid.slots;
    }
    const specs = this.address.bookEntry()?.specs;
    if (specs === undefined) {
      return [];
    }
    return this.timing.windowMode() === 'exact'
      ? deadlinesFor(specs.deadlines, this.timing.day()).map(exactWindowOf)
      : slotsFor(specs, this.timing.day());
  });

  /** La commande en choisit un, même s'il est seul (Hugo, 2026-10-14). */
  readonly bookSlotOptions = computed(() =>
    this.bookSlots().map((slot) => ({
      value: windowId(slot),
      label: fulfillmentWindowLabel(slot),
    })),
  );

  readonly slotPlaceholder = computed(() => {
    if (this.timing.windowMode() === 'exact') {
      return 'À quelle heure précise ?';
    }
    return this.timing.zoneGrid() === null
      ? 'Quel créneau de l’adresse ?'
      : 'Quel créneau de la zone ?';
  });

  /** Le créneau listé retenu, ou `''`. */
  readonly bookSlotChoice = computed<string>(() => {
    const window = this.inputs.draft().window();
    if (window === null) {
      return '';
    }
    const id = windowId(window);
    return this.bookSlotOptions().some((option) => option.value === id) ? id : '';
  });

  onBookSlot(value: string): void {
    const slot = this.bookSlots().find((entry) => windowId(entry) === value);
    if (slot !== undefined) {
      this.inputs.draft().window.set({ start: slot.start, end: slot.end });
    }
  }

  /** L'heure fixe tapée, ou `''`. */
  readonly typedExact = computed(() => {
    const window = this.inputs.draft().window();
    return window !== null && isExactWindow(window) ? window.end : '';
  });

  onTypedExact(time: string): void {
    this.timing.chosen.set('exact');
    this.inputs.draft().window.set(isTime(time) ? exactWindowOf(time) : null);
  }

  /** Les bornes tapées, complètes ou non — la fenêtre n'en retient que les complètes. */
  private readonly typed = signal(NOTHING_TYPED);

  /**
   * Le créneau tapé, quand aucun n'est listé : la saisie en cours, sinon la fenêtre d'un
   * brouillon repris.
   */
  readonly typedSlot = computed(() => {
    const typed = this.typed();
    if (typed.start !== '' || typed.end !== '') {
      return typed;
    }
    const window = this.inputs.draft().window();
    return { start: window?.start ?? '', end: window?.end ?? '' };
  });

  onTypedSlot(bound: 'start' | 'end', time: string): void {
    const next = { ...this.typedSlot(), [bound]: time };
    this.typed.set(next);
    const complete = isTime(next.start) && isTime(next.end) && next.start < next.end;
    this.inputs.draft().window.set(complete ? { start: next.start, end: next.end } : null);
  }

  /** Oublie les bornes tapées. */
  clearTyped(): void {
    this.typed.set(NOTHING_TYPED);
  }
}
