import { computed, signal } from '@angular/core';
import { deadlinesFor } from '@lfd/contracts';
import { fulfillmentWindowLabel } from '../../../../shared/window-label';
import type { AcheminementInputs } from './acheminement-inputs';
import type { CourierAddress } from './courier-address';
import type { CourierTiming } from './courier-timing';
import { isTime } from './window-format';

/** L'option « une autre heure » de la liste d'échéances : jamais une heure `HH:mm`. */
const OTHER_DEADLINE = '__other__';

/** **L'échéance d'une livraison** : « livré avant », listée ou tapée. */
export class CourierDeadline {
  constructor(
    private readonly inputs: Pick<AcheminementInputs, 'draft' | 'addressBook'>,
    private readonly address: CourierAddress,
    private readonly timing: CourierTiming,
  ) {}

  /** « Une autre heure » est ouverte — l'heure n'est peut-être pas encore tapée. */
  private readonly otherOpen = signal(false);

  /** Les échéances du jour livré : celles de la zone qui les génère, sinon celles de l'adresse. */
  readonly dayDeadlines = computed(() =>
    (
      this.timing.zoneGrid()?.deadlines ??
      deadlinesFor(this.address.bookEntry()?.specs.deadlines, this.timing.day())
    ).filter((time) => this.timing.isAhead(time)),
  );

  /** « Une autre heure » s'ajoute-t-elle ? Ni en zone générée, ni pour un pro sur stock. */
  private readonly otherOffered = computed(
    () =>
      (this.timing.zoneGrid() === null || this.timing.freeTiming()) &&
      this.timing.freeTimeAllowed(),
  );

  /** Les échéances du jour, puis « une autre heure » quand le serveur l'admet. */
  readonly deadlineOptions = computed(() => {
    const listed = this.dayDeadlines().map((time) => ({
      value: time,
      label: fulfillmentWindowLabel({ start: null, end: time }),
    }));
    return this.otherOffered()
      ? [...listed, { value: OTHER_DEADLINE, label: 'Une autre heure…' }]
      : listed;
  });

  /** L'option retenue : une échéance de la liste, « une autre heure », ou `''`. */
  readonly deadlineChoice = computed<string>(() => {
    const window = this.inputs.draft().window();
    if (this.otherOpen() && this.otherOffered()) {
      return OTHER_DEADLINE;
    }
    // Rien de présélectionné, pas même la seule échéance du jour (Hugo, 2026-10-14).
    if (window === null || window.start !== null) {
      return '';
    }
    if (this.deadlineOptions().some((option) => option.value === window.end)) {
      return window.end;
    }
    return this.otherOffered() ? OTHER_DEADLINE : '';
  });

  /** Une échéance de la liste est-elle retenue ? « Une autre heure » n'en est pas une. */
  readonly listedChosen = computed(
    () => this.deadlineChoice() !== '' && this.deadlineChoice() !== OTHER_DEADLINE,
  );

  /** Sans carnet ni échéance à lister, l'heure limite se tape directement. */
  readonly deadlineListed = computed(
    () => this.inputs.addressBook() || this.dayDeadlines().length > 0,
  );

  readonly otherDeadline = computed(
    () => !this.deadlineListed() || this.deadlineChoice() === OTHER_DEADLINE,
  );

  /** L'heure tapée pour « une autre heure », ou `''`. */
  readonly typedDeadline = computed(() => {
    const window = this.inputs.draft().window();
    return window !== null && window.start === null ? window.end : '';
  });

  onDeadline(value: string): void {
    const other = value === OTHER_DEADLINE;
    this.otherOpen.set(other);
    this.inputs.draft().window.set(other ? null : { start: null, end: value });
  }

  onTypedDeadline(time: string): void {
    this.inputs.draft().window.set(isTime(time) ? { start: null, end: time } : null);
  }

  /** Referme « une autre heure ». */
  clearTyped(): void {
    this.otherOpen.set(false);
  }
}
