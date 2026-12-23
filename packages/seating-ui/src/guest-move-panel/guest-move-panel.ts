import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from "fold-ng";

import { seatCountLabel } from "../model/placement";

/** Une table et ses chaises libres. */
export interface OpenTable {
  readonly id: string;
  readonly number: number;
  readonly openSeats: readonly number[];
}

export interface GuestMovePanelData {
  readonly name: string;
  readonly tables: readonly OpenTable[];
}

export interface GuestSpot {
  readonly tableId: string;
  /** `null` : la première place libre. */
  readonly seatNumber: number | null;
}

/** Aucune place ne porte ce numéro : elles commencent à 1. */
const FIRST_FREE = 0;

/** **Déplacer un convive** : une table, puis une chaise ou la première libre. */
@Component({
  selector: "lfd-guest-move-panel",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: "./guest-move-panel.html",
  styleUrl: "./guest-move-panel.scss",
})
export class GuestMovePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: "auto", width: "md" };

  private readonly ref = inject<FoldPanelRef<GuestSpot>>(FoldPanelRef);

  readonly data = input.required<GuestMovePanelData>();
  readonly tableId = linkedSignal<string | null>(() => {
    const [first, ...others] = this.data().tables;
    return others.length === 0 ? (first?.id ?? null) : null;
  });
  /** Changer de table revient à la première place libre. */
  readonly seat = linkedSignal<string | null, number>({
    source: () => this.tableId(),
    computation: () => FIRST_FREE,
  });

  protected readonly tables = computed(() =>
    this.data().tables.map(({ id, number, openSeats }) => ({
      value: id,
      label: `Table ${number} — ${seatCountLabel(openSeats.length)} ${openSeats.length > 1 ? "libres" : "libre"}`,
    })),
  );
  protected readonly seats = computed(() => {
    const table = this.data().tables.find(({ id }) => id === this.tableId());
    return [
      { value: FIRST_FREE, label: "La première place libre" },
      ...(table?.openSeats ?? []).map((number) => ({ value: number, label: `Place ${number}` })),
    ];
  });

  protected close(): void {
    this.ref.close();
  }

  submit(): void {
    const tableId = this.tableId();
    if (tableId !== null) {
      this.ref.close({ tableId, seatNumber: this.seat() === FIRST_FREE ? null : this.seat() });
    }
  }
}
