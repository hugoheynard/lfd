import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import type { SeatingPartition } from "@lfd/backoffice-contracts";
import { FoldButtonComponent, FoldNumberInputComponent } from "fold-ng";

import {
  partitionAngle,
  partitionLength,
  resizedTo,
  turnedTo,
  type WalledRoom,
} from "../model/partitions";
import { centimetresOf, metresOf } from "../model/room-draft";

const QUARTER_DEG = 90;

/** **Une cloison, au clavier** : sa longueur et son orientation, autour de son milieu. */
@Component({
  selector: "lfd-partition-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldNumberInputComponent],
  templateUrl: "./partition-form.html",
  styleUrl: "./partition-form.scss",
})
export class PartitionForm {
  readonly partition = input.required<SeatingPartition>();
  readonly room = input.required<WalledRoom>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingPartition>();

  protected readonly metresOf = metresOf;
  protected readonly lengthOf = partitionLength;
  protected readonly angleOf = partitionAngle;

  /** Un champ vidé attend sa valeur : la cloison garde la sienne. */
  protected resize(metres: number | null): void {
    const lengthCm = centimetresOf(metres);
    if (lengthCm !== null && lengthCm !== partitionLength(this.partition())) {
      this.changed.emit(resizedTo(this.partition(), lengthCm, this.room()));
    }
  }

  protected turn(degrees: number | null): void {
    if (degrees !== null && degrees !== partitionAngle(this.partition())) {
      this.changed.emit(turnedTo(this.partition(), degrees, this.room()));
    }
  }

  protected quarterTurn(): void {
    this.turn((partitionAngle(this.partition()) + QUARTER_DEG) % 360);
  }
}
