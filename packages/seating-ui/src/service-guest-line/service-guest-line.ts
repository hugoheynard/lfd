import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingServiceGuestView } from "@lfd/backoffice-contracts";
import { FoldBadgeComponent, FoldButtonComponent } from "fold-ng";

import { allergyReadingOf, serviceGuestName } from "../model/service-sheet";

/**
 * **Un convive sur la fiche** : sa place, son nom, ses allergies. « Sans
 * réponse », « Aucune », la liste et « Accès réservé » ne se ressemblent pas.
 */
@Component({
  selector: "lfd-service-guest-line",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldBadgeComponent, FoldButtonComponent],
  templateUrl: "./service-guest-line.html",
  styleUrl: "./service-guest-line.scss",
})
export class ServiceGuestLine {
  readonly guest = input.required<SeatingServiceGuestView>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly allergiesAsked = output<SeatingServiceGuestView>();

  protected readonly name = computed(() => serviceGuestName(this.guest()));
  /** Distingue aussi deux « invité de » de la même réservation. */
  protected readonly seat = computed(() => {
    const { seatNumber } = this.guest();
    return seatNumber === null ? "Sans place" : `Place ${seatNumber}`;
  });
  /** La réservation, quand le nom ne la dit pas déjà. */
  protected readonly booking = computed(() => {
    const { name, bookingName } = this.guest();
    return name === null || name === bookingName ? null : bookingName;
  });
  protected readonly allergies = computed(() => allergyReadingOf(this.guest()));
}
