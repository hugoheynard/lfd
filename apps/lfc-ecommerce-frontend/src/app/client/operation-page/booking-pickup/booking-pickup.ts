import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { addDays, instantToLocal, type PublicPickupSlot } from '@lfd/contracts';
import { FoldListboxComponent } from 'fold-ng';

import { ClientLocale } from '../../client-locale.service';
import { fill } from '../../copy/client-copy.service';
import { commandTermsCopy } from '../../copy/screens/command-terms.copy';
import { operationPageCopy } from '../../copy/screens/operation-page.copy';
import { screenCopy } from '../../copy/shop-copy-composer';
import { fullDayLabel, serviceDayLabel } from '../../format-day';
import { formatHour } from '../../format-hour';
import { OrderContextStore } from '../../order-context.store';
import { leftLabel, limitHourLabel } from '../../shop/cutoff-labels';
import { OrderDoors } from '../../shop/order-doors';
import { ServicePoints } from '../../shop/pickup-points.store';
import { PublicSlots } from '../../shop/public-slots.gateway';
import {
  type CartItemLimit,
  decideDayNotice,
  firstPossibleDay,
  servedFromShelf,
  withinItemLimits,
} from '../../shop/service-day-notice.rules';
import { ShopClock } from '../../shop/shop-clock';

/** Combien de jours la liste propose, à partir du premier jour servi. */
const LISTED_DAYS = 21;

/**
 * **Le retrait, dans la carte** (Hugo, 2026-12-25) : le point, la date, le créneau,
 * sans dialogue.
 *
 * 🔴 Ce qu'elle montre EST le retrait de la commande (`OrderContextStore`), écrit
 * par `OrderDoors` : un point ou un jour fait un parcours en cours, un créneau le
 * complète. Les jours et les créneaux viennent du serveur ; une heure déjà prise
 * se garde quand le nouveau point ou le nouveau jour l'a aussi.
 */
@Component({
  selector: 'app-booking-pickup',
  imports: [FoldListboxComponent],
  templateUrl: './booking-pickup.html',
  styleUrl: './booking-pickup.scss',
})
export class BookingPickup {
  private readonly points = inject(ServicePoints);
  private readonly doors = inject(OrderDoors);
  private readonly order = inject(OrderContextStore);
  private readonly gateway = inject(PublicSlots);
  private readonly locale = inject(ClientLocale);
  private readonly clock = inject(ShopClock);
  private readonly terms = screenCopy('commandTerms', commandTermsCopy);
  protected readonly c = screenCopy('operationPage', operationPageCopy);

  /** Faux avant l'ouverture : les points se lisent, rien ne se choisit. */
  readonly open = input.required<boolean>();
  /** Le premier jour de retrait de l'opération. */
  readonly from = input.required<string>();
  /** Le dernier ; `null` : l'opération n'a pas de fin. */
  readonly until = input.required<string | null>();
  /** Les heures limites propres des galettes, plus strictes que la générale. */
  readonly limits = input<readonly CartItemLimit[]>([]);

  protected readonly houses = computed(() =>
    this.points.pickups().map((point) => ({ id: point.id, name: point.label || point.ville })),
  );

  /** Le retrait retenu, ou le parcours en cours. Une livraison n'en est pas un. */
  private readonly held = computed(() => {
    const choice = this.order.choice();
    if (choice === null) {
      const draft = this.order.draft();
      return { house: draft?.pickupAddressId ?? null, day: draft?.date ?? null, time: null };
    }
    return choice.mode === 'pickup'
      ? { house: choice.pickupAddressId, day: choice.date, time: choice.window?.start ?? null }
      : { house: null, day: null, time: null };
  });

  /** Le point de la commande ; le premier tant qu'on n'en a pris aucun. */
  protected readonly houseId = computed(() => {
    const houses = this.houses();
    return (houses.find((house) => house.id === this.held().house) ?? houses[0])?.id ?? null;
  });

  private readonly served = computed(
    () => this.points.days().find((view) => view.pickupAddressId === this.houseId()) ?? null,
  );

  /** Aujourd'hui, pris sur la vitrine de ce point : la limite des galettes n'y vaut pas. */
  private readonly shelfDay = computed<string | null>(() => {
    const served = this.served();
    const day = served?.date ?? null;
    return day !== null &&
      day >= this.from() &&
      servedFromShelf(day, served?.orderUntil ?? null, this.clock.now())
      ? day
      : null;
  });

  /** « Retrait possible aujourd'hui », sauf si ses créneaux, une fois lus, sont tous passés. */
  protected readonly today = computed(() => {
    const shelf = this.shelfDay();
    return shelf !== null && !(this.day() === shelf && this.noSlot());
  });

  /** Le premier jour où une galette se commande encore, à ce point. */
  private readonly firstDay = computed<string | null>(() => {
    const shelf = this.shelfDay();
    if (shelf !== null) {
      return shelf;
    }
    const served = this.served()?.date ?? null;
    if (served === null) {
      return null;
    }
    const now = this.clock.now();
    const opening = served < this.from() ? this.from() : served;
    return this.limits().reduce<string | null>(
      (day, { limit }) => (day === null ? null : firstPossibleDay(limit, day, now)),
      opening,
    );
  });

  /**
   * « Plus que 1 h 15 pour commander pour demain » : la même règle que le panier
   * (`decideDayNotice`), donc muette dès que le premier jour n'est plus demain.
   */
  protected readonly hurry = computed<string | null>(() => {
    const now = this.clock.now();
    const served = this.served();
    const first = this.firstDay();
    const notice = decideDayNotice({
      now,
      held: null,
      first,
      firstOrderUntil: served?.date === first ? (served?.orderUntil ?? null) : null,
      byOperation: false,
      cartLimits: this.limits(),
    });
    if (notice?.kind !== 'countdown' && notice?.kind !== 'calm') {
      return null;
    }
    const words = this.c().booking;
    const locale = this.locale.current();
    const day = serviceDayLabel(notice.first, instantToLocal(now).day, locale, this.terms());
    return notice.kind === 'countdown'
      ? fill(words.timeLeft, { left: leftLabel(notice.minutesLeft, this.terms()), day })
      : fill(words.orderBefore, { time: limitHourLabel(notice.until, locale), day });
  });

  private readonly days = computed<readonly string[]>(() => {
    const first = this.firstDay();
    if (first === null) {
      return [];
    }
    const shelf = this.shelfDay();
    const now = this.clock.now();
    const ends = [this.points.lastDay(), this.until()].filter((day) => day !== null);
    return Array.from({ length: LISTED_DAYS }, (_unused, index) => addDays(first, index)).filter(
      (day) =>
        ends.every((end) => day <= end) &&
        // Aujourd'hui en vitrine n'ouvre pas demain, qui se fabrique.
        (day === shelf || withinItemLimits(day, this.limits(), now)),
    );
  });

  protected readonly dayOptions = computed(() =>
    this.days().map((day) => ({ value: day, label: fullDayLabel(day, this.locale.current()) })),
  );

  /** Le jour retenu, s'il est encore proposé. */
  protected readonly day = computed(() => {
    const day = this.held().day;
    return day !== null && this.days().includes(day) ? day : null;
  });

  private readonly slots = signal<readonly PublicPickupSlot[]>([]);
  protected readonly loading = signal(false);

  protected readonly slotOptions = computed(() =>
    this.slots().map((slot) => ({
      value: slot.time,
      label: formatHour(slot.time),
      disabled: !slot.open,
    })),
  );

  protected readonly time = computed(() => {
    const time = this.held().time;
    return this.slots().some((slot) => slot.time === time) ? time : null;
  });

  protected readonly noSlot = computed(
    () => this.day() !== null && !this.loading() && !this.slots().some((slot) => slot.open),
  );

  /** L'heure voulue, reprise au point et au jour suivants quand ils l'ont. */
  private wanted: string | null = null;

  constructor() {
    effect((onCleanup) => {
      const house = this.houseId();
      const day = this.day();
      let current = true;
      onCleanup(() => {
        current = false;
      });
      this.slots.set([]);
      this.loading.set(house !== null && day !== null);
      if (house === null || day === null) {
        return;
      }
      void this.gateway.forDay(house, day).then((slots) => {
        if (current) {
          this.slots.set(slots);
          this.loading.set(false);
          this.keepTime(slots);
        }
      });
    });
  }

  protected pickHouse(id: string): void {
    this.wanted = this.held().time ?? this.wanted;
    const point = this.pointOf(id);
    if (point !== undefined) {
      this.doors.designate(point);
    }
  }

  protected pickDay(day: string): void {
    this.wanted = this.held().time ?? this.wanted;
    const point = this.pointOf(this.houseId());
    if (point !== undefined) {
      this.doors.holdDay(point, day);
    }
  }

  protected pickTime(time: string): void {
    const point = this.pointOf(this.houseId());
    const slot = this.slots().find((one) => one.time === time && one.open);
    if (point !== undefined && slot !== undefined) {
      this.wanted = time;
      this.doors.holdSlot(point, slot);
    }
  }

  private keepTime(slots: readonly PublicPickupSlot[]): void {
    const wanted = this.wanted;
    if (wanted !== null && slots.some((slot) => slot.time === wanted && slot.open)) {
      untracked(() => {
        this.pickTime(wanted);
      });
    }
  }

  private pointOf(id: string | null) {
    return this.points.pickups().find((point) => point.id === id);
  }
}
