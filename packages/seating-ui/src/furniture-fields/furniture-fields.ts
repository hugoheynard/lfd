import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type {
  SeatingArrangement,
  SeatingTableFurniture,
  SeatingTableShape,
} from "@lfd/backoffice-contracts";
import { FoldListboxComponent, FoldNumberInputComponent } from "fold-ng";

import { centimetresOf, MAX_SEATS } from "../model/room-draft";
import { spaceLabel } from "../model/table-sections";

/** La saisie : des mètres, et des champs qu'on peut laisser vides un instant. */
export interface FurnitureDraft {
  readonly shape: SeatingTableShape;
  readonly width: number | null;
  readonly length: number | null;
  readonly seats: number | null;
  readonly arrangement: SeatingArrangement;
}

/** `null` : il manque quelque chose. Une ronde n'a qu'un diamètre, et des places tout autour. */
export function furnitureFrom(draft: FurnitureDraft): SeatingTableFurniture | null {
  const { shape, seats } = draft;
  const round = shape === "round";
  const widthCm = centimetresOf(draft.width);
  const lengthCm = round ? widthCm : centimetresOf(draft.length);
  if (seats === null || seats < 1 || widthCm === null || lengthCm === null) {
    return null;
  }
  return { shape, widthCm, lengthCm, seats, arrangement: round ? "around" : draft.arrangement };
}

/** **Le meuble** : forme, dimensions, places, et la largeur que cela laisse à chacun. */
@Component({
  selector: "lfd-furniture-fields",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldListboxComponent, FoldNumberInputComponent],
  templateUrl: "./furniture-fields.html",
  styleUrl: "./furniture-fields.scss",
})
export class FurnitureFields {
  readonly draft = input.required<FurnitureDraft>();
  /** Les places désactivées : elles laissent leur largeur aux voisins. */
  readonly closedSeats = input<readonly number[]>([]);
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<Partial<FurnitureDraft>>();

  protected readonly maxSeats = MAX_SEATS;
  protected readonly shapes = [
    { value: "round" as const, label: "Ronde" },
    { value: "rectangle" as const, label: "Rectangulaire" },
  ];
  protected readonly arrangements = [
    { value: "around" as const, label: "Tout autour" },
    { value: "facing" as const, label: "Face à face" },
  ];
  protected readonly space = computed(() => {
    const furniture = furnitureFrom(this.draft());
    return furniture === null ? null : spaceLabel(furniture, this.closedSeats());
  });
}
