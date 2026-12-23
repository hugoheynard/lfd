import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { SeatingTableFurniture, SeatingTableModelView } from "@lfd/backoffice-contracts";
import { FoldInputComponent } from "fold-ng";

import {
  type FurnitureDraft,
  FurnitureFields,
  furnitureFrom,
} from "../furniture-fields/furniture-fields";
import { metresOf } from "../model/room-draft";
import { TablePreview } from "../table-preview/table-preview";

export interface TableModelDescription extends SeatingTableFurniture {
  readonly name: string;
}

export interface TableModelDraft extends FurnitureDraft {
  readonly name: string;
}

const NEW_MODEL: TableModelDraft = {
  name: "",
  shape: "rectangle",
  width: 1.8,
  length: 0.8,
  seats: 6,
  arrangement: "facing",
};

/** **Décrire un modèle de table.** L'hôte envoie, et garde le bouton. */
@Component({
  selector: "lfd-table-model-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FurnitureFields, TablePreview],
  templateUrl: "./table-model-form.html",
  styleUrl: "./table-model-form.scss",
})
export class TableModelForm {
  readonly formId = input.required<string>();
  /** `null` : un modèle neuf. */
  readonly model = input<SeatingTableModelView | null>(null);
  readonly editable = input(false, { transform: booleanAttribute });

  readonly submitted = output<TableModelDescription>();
  /** La saisie peut-elle partir ? L'hôte tient le bouton. */
  readonly readyChanged = output<boolean>();

  readonly draft = linkedSignal<TableModelDraft>(() => {
    const held = this.model();
    if (held === null) {
      return NEW_MODEL;
    }
    const { name, shape, widthCm, lengthCm, seats, arrangement } = held;
    return {
      name,
      shape,
      width: metresOf(widthCm),
      length: metresOf(lengthCm),
      seats,
      arrangement,
    };
  });
  /** La dernière table lisible : l'aperçu ne clignote pas pendant qu'on tape. */
  protected readonly preview = linkedSignal<
    SeatingTableFurniture | null,
    SeatingTableFurniture | null
  >({
    source: () => furnitureFrom(this.draft()),
    computation: (furniture, previous) => furniture ?? previous?.value ?? null,
  });
  private readonly description = computed<TableModelDescription | null>(() => {
    const name = this.draft().name.trim();
    const furniture = furnitureFrom(this.draft());
    return name === "" || furniture === null ? null : { name, ...furniture };
  });

  constructor() {
    effect(() => this.readyChanged.emit(this.editable() && this.description() !== null));
  }

  set(change: Partial<TableModelDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  submit(): void {
    const description = this.description();
    if (this.editable() && description !== null) {
      this.submitted.emit(description);
    }
  }
}
