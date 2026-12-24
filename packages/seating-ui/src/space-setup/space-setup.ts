import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingRoomView } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldInlineConfirmComponent, FoldListboxComponent } from "fold-ng";

import { setupLabel } from "../model/library";
import type { FloorSpace } from "../model/spaces";

/** Le choix « sans table ». */
const NO_SETUP = "none";

/**
 * **La mise en place d'un espace posé** : la lire, en changer. En changer remplace ses tables,
 * et rien ne l'annule : on confirme. Quelqu'un y est assis : on dit pourquoi c'est fermé.
 */
@Component({
  selector: "lfd-space-setup",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldInlineConfirmComponent, FoldListboxComponent],
  templateUrl: "./space-setup.html",
  styleUrl: "./space-setup.scss",
})
export class SpaceSetup {
  readonly space = input.required<FloorSpace>();
  /** L'espace du lieu dont il est la copie. */
  readonly room = input.required<SeatingRoomView>();
  readonly tableCount = input.required<number>();
  /** Quelqu'un est assis à l'une de ses tables. */
  readonly occupied = input(false, { transform: booleanAttribute });
  readonly busy = input(false, { transform: booleanAttribute });

  /** La mise en place voulue ; `null` : sans table. */
  readonly laidOut = output<string | null>();

  protected readonly options = computed(() => [
    ...this.room().setups.map((setup) => ({ value: setup.id, label: setupLabel(setup) })),
    { value: NO_SETUP, label: "Sans table" },
  ]);
  /** `null` : elle n'est plus proposée, ou les tables ne viennent d'aucune. */
  private readonly current = computed(() => {
    const { setupId } = this.space();
    if (setupId === null) {
      return this.tableCount() === 0 ? NO_SETUP : null;
    }
    return this.room().setups.some(({ id }) => id === setupId) ? setupId : null;
  });
  /** Repart de la vraie dès que le plan est relu, ou qu'on choisit un autre espace. */
  readonly chosen = linkedSignal<FloorSpace, string | null>({
    source: () => this.space(),
    computation: () => this.current(),
  });
  protected readonly hint = computed(() =>
    this.occupied()
      ? "Quelqu’un est assis dans cet espace : libérez ses places pour changer sa mise en place."
      : "En changer remplace toutes les tables de cet espace.",
  );
  readonly canLayOut = computed(
    () =>
      !this.busy() &&
      !this.occupied() &&
      this.chosen() !== null &&
      this.chosen() !== this.current(),
  );

  layOut(): void {
    const chosen = this.chosen();
    if (this.canLayOut()) {
      this.laidOut.emit(chosen === NO_SETUP ? null : chosen);
    }
  }
}
