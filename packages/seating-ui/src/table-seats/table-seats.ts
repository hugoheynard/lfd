import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingCelebrationView, SeatingPlanTableView } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from "fold-ng";

import { CelebrationLine } from "../celebration-line/celebration-line";
import { type Occupant, seatCountLabel, seatKey } from "../model/placement";

/** **Qui est à cette table**, chaise par chaise : le dessin, en toutes lettres. */
@Component({
  selector: "lfd-table-seats",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CelebrationLine, FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent],
  templateUrl: "./table-seats.html",
  styleUrl: "./table-seats.scss",
})
export class TableSeats {
  readonly table = input.required<SeatingPlanTableView>();
  readonly occupants = input.required<ReadonlyMap<string, Occupant>>();
  /** Ce que fêtent les réservations assises à cette table. */
  readonly celebrations = input<readonly SeatingCelebrationView[]>([]);
  readonly editable = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  readonly guestMoveAsked = output<string>();

  protected readonly seats = computed(() => {
    const { id, seatList } = this.table();
    return seatList.map(({ number }) => ({
      number,
      occupant: this.occupants().get(seatKey(id, number)) ?? null,
    }));
  });
  protected readonly summary = computed(() => {
    const free = this.seats().filter(({ occupant }) => occupant === null).length;
    return free === 0
      ? "Complète."
      : `${seatCountLabel(free)} ${free > 1 ? "libres" : "libre"} sur ${this.table().seats}.`;
  });
}
