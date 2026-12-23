import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import type { SeatingDoor, SeatingWall } from "@lfd/backoffice-contracts";
import { FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent } from "fold-ng";

import { WALL_OPTIONS, onWall } from "../model/doors";
import type { FloorSize } from "../model/geometry";
import { centimetresOf, metresOf } from "../model/room-draft";

/** **Une porte, au clavier** : son nom, sa largeur, son mur et sa place. Tout remonte à la saisie. */
@Component({
  selector: "lfd-door-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent],
  templateUrl: "./door-form.html",
  styleUrl: "./door-form.scss",
})
export class DoorForm {
  readonly door = input.required<SeatingDoor>();
  readonly room = input.required<FloorSize>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingDoor>();

  protected readonly walls = WALL_OPTIONS;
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

  protected changeWall(wall: SeatingWall | null): void {
    if (wall !== null) {
      const door = this.door();
      this.changed.emit({ ...door, ...onWall(wall, door.atCm, door.widthCm, this.room()) });
    }
  }
}
