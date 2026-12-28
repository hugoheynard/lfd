import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from "@angular/core";
import type {
  SeatingBookingView,
  SeatingCelebrationView,
  SeatingGuestView,
} from "@lfd/backoffice-contracts";
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDropdownComponent,
  FoldDropdownItemComponent,
  FoldIconComponent,
  FoldPopoverTriggerDirective,
} from "fold-ng";

import {
  guestCountLabel,
  guestName,
  isPlaced,
  type PlacementUnit,
  progressLabel,
  unitName,
} from "../model/placement";
import { celebrationBadge } from "../model/service-sheet";
import { PointerDrag, type PointerSpot } from "../pointer-drag/pointer-drag";

/** Ce qu'on tient au bout du pointeur. */
export type SeatingLoad =
  | { readonly kind: "bookings"; readonly bookingRefs: readonly string[]; readonly name: string }
  | { readonly kind: "guest"; readonly guestRef: string; readonly name: string };

/** `spot` nul : le geste est abandonné. */
export interface SeatingDrag {
  readonly load: SeatingLoad;
  readonly spot: PointerSpot | null;
  readonly dropped: boolean;
}

/**
 * **Une réservation, ou une tablée**, dans la liste. On la glisse sur une table ;
 * dépliée, on y glisse un seul convive. Chaque geste a son bouton.
 */
@Component({
  selector: "lfd-unit-card",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDropdownComponent,
    FoldDropdownItemComponent,
    FoldIconComponent,
    FoldPopoverTriggerDirective,
    PointerDrag,
  ],
  templateUrl: "./unit-card.html",
  styleUrl: "./unit-card.scss",
})
export class UnitCard {
  readonly unit = input.required<PlacementUnit>();
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  /** Ce que fêtent les réservations, par référence. */
  readonly celebrations = input<ReadonlyMap<string, SeatingCelebrationView>>(new Map());

  readonly dragged = output<SeatingDrag>();
  /** « Placer à… » : ces réservations. */
  readonly placeAsked = output<readonly string[]>();
  readonly guestMoveAsked = output<string>();
  readonly gatherAsked = output<string>();
  readonly released = output<readonly string[]>();
  readonly lockChanged = output<boolean>();
  readonly detached = output<string>();

  protected readonly guestCountLabel = guestCountLabel;
  protected readonly nameOf = guestName;
  private readonly opened = signal<ReadonlySet<string>>(new Set());

  protected readonly name = computed(() => unitName(this.unit()));
  protected readonly refs = computed(() => this.unit().bookings.map(({ ref }) => ref));
  protected readonly inParty = computed(() => this.unit().partyId !== null);
  protected readonly placed = computed(() => isPlaced(this.unit()));
  protected readonly progress = computed(() => {
    const { guestCount, seatedCount, tableNumbers } = this.unit();
    return progressLabel(guestCount, seatedCount, tableNumbers);
  });
  /** Une réservation se place sans les autres, si rien ne la retient. */
  protected readonly movesAlone = computed(() => this.inParty() && !this.unit().locked);

  protected unitLoad(): SeatingLoad {
    return { kind: "bookings", bookingRefs: this.refs(), name: this.name() };
  }

  protected bookingLoad(booking: SeatingBookingView): SeatingLoad {
    return this.movesAlone()
      ? { kind: "bookings", bookingRefs: [booking.ref], name: booking.name }
      : this.unitLoad();
  }

  protected guestLoad(guest: SeatingGuestView, booking: SeatingBookingView): SeatingLoad {
    return { kind: "guest", guestRef: guest.ref, name: guestName(guest, booking) };
  }

  protected carry(load: SeatingLoad, spot: PointerSpot | null, dropped = false): void {
    this.dragged.emit({ load, spot, dropped });
  }

  protected celebrationOf(ref: string): string | null {
    const held = this.celebrations().get(ref);
    return held === undefined ? null : celebrationBadge(held);
  }

  protected isOpen(ref: string): boolean {
    return this.opened().has(ref);
  }

  protected toggle(ref: string): void {
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (!next.delete(ref)) {
        next.add(ref);
      }
      return next;
    });
  }

  protected hasSeats({ guests }: SeatingBookingView): boolean {
    return guests.some(({ seat }) => seat !== null);
  }
}
