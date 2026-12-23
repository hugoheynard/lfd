import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingCelebrationView } from "@lfd/backoffice-contracts";
import { FoldBadgeComponent, FoldButtonComponent } from "fold-ng";

import { CELEBRATION_LABELS } from "../model/service-sheet";

/** **Ce qu'une réservation fête**, en toutes lettres, surprise comprise. */
@Component({
  selector: "lfd-celebration-line",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldButtonComponent],
  templateUrl: "./celebration-line.html",
  styleUrl: "./celebration-line.scss",
})
export class CelebrationLine {
  readonly celebration = input.required<SeatingCelebrationView>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changeAsked = output<string>();

  protected readonly label = computed(() => CELEBRATION_LABELS[this.celebration().kind]);
  /** Un billet fêté sans nom ne dit rien de plus que sa réservation. */
  protected readonly who = computed(() => {
    const { guestName, bookingName } = this.celebration();
    return guestName === null || guestName === bookingName
      ? bookingName
      : `${guestName} (réservation ${bookingName})`;
  });
}
