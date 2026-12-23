import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingDoor } from "@lfd/backoffice-contracts";
import {
  FoldCheckboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
} from "fold-ng";

import { type DoorWall, onWall, WALL_OPTIONS } from "../model/doors";
import type { WalledRoom } from "../model/partitions";
import { centimetresOf, metresOf } from "../model/room-draft";

/** **Une porte, au clavier** : son nom, sa largeur, son mur et sa place. Tout remonte à la saisie. */
@Component({
  selector: "lfd-door-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCheckboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldNumberInputComponent,
  ],
  templateUrl: "./door-form.html",
  styleUrl: "./door-form.scss",
})
export class DoorForm {
  readonly door = input.required<SeatingDoor>();
  readonly room = input.required<WalledRoom>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingDoor>();

  protected readonly walls = computed<
    readonly { readonly value: DoorWall; readonly label: string }[]
  >(() => [
    ...WALL_OPTIONS,
    ...(this.room().partitions ?? []).map(({ number }) => ({
      value: number,
      label: `Cloison ${number}`,
    })),
  ]);
  protected readonly isPartition = computed(() => typeof this.door().wall === "number");
  protected readonly startLabel = computed(() => {
    const { wall } = this.door();
    if (typeof wall === "number") {
      return "Du début de la cloison à son milieu (mètres)";
    }
    return wall === "top" || wall === "bottom"
      ? "Du coin gauche à son milieu (mètres)"
      : "Du coin du haut à son milieu (mètres)";
  });
  protected readonly metresOf = metresOf;

  protected rename(name: string): void {
    this.changed.emit({ ...this.door(), name });
  }

  /** Un champ vidé attend sa valeur : la porte garde la sienne. */
  protected resize(metres: number | null): void {
    const widthCm = centimetresOf(metres);
    if (widthCm !== null) {
      this.changed.emit({ ...this.door(), widthCm });
    }
  }

  protected moveTo(metres: number | null): void {
    const atCm = centimetresOf(metres);
    if (atCm !== null) {
      this.changed.emit({ ...this.door(), atCm });
    }
  }

  protected setEmergency(emergency: boolean): void {
    this.changed.emit({ ...this.door(), emergency });
  }

  protected flip(flipped: boolean): void {
    this.changed.emit({ ...this.door(), flipped });
  }

  protected changeWall(wall: DoorWall | null): void {
    if (wall !== null) {
      const door = this.door();
      this.changed.emit({ ...door, ...onWall(wall, door.atCm, door.widthCm, this.room()) });
    }
  }
}
