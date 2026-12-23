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
  FoldListboxComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from "fold-ng";

import { guestCountLabel, seatCountLabel, type TableChoice } from "../model/placement";
import { sectionName } from "../model/table-sections";

export interface PlacePanelData {
  /** Qui l'on place. */
  readonly title: string;
  readonly guestCount: number;
  readonly choices: readonly TableChoice[];
  /** La table visée par un dépôt, déjà cochée. */
  readonly preselected: readonly string[];
}

export interface ChosenPlace {
  readonly tableIds: readonly string[];
  /** Une partie d'une seule table découpée ; `null` : au mieux. */
  readonly sectionNumber: number | null;
}

/** « Au mieux », dans la liste des parties. */
const ANY_SECTION = 0;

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
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: "./place-panel.html",
  styleUrl: "./place-panel.scss",
})
export class PlacePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: "auto", width: "md" };

  private readonly ref = inject<FoldPanelRef<ChosenPlace>>(FoldPanelRef);

  readonly data = input.required<PlacePanelData>();
  /** Dans l'ordre où on les a cochées : c'est l'ordre de remplissage. */
  readonly chosen = linkedSignal(() => this.data().preselected);

  protected readonly guests = computed(() => guestCountLabel(this.data().guestCount));
  private readonly checked = computed(() =>
    this.data().choices.filter(({ id }) => this.chosen().includes(id)),
  );
  /** Une partie ne se choisit que si une seule table est cochée. */
  private readonly sections = computed(() => {
    const [only, ...others] = this.checked();
    return only === undefined || others.length > 0 ? [] : only.sections;
  });
  protected readonly sectionOptions = computed(() =>
    this.sections().length === 0
      ? []
      : [
          { value: ANY_SECTION, label: "Au mieux" },
          ...this.sections().map(({ number, free, seats }) => ({
            value: number,
            label: `Partie ${sectionName(number)} — ${leftLabel(free, seats)}`,
          })),
        ],
  );
  readonly section = linkedSignal({ source: this.sections, computation: () => ANY_SECTION });
  private readonly free = computed(() => {
    const held = this.sections().find(({ number }) => number === this.section());
    return held?.free ?? this.checked().reduce((sum, { free }) => sum + free, 0);
  });
  /** Ce qui manque aux tables cochées ; `null` : tout le monde tient, ou rien n'est coché. */
  protected readonly missing = computed(() => {
    const missing = this.data().guestCount - this.free();
    return this.chosen().length === 0 || missing <= 0 ? null : seatCountLabel(missing);
  });
  readonly canSubmit = computed(() => this.chosen().length > 0 && this.missing() === null);

  protected choiceLabel({ number, free, seats }: TableChoice): string {
    return `Table ${number} — ${leftLabel(free, seats)}`;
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
      const section = this.section();
      this.ref.close({
        tableIds: this.chosen(),
        sectionNumber: section === ANY_SECTION ? null : section,
      });
    }
  }
}

function leftLabel(free: number, seats: number): string {
  return free === 0 ? "complète" : `${free} ${free > 1 ? "libres" : "libre"} sur ${seats}`;
}
