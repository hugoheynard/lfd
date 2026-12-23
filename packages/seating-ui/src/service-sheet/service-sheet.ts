import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingServiceGuestView, SeatingServiceSheetView } from "@lfd/backoffice-contracts";
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
} from "fold-ng";

import { CelebrationLine } from "../celebration-line/celebration-line";
import { counted, guestCountLabel } from "../model/placement";
import {
  allergyReadingOf,
  guestsOf,
  offListCount,
  readingLabel,
  unansweredLabel,
} from "../model/service-sheet";
import { ServiceGuestLine } from "../service-guest-line/service-guest-line";

/**
 * **La fiche de service** : table par table, ce que la salle et la cuisine
 * doivent savoir. À l'écran et sur le papier, le même contenu ; seuls les boutons
 * ne s'impriment pas.
 */
@Component({
  selector: "lfd-service-sheet",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CelebrationLine,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    ServiceGuestLine,
  ],
  templateUrl: "./service-sheet.html",
  styleUrl: "./service-sheet.scss",
})
export class ServiceSheet {
  readonly sheet = input.required<SeatingServiceSheetView>();
  readonly recordsAllergies = input(false, { transform: booleanAttribute });
  readonly recordsCelebrations = input(false, { transform: booleanAttribute });

  readonly allergiesAsked = output<SeatingServiceGuestView>();
  /** La réservation dont on change la célébration. */
  readonly celebrationAsked = output<string>();

  protected readonly guestCountLabel = guestCountLabel;
  protected readonly readAt = computed(() => readingLabel(this.sheet().readAt));
  protected readonly empty = computed(() => {
    const { tables, unseated } = this.sheet();
    return tables.length === 0 && unseated.length === 0;
  });
  /** Une seule allergie à l'écran suffit : la feuille est alors à détruire. */
  protected readonly healthData = computed(() =>
    guestsOf(this.sheet()).some((guest) => allergyReadingOf(guest).kind !== "restricted"),
  );
  protected readonly unanswered = computed(() => {
    const { unansweredCount: count, servesMeal } = this.sheet();
    return count === null || count === 0 ? null : unansweredLabel(count, servesMeal);
  });
  /** Sans allergie déclarée, « personne n'en a » et « on ne sait pas » se disent autrement. */
  protected readonly nothingDeclared = computed(() =>
    this.unanswered() === null
      ? "Tout le monde a répondu : aucune allergie."
      : "Aucune allergie déclarée pour l’instant.",
  );
  protected readonly offList = computed(() => {
    const count = offListCount(this.sheet());
    return count === 0
      ? null
      : `${counted(count, "convive a ajouté une précision", "convives ont ajouté une précision")} : à lire sur sa ligne.`;
  });

  /** Sans repas, le serveur ne recueille rien : il reste à effacer ce qui a été dit. */
  protected canRecord({ allergies }: SeatingServiceGuestView): boolean {
    const answered = allergies !== undefined && allergies.answer !== "unanswered";
    return this.recordsAllergies() && (this.sheet().servesMeal || answered);
  }
}
