import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import type { SeatingBlock, SeatingBlockKind } from "@lfd/backoffice-contracts";
import { FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent } from "fold-ng";

import { BLOCK_OPTIONS } from "../model/blocks";
import { centimetresOf, metresOf } from "../model/room-draft";

/** **Un bar, un meuble ou une zone, au clavier.** Tout remonte à la saisie. */
@Component({
  selector: "lfd-block-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent],
  templateUrl: "./block-form.html",
  styleUrl: "./block-form.scss",
})
export class BlockForm {
  readonly block = input.required<SeatingBlock>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingBlock>();

  protected readonly kinds = BLOCK_OPTIONS;
  protected readonly metresOf = metresOf;

  protected set(change: Partial<SeatingBlock>): void {
    this.changed.emit({ ...this.block(), ...change });
  }

  protected changeKind(kind: SeatingBlockKind | null): void {
    if (kind !== null) {
      this.set({ kind });
    }
  }

  /** Un champ vidé attend sa valeur : l'objet garde la sienne. */
  protected resize(side: "widthCm" | "lengthCm", metres: number | null): void {
    const cm = centimetresOf(metres);
    if (cm !== null) {
      this.set({ [side]: cm });
    }
  }

  protected turn(rotationDeg: number | null): void {
    if (rotationDeg !== null) {
      this.set({ rotationDeg });
    }
  }
}
