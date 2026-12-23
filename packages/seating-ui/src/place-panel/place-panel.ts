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
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldEmptyStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from "fold-ng";

import { guestCountLabel, seatCountLabel, type TableChoice } from "../model/placement";

export interface PlacePanelData {
  /** Qui l'on place. */
  readonly title: string;
  readonly guestCount: number;
  readonly choices: readonly TableChoice[];
  /** La table visée par un dépôt, déjà cochée. */
  readonly preselected: readonly string[];
}

/**
 * **« Placer à… »** : une table, ou plusieurs quand la tablée est grande. Rend
 * les tables dans l'ordre où elles se remplissent. C'est aussi l'équivalent au
 * clavier du glisser-déposer.
 */
@Component({
  selector: "lfd-place-panel",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldEmptyStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: "./place-panel.html",
  styleUrl: "./place-panel.scss",
})
export class PlacePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: "auto", width: "md" };

  private readonly ref = inject<FoldPanelRef<readonly string[]>>(FoldPanelRef);

  readonly data = input.required<PlacePanelData>();
  /** Dans l'ordre où on les a cochées : c'est l'ordre de remplissage. */
  readonly chosen = linkedSignal(() => this.data().preselected);

  protected readonly guests = computed(() => guestCountLabel(this.data().guestCount));
  private readonly free = computed(() =>
    this.data()
      .choices.filter(({ id }) => this.chosen().includes(id))
      .reduce((sum, { free }) => sum + free, 0),
  );
  /** Ce qui manque aux tables cochées ; `null` : tout le monde tient, ou rien n'est coché. */
  protected readonly missing = computed(() => {
    const missing = this.data().guestCount - this.free();
    return this.chosen().length === 0 || missing <= 0 ? null : seatCountLabel(missing);
  });
  readonly canSubmit = computed(() => this.chosen().length > 0 && this.missing() === null);

  protected choiceLabel({ number, free, seats }: TableChoice): string {
    const left = free === 0 ? "complète" : `${free} ${free > 1 ? "libres" : "libre"} sur ${seats}`;
    return `Table ${number} — ${left}`;
  }

  toggle(id: string, checked: boolean): void {
    this.chosen.update((chosen) => {
      const others = chosen.filter((held) => held !== id);
      return checked ? [...others, id] : others;
    });
  }

  protected close(): void {
    this.ref.close();
  }

  submit(): void {
    if (this.canSubmit()) {
      this.ref.close(this.chosen());
    }
  }
}
