import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import type { SeatingBookingView } from "@lfd/backoffice-contracts";
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldEmptyStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSearchComponent,
} from "fold-ng";

import { guestCountLabel, searchBookings } from "../model/placement";

export interface GatherPanelData {
  readonly booking: SeatingBookingView;
  /** Celles qu'on peut lui réunir : ni elle, ni sa tablée. */
  readonly candidates: readonly SeatingBookingView[];
}

/** **Réunir des réservations** : elles se placeront ensemble. Rend celles qu'on ajoute. */
@Component({
  selector: "lfd-gather-panel",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldEmptyStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldSearchComponent,
  ],
  templateUrl: "./gather-panel.html",
  styleUrl: "./gather-panel.scss",
})
export class GatherPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: "auto", width: "md" };

  private readonly ref = inject<FoldPanelRef<readonly string[]>>(FoldPanelRef);

  readonly data = input.required<GatherPanelData>();
  readonly term = signal("");
  readonly chosen = linkedSignal<readonly string[]>(() => {
    this.data();
    return [];
  });

  /** Une réservation cochée reste visible, même hors de la recherche. */
  protected readonly shown = computed(() => {
    const { candidates } = this.data();
    const found = new Set(searchBookings(candidates, this.term(), (booking) => [booking]));
    return candidates.filter(
      (booking) => this.chosen().includes(booking.ref) || found.has(booking),
    );
  });
  /** Une tablée entière suit : l'écran prévient avant. */
  protected readonly merges = computed(() =>
    this.data().candidates.some(
      ({ ref, partyId }) => partyId !== null && this.chosen().includes(ref),
    ),
  );

  protected labelOf({ name, guests, partyId }: SeatingBookingView): string {
    return `${name} — ${guestCountLabel(guests.length)}${partyId === null ? "" : ", déjà en tablée"}`;
  }

  toggle(ref: string, checked: boolean): void {
    this.chosen.update((chosen) => {
      const others = chosen.filter((held) => held !== ref);
      return checked ? [...others, ref] : others;
    });
  }

  protected close(): void {
    this.ref.close();
  }

  submit(): void {
    if (this.chosen().length > 0) {
      this.ref.close(this.chosen());
    }
  }
}
